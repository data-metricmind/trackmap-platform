// measurement.js — Qualité de mesure d'un site à partir des captures TrackMap
// 1) Mode de collecte par outil (scénarios A–E client-side / S1–S3 server-side, cf. skill tracking-collection-modes)
// 2) Estimation de la perte (visites, ID visiteur, attribution) — FOURCHETTES basées sur benchmarks.js
// 3) Écart vs "combo parfait" + offres d'accompagnement associées (config/offers.json)
//
// Principe : le résultat dépend du PREMIER SAUT (domaine + IP qui reçoivent le hit du navigateur).

const dns = require('dns').promises;
const BENCH = require('./benchmarks');
const { computeLoss } = require('./loss');
const OFFERS = require('../config/offers.json');
// consentModeTarget : 'basic' (défaut : Basic conforme, Advanced à valider avec le DPO) | 'either' (les deux validés) | 'advanced'
let POLICY = { consentModeTarget: 'basic' };
try { POLICY = { ...POLICY, ...require('../config/policy.json') }; } catch (_) { /* défaut */ }
const { resolveVendor } = require('./vendors'); // même base de 120+ outils que l'extension DevTools
const CONSENT = require('./consent'); // Consent Mode par destination + décodage gcd positionnel

// Catégories considérées comme du tracking soumis à consentement
const TRACKING_CATS = new Set(['Analytics', 'Ads', 'CRO', 'Personalisation', 'CRM/Email', 'Fingerprint']);

// Outils de tracking présents dans un HAR (hors pings Google cookieless gcs=G100, légitimes en Consent Mode Advanced)
const setCookieNames = (e) => ((e.response && e.response.headers) || [])
  .filter((h) => /^set-cookie$/i.test(h.name))
  .flatMap((h) => String(h.value).split('\n').map((v) => v.split('=')[0].trim()))
  .filter(Boolean);

// Un appel est une COLLECTE (envoi de données) s'il correspond à un motif de hit connu, à un endpoint de collecte,
// ou s'il s'agit d'un POST vers l'outil. Les chargements de scripts, widgets, images, polices et iframes n'en sont pas.
const COLLECT_RX = /\/collect\b|\/events?\b|\/hit\b|\/track|beacon|pixel|\/tr\/?$|\/sessions\/|\/b\/ss\/|\/[icp]\.gif|ppms\.php|piwik\.php|matomo\.php|\/log\b|\/ping\b|\/v\d+\/(t|e|i)\b|\/ccm\/|\/pagead\/|\/conversion|\/rmkt\//i;
const STATIC_RX = /\.(js|mjs|css|svg|png|jpe?g|webp|gif|woff2?|ttf|ico|html?|json)$/i;
const AAM_RX = /demdex\.net$/;
// Microsoft UET : seul /action/ (ou /actionp/) est un hit ; bat.js et /p/… sont des chargements de scripts
const UET_HOST_RX = /(^|\.)bat\.bing\.(com|net)$/;
const UET_HIT_RX = /^\/actionp?\//;

// Lecteur YouTube intégré : il appelle lui-même doubleclick (/pagead/id, /instream/). Ce n'est pas une balise Google Ads du site.
const hasYoutubeEmbed = (har) => !!har && har.log.entries.some((e) => { try { return /(^|\.)youtube(-nocookie)?\.com$/.test(new URL(e.request.url).hostname); } catch (_) { return false; } });
const isYoutubePlayerCall = (u) => /doubleclick\.net$/.test(u.hostname) && /^\/(pagead\/id|instream\/)/.test(u.pathname);

function isCollectCall(e, u) {
  if (UET_HOST_RX.test(u.hostname)) return UET_HIT_RX.test(u.pathname);
  if (VENDORS.find((x) => x.match(u))) return true;
  if (AAM_RX.test(u.hostname) && /^\/(id|dest\d+\.html|event|ibs)/.test(u.pathname)) return true; // ECID / synchro AAM
  if (STATIC_RX.test(u.pathname) && !/\/[icp]\.gif$|pixel/i.test(u.pathname)) return false;
  return e.request.method === 'POST' || COLLECT_RX.test(u.pathname);
}

// Clé de marque : fusionne les libellés d'une même marque venant de la base d'outils et des motifs de hit
// (« Meta Ads » / « Meta Pixel », « LinkedIn Ads » / « LinkedIn Insight », « Contentsquare » / « ContentSquare »)
const BRANDS = [
  [/conversions api/i, 'meta_capig'], [/meta\b|facebook/i, 'meta'], [/linkedin/i, 'linkedin'], [/tiktok/i, 'tiktok'], [/snap/i, 'snapchat'], [/pinterest/i, 'pinterest'],
  [/floodlight|campaign manager|doubleclick/i, 'floodlight'], [/google ads|adwords/i, 'gads'], [/microsoft ads|bing|uet/i, 'msads'],
  [/clarity/i, 'clarity'], [/content ?square/i, 'contentsquare'], [/zeta/i, 'zeta'], [/wizaly/i, 'wizaly'], [/piano|at internet/i, 'piano'],
  [/criteo/i, 'criteo'], [/outbrain/i, 'outbrain'], [/taboola/i, 'taboola'], [/ab ?tasty/i, 'abtasty'], [/hotjar/i, 'hotjar'], [/reddit/i, 'reddit'],
  [/^ga4|google analytics/i, 'ga4'], [/x \(twitter\)|twitter/i, 'x'],
];
const brandKey = (name) => { const b = BRANDS.find(([rx]) => rx.test(name || '')); return b ? b[1] : String(name || '').toLowerCase().replace(/\s*\(.*$/, ''); };

// Page d'où part un appel (v0.37.4) : paramètre de page de l'outil (dl GA4 et Meta, url Floodlight, g Adobe) sinon en-tête Referer ; « domaine + chemin », sans paramètres
const hitPage = (e, u) => { let raw = ['dl', 'url', 'g'].map((k) => u.searchParams.get(k) || '').find((v) => /^https?:\/\//i.test(v)) || ''; if (!raw) { const h = ((e.request && e.request.headers) || []).find((x) => /^referer$/i.test(x.name)); raw = h ? h.value : ''; } if (!raw) return null; try { const x = new URL(raw); return x.hostname.replace(/^www\./, '') + (x.pathname === '/' ? '' : x.pathname.replace(/\/+$/, '')); } catch (_) { return null; } };
function trackersIn(har, rootDomain, since) {
  const out = {};
  if (!har) return [];
  const t0 = since ? Date.parse(since) : null;
  // Début de capture = requête la plus ancienne (les entrées HAR ne sont pas toujours triées)
  const tStart = har.log.entries.reduce((m, x) => { const t = Date.parse(x.startedDateTime); return isNaN(t) ? m : m === null ? t : Math.min(m, t); }, null);
  const youtube = hasYoutubeEmbed(har);
  for (const e of har.log.entries) {
    if (t0 && Date.parse(e.startedDateTime) < t0) continue; // avant le choix de consentement
    let u; try { u = new URL(e.request.url); } catch (_) { continue; }
    if (youtube && isYoutubePlayerCall(u)) continue;
    // Consent Mode Advanced : ping sans cookie (Google gcs=G100, Microsoft UET asc=D)
    const cookielessPing = u.searchParams.get('gcs') === 'G100' || (UET_HOST_RX.test(u.hostname) && UET_HIT_RX.test(u.pathname) && u.searchParams.get('asc') === 'D');
    // 1) Motifs de hit indépendants du domaine (CNAME / proxy first-party) : /b/ss/, GA4 v=2&tid=G-, Web SDK /ee/…
    const hit = VENDORS.find((x) => x.match(u));
    // Outil reconnu d'abord sur hôte + chemin : les paramètres (ex. scrsrc=www.googletagmanager.com) faussent la détection
    const byPath = resolveVendor(u.origin + u.pathname);
    let v = hit ? { tool: hit.label + (isSameSite(u.hostname, rootDomain) ? ' (endpoint first-party)' : ''), category: hit.kind === 'analytics' ? 'Analytics' : 'Ads' } : byPath.source !== 'fallback' ? byPath : resolveVendor(u.href);
    // dpm.demdex.net/id = service d'identification Experience Cloud (ECID), pas forcément Audience Manager
    if (/demdex\.net$/.test(u.hostname) && /^\/id/.test(u.pathname)) v = { tool: 'Adobe ECID (demdex, cookie tiers)', category: 'Analytics' };
    if (!TRACKING_CATS.has(v.category)) continue;
    const collect = isCollectCall(e, u);
    // Fusion par marque (et par variante first-party) : un seul outil « Meta », pas « Meta Ads » + « Meta Pixel »
    const key = brandKey(v.tool) + (/endpoint first-party/.test(v.tool) ? '#1p' : '');
    const t = (out[key] = out[key] || { tool: v.tool, category: v.category, hosts: new Set(), gcs: {}, calls: 0, loads: 0, cookies: new Set(), proof: null, firstUrl: null, urls: [], anonymized: false });
    if (hit && !t._fromHit) { t.tool = v.tool; t.category = v.category; t._fromHit = true; } // libellé du motif de hit prioritaire
    t.hosts.add(u.hostname);
    if (!t.firstUrl) t.firstUrl = e.request.url.slice(0, 500);
    if (t.urls.length < 25) t.urls.push(e.request.url.slice(0, 500));
    const gtmParam = u.searchParams.get('gtm'); if (gtmParam && !t.gtmParam) t.gtmParam = gtmParam;
    if (/\/anonymize\//.test(u.pathname)) t.anonymized = true;
    if (cookielessPing) { t.cookielessPings = (t.cookielessPings || 0) + 1; continue; } // compté à part, pas comme collecte
    if (!collect) { t.loads++; continue; } // simple chargement (script, widget, iframe) : pas une preuve de collecte
    t.calls++;
    { const pg = hitPage(e, u); if (pg) { t.pages = t.pages || new Set(); if (t.pages.size < 5) t.pages.add(pg); } }
    setCookieNames(e).filter((c) => !/^__cf_bm$|^__cfruid$|^_cfuvid$/.test(c)).forEach((c) => t.cookies.add(c)); // cookies Cloudflare anti-bot exclus
    const g = u.searchParams.get('gcs'); if (g) t.gcs[g] = (t.gcs[g] || 0) + 1;
    if (!t.proof) {
      const ms = tStart ? Date.parse(e.startedDateTime) - tStart : null;
      t.proof = { time: e.startedDateTime, afterPageStartMs: ms, request: `${e.request.method} ${u.hostname}${u.pathname}${u.search ? u.search.slice(0, 80) + (u.search.length > 80 ? '…' : '') : ''}`, status: e.response && e.response.status, page: hitPage(e, u) };
    }
  }
  return Object.values(out).map(({ _fromHit, ...t }) => ({ ...t, hosts: [...t.hosts], cookies: [...t.cookies], pages: t.pages ? [...t.pages] : [] }));
}

// Cookies de tracking reconnaissables (preuve forte : un identifiant persiste dans le navigateur)
const TRACKING_COOKIES = [
  [/^FPID$|^FPLC$/, 'Google Analytics (server-side)'], [/^_ga($|_)|^_gid$/, 'Google Analytics'],
  [/^_scid(_r)?$|^_sctr$|^sc_at$/, 'Snapchat'], [/^_bts$|^_bti$|^zync-uuid$|^sd-session-id$/, 'Zeta Global'], [/^wzuid$|^wzsid$/, 'Wizaly'],
  [/^IDE$|^DSID$/, 'Floodlight / DoubleClick'], [/^li_sugr$|^bcookie$|^lidc$|^UserMatchHistory$|^AnalyticsSyncHistory$/, 'LinkedIn'],
  [/^_rdt_uuid$/, 'Reddit'], [/^t_gid$|^taboola/i, 'Taboola'], [/^obuid$|^outbrain/i, 'Outbrain'], [/^muc_ads$|^personalization_id$/, 'X (Twitter)'], [/^MUID$/, 'Microsoft Ads'], [/^_gcl_/, 'Google Ads'], [/^_fbp$|^_fbc$/, 'Meta'],
  [/^_clck$|^_clsk$|^CLID$/, 'MS Clarity'], [/^_hj/, 'Hotjar'], [/optimizely/i, 'Optimizely'], [/^PAPVisitorId$/, 'Post Affiliate Pro (affiliation)'],
  [/^_uet(sid|vid)$/, 'Microsoft Ads'], [/^_ttp$|^_tt_/, 'TikTok'], [/^demdex$|^dpm$/, 'Adobe AAM/ECID (tiers)'], [/^s_ecid$|^s_vi$|^AMCV_/, 'Adobe ECID'],
  [/^_pin_unauth$|^_pinterest/, 'Pinterest'], [/^cto_/, 'Criteo'], [/^_cs_|^_cs(id|s)$/, 'Contentsquare'], [/^_pcid$|^atuserid$|^_pctx$/, 'Piano'],
  [/^ab(Tasty|tasty)|^ABTasty/, 'AB Tasty'],
  // Lecteur YouTube standard (youtube.com, pas youtube-nocookie.com) : traceurs déposés dès l'affichage de la vidéo
  [/^YSC$|^VISITOR_INFO1_LIVE$|^VISITOR_PRIVACY_METADATA$|^__Secure-YNID$|^__Secure-ROLLOUT_TOKEN$|^PREF$|^LOGIN_INFO$/, 'YouTube (vidéo intégrée)'], [/^_kla_id$|^__kla_id$/, 'Klaviyo'], [/^nosto/i, 'Nosto'],
];
function trackingCookies(cookies) {
  const out = {};
  const domains = {};
  for (const c of cookies || []) {
    const hit = TRACKING_COOKIES.find(([rx]) => rx.test(c.name));
    if (!hit) continue;
    (out[hit[1]] = out[hit[1]] || new Set()).add(c.name.length > 30 ? c.name.slice(0, 30) + '…' : c.name);
    (domains[hit[1]] = domains[hit[1]] || new Set()).add(c.domain);
  }
  return Object.entries(out).map(([tool, names]) => ({ tool, names: [...names], domains: [...(domains[tool] || [])] }));
}

// gcd = état Consent Mode par signal (ad_storage, analytics_storage, ad_user_data, ad_personalization).
// Décodage positionnel (core/consent.js) : 'denied' / 'granted' par défaut, 'absent' = mise à jour sans défaut, 'non défini'.
const GCD_SIGNALS = ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization'];
function decodeGcd(gcd) {
  const d = CONSENT.decodeGcd(gcd);
  if (!d || d.error) return null;
  return Object.fromEntries(GCD_SIGNALS.map((sig) => [sig, { code: d.signals[sig].letter, default: CONSENT.legacyDefault(d.signals[sig]) }]));
}

// --- Endpoints de collecte connus ---
const VENDORS = [
  // stats.g.doubleclick.net/g/collect = Google Signals (audiences / remarketing), pas la collecte GA4 elle-même
  { id: 'ga4_signals', label: 'GA4 Google Signals', kind: 'ads', match: (u) => /stats\.g\.doubleclick\.net$/.test(u.hostname) && /\/g\/collect$/.test(u.pathname) },
  // GA4 : chemin standard OU paramètres de hit (sGTM Addingwell/Stape réécrit souvent /g/collect en chemin obfusqué)
  { id: 'ga4', label: 'GA4', kind: 'analytics', match: (u) => /\/g\/collect$/.test(u.pathname) || (u.searchParams.get('v') === '2' && /^G-[A-Z0-9]+$/.test(u.searchParams.get('tid') || '') && (u.searchParams.has('en') || u.searchParams.has('cid') || u.searchParams.has('_p'))) },
  { id: 'wizaly', label: 'Wizaly (attribution)', kind: 'analytics', match: (u) => u.searchParams.has('esvid') && !/\.js$/.test(u.pathname) },
  { id: 'floodlight', label: 'Floodlight (Campaign Manager)', kind: 'ads', match: (u) => /fls\.doubleclick\.net$/.test(u.hostname) || (/ad\.doubleclick\.net$/.test(u.hostname) && /^\/(activity|ccm\/)/.test(u.pathname)) || /\/activityi?;/.test(u.pathname) || (/\/ccm\/collect$/.test(u.pathname) && /^DC-/.test(u.searchParams.get('tid') || '')) },
  { id: 'meta_capig', label: 'Meta Conversions API Gateway', kind: 'ads', match: (u) => /\/events$/.test(u.pathname) && u.searchParams.has('cee') },
  { id: 'adobe_am', label: 'Adobe Analytics (AppMeasurement)', kind: 'analytics', match: (u) => /\/b\/ss\//.test(u.pathname) },
  { id: 'adobe_edge', label: 'Adobe Web SDK (Edge)', kind: 'analytics', match: (u) => /\/ee\/.*\/?v\d\/(interact|collect)/.test(u.pathname) || /edge\.adobedc\.net/.test(u.hostname) },
  { id: 'piano', label: 'Piano Analytics', kind: 'analytics', match: (u) => /xiti\.com$|pa-cd\.com$/.test(u.hostname) || (/\/event$/.test(u.pathname) && (u.searchParams.has('s') || u.searchParams.has('idclient'))) || (u.searchParams.has('s') && u.searchParams.has('idclient')) }, // v0.37.27 : collecte first-party sur un autre chemin (ex. /pa)
  { id: 'matomo', label: 'Matomo', kind: 'analytics', match: (u) => /(matomo|piwik)\.php$/.test(u.pathname) },
  { id: 'gads', label: 'Google Ads', kind: 'ads', match: (u) => /googleadservices\.com$|googleads\.g\.doubleclick\.net$/.test(u.hostname) || /\/pagead\/(1p-)?conversion/.test(u.pathname) },
  { id: 'meta', label: 'Meta Pixel', kind: 'ads', match: (u) => (/facebook\.com$/.test(u.hostname) && /^\/tr/.test(u.pathname)) || (/^\/tr\/?$/.test(u.pathname) && u.searchParams.has('ev')) },
  { id: 'tiktok', label: 'TikTok Pixel', kind: 'ads', match: (u) => /analytics\.tiktok\.com$/.test(u.hostname) },
  { id: 'linkedin', label: 'LinkedIn Insight', kind: 'ads', match: (u) => /px\.ads\.linkedin\.com$/.test(u.hostname) },
  { id: 'msads', label: 'Microsoft Ads (UET)', kind: 'ads', match: (u) => UET_HOST_RX.test(u.hostname) && UET_HIT_RX.test(u.pathname) },
];

const SCENARIO_INFO = {
  A: { label: 'Tiers', visits: 'Dégradé', safariId: '7 jours max', campaign: 'Fragile' },
  B: { label: 'Sous-domaine CNAME', visits: 'Partiel', safariId: '7 jours max', campaign: 'Fenêtre 7 j' },
  C: { label: 'Sous-domaine, IP tierce', visits: 'Préservé', safariId: '7 jours max', campaign: 'Fenêtre 7 j' },
  D: { label: 'Sous-domaine, même IP', visits: 'Préservé', safariId: '13 mois (si cookie serveur HttpOnly)', campaign: 'Préservé' },
  E: { label: 'Même origine (reverse proxy)', visits: 'Maximal', safariId: '13 mois (si cookie serveur HttpOnly)', campaign: 'Préservé' },
};

const isSameSite = (host, root) => host === root || host.endsWith('.' + root);
const ipPrefix = (ip) => (ip && ip.includes('.') ? ip.split('.').slice(0, 2).join('.') : ip && ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : null);

async function hasCname(host) {
  try { return (await dns.resolveCname(host))[0] || null; } catch (_) { return null; }
}

async function classifyEndpoint({ host, ip }, { pageHost, pageIp, rootDomain }) {
  if (host === pageHost) return { scenario: 'E', evidence: `hit envoyé à ${host} (même origine que le site)` };
  if (!isSameSite(host, rootDomain)) return { scenario: 'A', evidence: `hit envoyé à ${host} (domaine tiers)` };
  const cname = await hasCname(host);
  if (cname && !isSameSite(cname, rootDomain)) return { scenario: 'B', evidence: `${host} → CNAME ${cname}` };
  if (ip && pageIp && ipPrefix(ip) === ipPrefix(pageIp)) return { scenario: 'D', evidence: `${host} → IP ${ip} (même plage que le site ${pageIp})` };
  if (ip && pageIp) return { scenario: 'C', evidence: `${host} → IP ${ip} ≠ site ${pageIp}` };
  return { scenario: 'C?', evidence: `${host} sous-domaine 1st-party, IP non disponible dans le HAR — vérifier avec dig` };
}

// --- Extraction des hits par outil depuis un HAR ---
function hitsByVendor(har) {
  const out = {};
  const youtube = hasYoutubeEmbed(har);
  for (const e of har.log.entries) {
    let u; try { u = new URL(e.request.url); } catch (_) { continue; }
    if (youtube && isYoutubePlayerCall(u)) continue;
    const v = VENDORS.find((x) => x.match(u));
    if (!v) continue;
    const body = (e.request.postData && e.request.postData.text) || '';
    const lines = body.split('\n').filter((l) => /(^|&)en=/.test(l));
    const events = lines.length ? lines.map((l) => new URLSearchParams(l).get('en')) : u.searchParams.has('en') ? [u.searchParams.get('en')] : [];
    const status = e.response ? e.response.status : null;
    (out[v.id] = out[v.id] || { vendor: v, hits: [] }).hits.push({
      host: u.hostname, ip: (e.serverIPAddress || '').replace(/^\[|\]$/g, '') || null, url: u, body, time: e.startedDateTime, events, status,
      server: status >= 400 ? (((e.response.headers || []).find((h) => /^server$/i.test(h.name)) || {}).value || null) : null,
    });
  }
  return out;
}

function pageIpFromHar(har, pageHost) {
  const doc = har.log.entries.find((e) => { try { return new URL(e.request.url).hostname === pageHost && /html/.test((e.response.content || {}).mimeType || ''); } catch (_) { return false; } });
  return doc ? (doc.serverIPAddress || '').replace(/^\[|\]$/g, '') || null : null;
}

const pct = (x) => `${Math.round(x * 100)} %`;

// Cookies lus dans un HAR (en-têtes Cookie envoyés + Set-Cookie reçus) : pour les HAR importés sans cookie jar.
// Chrome exporte par défaut des HAR « nettoyés » (sans cookies) : on le détecte pour ne pas conclure à tort.
function harCookies(har) {
  if (!har) return { cookies: [], sanitized: true };
  const out = new Map(); let seen = 0;
  for (const e of har.log.entries) {
    let host; try { host = new URL(e.request.url).hostname; } catch (_) { continue; }
    const fromReq = (e.request.cookies || []).map((c) => c.name);
    const hdr = (e.request.headers || []).find((h) => /^cookie$/i.test(h.name));
    const fromHdr = hdr ? String(hdr.value).split(';').map((x) => x.split('=')[0].trim()).filter(Boolean) : [];
    const fromSet = setCookieNames(e);
    if (fromReq.length || fromHdr.length || fromSet.length) seen++;
    [...fromReq, ...fromHdr, ...fromSet].forEach((n) => { if (!out.has(n)) out.set(n, { name: n, domain: host, expires: -1 }); });
  }
  return { cookies: [...out.values()], sanitized: seen === 0 };
}

// --- Origine des tags : qui a chargé quoi (initiateurs CDP de la capture, ou _initiator des HAR exportés par Chrome) ---
const CONTAINER_RX = [
  [(u) => /gtm\.js$/.test(u.pathname) && /^GTM-/.test(u.searchParams.get('id') || ''), (u) => u.searchParams.get('id'), 'GTM'],
  // v0.37.45 : balise Google (G-, AW-, DC-) chargée par le script de GTM : installation que Google ne prendra plus en charge (core/deadlines.js)
  [(u) => /gtm\.js$/.test(u.pathname) && /^(G|AW|DC)-/.test(u.searchParams.get('id') || ''), (u) => u.searchParams.get('id'), 'Google tag', 'gtm.js'],
  [(u) => /\/gtag\/js$/.test(u.pathname) && u.searchParams.get('id'), (u) => u.searchParams.get('id'), 'Google tag'],
  [(u) => /adobedtm\.com$/.test(u.hostname) || /\/launch-[\w-]+(\.min)?\.js$/.test(u.pathname), (u) => `Launch ${u.pathname.split('/').pop()}`, 'Adobe Launch'],
  [(u) => /tagcommander\.com$|commander1\.com$/.test(u.hostname) || /\/tc_[\w]+\.js$/.test(u.pathname), (u) => `Commander Act ${u.pathname.split('/').pop()}`, 'Commander Act'],
];
function containerOfUrl(url) {
  let u; try { u = new URL(url); } catch (_) { return null; }
  const hit = CONTAINER_RX.find(([m]) => m(u));
  return hit ? { id: hit[1](u), type: hit[2], ...(hit[3] ? { loader: hit[3] } : {}) } : null;
}
function initiatorMap(hars, cdpMaps) {
  const map = {};
  (cdpMaps || []).filter(Boolean).forEach((m) => Object.entries(m).forEach(([url, v]) => { if (!map[url] && v && v.by) map[url] = { by: v.by, chain: v.chain || [v.by] }; }));
  (hars || []).filter(Boolean).forEach((har) => har.log.entries.forEach((e) => {
    const ini = e._initiator; if (!ini) return;
    // Toutes les URL de la pile (y compris asynchrone) : un tag Custom HTML GTM s'exécute « inline »,
    // mais gtm.js apparaît plus bas dans la pile
    const chain = []; if (ini.url) chain.push(ini.url);
    let st = ini.stack; while (st) { (st.callFrames || []).forEach((f) => f.url && chain.push(f.url)); st = st.parent; }
    const url = e.request.url.slice(0, 500);
    if (chain.length && !map[url]) map[url] = { by: chain[0].slice(0, 500), chain: [...new Set(chain)].map((x) => x.slice(0, 500)) };
  }));
  return map;
}
// Remonte la chaîne d'initiateurs (parcours en largeur de toute la pile, y compris asynchrone)
// jusqu'au premier container (GTM, Launch, Commander Act…). Un script injecté par GTM qui fait lui-même
// l'appel (Piano, Wizaly…) est rattaché au container qui l'a injecté.
function loadedBy(url, map) {
  const queue = [[url, 0]]; const seen = new Set();
  while (queue.length) {
    const [cur, depth] = queue.shift();
    if (!cur || seen.has(cur) || depth > 8) continue;
    seen.add(cur);
    const c = depth > 0 ? containerOfUrl(cur) : null;
    if (c) return c.id;
    const m = map[cur]; if (!m) continue;
    const inChain = m.chain.map(containerOfUrl).find(Boolean);
    if (inChain) return inChain.id;
    m.chain.forEach((x) => queue.push([x, depth + 1]));
  }
  return map[url] ? 'code de la page' : null;
}
// Origine d'un outil : on essaie toutes ses requêtes (script, hits) et on garde un container s'il y en a un
function toolOrigin(t, map) {
  const found = (t.urls || [t.firstUrl]).filter(Boolean).map((u) => loadedBy(u, map));
  const c = found.find((x) => x && x !== 'code de la page');
  if (c) return c;
  // Hits Google : le paramètre gtm= prouve un envoi par GTM / Google tag, sans dire lequel
  if (t.gtmParam) return 'GTM / Google tag (paramètre gtm=, container non résolu)';
  return found.find(Boolean) || null;
}

// --- Séquence Consent Mode des hits Google (scénario acceptation) ---
const GCS_ORDER = (g) => (g === 'G111' ? 3 : /^G1(01|10)$/.test(g || '') ? 2 : g === 'G100' ? 1 : 0);
function consentSequence(hits) {
  const seq = hits.filter((h) => h.url.searchParams.get('gcs') || h.url.searchParams.get('gcd'))
    .sort((a, b) => String(a.time).localeCompare(String(b.time)))
    .map((h) => ({ time: h.time, host: h.host, tid: h.url.searchParams.get('tid'), en: h.events[0] ?? null, gcs: h.url.searchParams.get('gcs'), gcd: h.url.searchParams.get('gcd'), status: h.status }));
  // Incohérence : après un premier hit G111 (tout accordé), un hit revient à un état moins permissif
  const firstFull = seq.findIndex((x) => x.gcs === 'G111');
  const incoherent = firstFull < 0 ? [] : seq.slice(firstFull + 1).filter((x) => x.gcs && GCS_ORDER(x.gcs) < 3);
  return { seq: seq.slice(0, 60), incoherent };
}

/**
 * @param {object} p { startUrl, rootDomain, harAccept, harPre, harRefuse, cookiesAccept, consentMode, cmp }
 */
async function analyzeMeasurement(p) {
  // HAR importés : pas de cookie jar → cookies relus dans les HAR (si l'export les contient)
  let harSanitized = false;
  if (p.harPre && !(p.cookiesPre && p.cookiesPre.length)) { const r = harCookies(p.harPre); p.cookiesPre = r.cookies; harSanitized = harSanitized || r.sanitized; }
  if (p.harRefuse && !(p.cookiesRefuse && p.cookiesRefuse.length)) { const r = harCookies(p.harRefuse); p.cookiesRefuse = r.cookies; harSanitized = harSanitized || r.sanitized; }
  if (p.harAccept && !(p.cookiesAccept && p.cookiesAccept.length)) { const r = harCookies(p.harAccept); p.cookiesAccept = r.cookies; harSanitized = harSanitized || r.sanitized; }
  const pageHost = new URL(p.startUrl).hostname;
  const har = p.harAccept || p.harPre;
  const pageIp = pageIpFromHar(har, pageHost);
  const vendors = hitsByVendor(har);

  // 1) Mode de collecte par outil
  const collection = [];
  const endpoints = [];
  for (const { vendor, hits } of Object.values(vendors)) {
    const byHost = {};
    // Endpoints tiers regroupés par domaine racine (Floodlight : ad.doubleclick.net + 123.fls.doubleclick.net = 1 entrée)
    const groupKey = (host) => (isSameSite(host, p.rootDomain) ? host : host.split('.').slice(-2).join('.'));
    hits.forEach((h) => (byHost[groupKey(h.host)] = byHost[groupKey(h.host)] || []).push(h));
    Object.values(byHost).forEach((hs) => endpoints.push({ vendor, hits: hs }));
  }
  for (const { vendor, hits } of endpoints) {
    const first = hits[0];
    const c = await classifyEndpoint(first, { pageHost, pageIp, rootDomain: p.rootDomain });
    const serverSide = vendor.id === 'ga4' && isSameSite(first.host, p.rootDomain);
    const scenario = serverSide ? { A: 'S1', B: 'S2', C: 'S2', 'C?': 'S2', D: 'S3', E: 'S3' }[c.scenario] : c.scenario;
    const err = hits.filter((h) => h.status >= 400);
    const count = (list) => Object.entries(list.reduce((a, n) => ((a[n] = (a[n] || 0) + 1), a), {})).map(([n, k]) => `${n}×${k}`);
    const ids = [...new Set(hits.map((h) => h.url.searchParams.get('tid') || (vendor.id === 'floodlight' ? (h.url.pathname.match(/src=(\d+)/) || [])[1] : null)).filter(Boolean))];
    collection.push({
      tool: vendor.label, id: vendor.id, kind: vendor.kind, scenario, clientScenario: c.scenario.replace('?', ''), serverSide, endpoint: first.host, endpoints: [...new Set(hits.map((h) => h.host))], path: first.url.pathname.split(';')[0].slice(0, 80), hits: hits.length, ids,
      genericIds: ids.filter((x) => /^G-(X{4,}|0{6,}|1234567\d{0,3})$/i.test(x)), // v0.37.24 : G-12345678 (identifiant fictif d'un flux vers un relais server-side)
      errors: err.length, errorCodes: [...new Set(err.map((h) => h.status))], errorServer: [...new Set(err.map((h) => h.server).filter(Boolean))],
      errorEvents: count(err.flatMap((h) => (h.events.length ? h.events : ['(sans nom)']))),
      noResponse: hits.filter((h) => !h.status || h.status <= 0).length,
      events: count(hits.flatMap((h) => h.events)).slice(0, 30),
      evidence: c.evidence, ...SCENARIO_INFO[c.scenario.replace('?', '')],
    });
  }
  // Passerelle Conversions API : Meta en server-side partiel (le pixel navigateur reste actif)
  if (vendors.meta_capig) collection.filter((c) => c.id === 'meta' || c.id === 'meta_capig').forEach((c) => { c.serverSide = 'partiel'; });
  // Outil analytics principal = endpoint qui reçoit le plus de hits
  const analytics = collection.filter((c) => c.kind === 'analytics').sort((a, b) => b.hits - a.hits)[0];
  const ga4Props = [...new Set(collection.filter((c) => c.id === 'ga4').flatMap((c) => c.ids))];
  const signalsOnly = [...new Set(collection.filter((c) => c.id === 'ga4_signals').flatMap((c) => c.ids))].filter((id) => !ga4Props.includes(id));

  // 2) Cookies visiteur (scénario accept)
  const ck = p.cookiesAccept || [];
  const now = Date.now() / 1000;
  // Priorité aux cookies d'ID posés par un serveur (FPID, s_vi, s_ecid…), puis _ga
  const VISITOR_RX = /^(FPID|s_vi|s_ecid|_ga|AMCV_|_pcid|atuserid|_pk_id)/;
  const visitorCookie = ['FPID', 's_vi', 's_ecid', '_ga', 'AMCV_', '_pcid', 'atuserid', '_pk_id'].map((n) => ck.find((c) => c.name.startsWith(n))).find(Boolean);
  // Qui a posé le cookie ? On cherche l'en-tête Set-Cookie dans le HAR (≠ "pas HttpOnly" ⇒ JS, déduction fausse)
  const setBy = {};
  for (const e of (har ? har.log.entries : [])) {
    let host; try { host = new URL(e.request.url).hostname; } catch (_) { continue; }
    setCookieNames(e).filter((n) => VISITOR_RX.test(n)).forEach((n) => { if (!setBy[n]) setBy[n] = host; });
  }
  const vcHost = visitorCookie ? setBy[visitorCookie.name] : null;
  const vcServerSet = !!(visitorCookie && (visitorCookie.httpOnly || vcHost));
  // Scénario de l'endpoint qui pose le cookie : même origine = E, sinon celui de la collecte vers ce host
  const vcScenario = !vcHost ? null : vcHost === pageHost ? 'E' : ((collection.find((c) => c.endpoint === vcHost) || {}).clientScenario || null);
  const serverVisitorId = vcServerSet;
  const visitorDays = visitorCookie && visitorCookie.expires > 0 ? Math.round((visitorCookie.expires - now) / 86400) : null;

  // 2b) Origine des tags
  const iniMap = initiatorMap([p.harPre, p.harRefuse, p.harAccept], p.initiators);
  const hasOrigins = Object.keys(iniMap).length > 0;
  const containers = [];
  const seenC = new Set();
  for (const h of [p.harPre, p.harAccept, p.harRefuse].filter(Boolean)) {
    for (const e of h.log.entries) {
      const c = containerOfUrl(e.request.url); if (!c || seenC.has(c.id)) continue;
      seenC.add(c.id);
      containers.push({ ...c, host: (() => { try { return new URL(e.request.url).hostname; } catch (_) { return null; } })(), loadedBy: hasOrigins ? loadedBy(e.request.url.slice(0, 500), iniMap) : null });
    }
  }

  // 3) Signaux complémentaires
  const google = [...(vendors.ga4 ? vendors.ga4.hits : []), ...(vendors.gads ? vendors.gads.hits : []), ...(vendors.ga4_signals ? vendors.ga4_signals.hits : []), ...(vendors.floodlight ? vendors.floodlight.hits : [])];
  const enhancedConversions = google.some((h) => /[?&]em=|(^|&)em=|ec_mode=/.test(h.url.search + '&' + h.body));
  const meta = vendors.meta ? vendors.meta.hits : [];
  const capig = vendors.meta_capig ? vendors.meta_capig.hits : [];
  const metaDedup = meta.some((h) => h.url.searchParams.has('eid'));
  const metaGateway = meta.some((h) => isSameSite(h.host, p.rootDomain));
  const cm = String(p.consentMode || '');
  const cmType = /Advanced/.test(cm) ? 'advanced' : /Consent Mode partiel/.test(cm) ? 'partial' : /Basic/.test(cm) ? 'basic' : /non conditionnés/.test(cm) ? 'fires_before' : /SANS paramètre gcs/.test(cm) ? 'absent' : /accordé par défaut/.test(cm) ? 'default_granted' : /pas de tag Google/.test(cm) ? 'none' : 'unknown';

  // Conformité — base de 120+ outils. Analytics hors Google : peut être en mode exempté CNIL → "à vérifier"
  let hasAAM = false;
  const label = (t) => {
    const g = Object.entries(t.gcs || {}).map(([k, n]) => `gcs=${k}×${n}`).join(', ');
    const exempt = t.category === 'Analytics' && !/GA4|ECID/.test(t.tool)
      ? (/Adobe Analytics/.test(t.tool) && hasAAM ? ' (exemption CNIL exclue : Audience Manager actif)'
        : /Piano/.test(t.tool) && pianoExemptHint ? ' (exempt probable : cookie _pprv présent, _pcid ≤ 13 mois — à confirmer)'
          : /Wizaly/.test(t.tool) && t.anonymized ? ' (mode anonymisé /anonymize/ : exempt possible, à confirmer)' : ' (mode exempt ?)') : '';
    return t.tool + exempt + (t.loadedBy && t.loadedBy !== 'code de la page' ? ` via ${t.loadedBy}` : '') + (g ? ` [${g}]` : '') + (t.pages && t.pages.length ? ` sur ${t.pages.slice(0, 2).join(', ')}${t.pages.length > 2 ? '…' : ''}` : '');
  };
  const withOrigin = (list) => list.map((t) => ({ ...t, loadedBy: hasOrigins ? toolOrigin(t, iniMap) : (t.gtmParam ? 'GTM / Google tag (paramètre gtm=, container non résolu)' : null) }));
  const preAll = withOrigin(trackersIn(p.harPre, p.rootDomain));
  const preTrackers = preAll.filter((t) => t.calls > 0);
  const preLoadedOnly = preAll.filter((t) => t.calls === 0 && !t.cookielessPings).map((t) => t.tool);
  // Pings Google sans cookie avant choix (Consent Mode Advanced) : pas une collecte avec cookie, mais des envois à déclarer / valider
  const prePings = preAll.filter((t) => t.calls === 0 && t.cookielessPings).map((t) => ({ tool: t.tool, pings: t.cookielessPings, loadedBy: t.loadedBy }));
  const cookiesPre = trackingCookies(p.cookiesPre);
  const cookiesRefuse = trackingCookies(p.cookiesRefuse);
  const fmtCookies = (list) => list.map((c) => `${c.tool} (${c.names.join(', ')})`).join(' ; ');
  // Cookies posés en JS (pas de Set-Cookie sur les hits) : rattachés à l'outil par marque, pour aligner trackers.* et le combo
  const attachCookies = (list, cookieList) => list.forEach((t) => {
    const c = cookieList.find((x) => brandKey(x.tool) === brandKey(t.tool));
    if (c) t.cookies = [...new Set([...(t.cookies || []), ...c.names])];
  });
  attachCookies(preTrackers, cookiesPre);
  // Clarity collecte sans _clck → mode sans cookie probable (Consent API) : à nuancer
  // (seulement si les cookies du scénario sont connus : pas le cas des HAR importés de l'extension)
  const clarityNoCookie = (list) => Array.isArray(p.cookiesPre) && p.cookiesPre.length > 0 && list.some((t) => /Clarity/.test(t.tool)) && !cookiesPre.some((c) => c.tool === 'MS Clarity');
  hasAAM = [...preTrackers, ...trackersIn(p.harAccept, p.rootDomain).filter((t) => t.calls > 0)].some((t) => /Audience Manager/.test(t.tool));
  const refuseApplied = p.refuseApplied !== false;
  // Sans horodatage du clic (anciennes captures), le HAR refus inclut le chargement AVANT le clic → pas de verdict
  const refuseTimed = !!p.refuseAt;
  // Indices d'exemption CNIL (mesure d'audience) : Piano (_pprv, _pcid ≤ 13 mois), Wizaly en mode /anonymize/
  const allCookies = [...(p.cookiesPre || []), ...(p.cookiesRefuse || []), ...(p.cookiesAccept || [])];
  const pianoPcid = allCookies.find((c) => c.name === '_pcid');
  const pianoExemptHint = allCookies.some((c) => c.name === '_pprv') && (!pianoPcid || !pianoPcid.expires || pianoPcid.expires <= 0 || (pianoPcid.expires - Date.now() / 1000) / 86400 <= 400);
  const refuseAll = p.harRefuse && refuseApplied && refuseTimed ? withOrigin(trackersIn(p.harRefuse, p.rootDomain, p.refuseAt)) : null;
  const afterRefuse = refuseAll ? refuseAll.filter((t) => t.calls > 0) : null;
  const refusePings = refuseAll ? refuseAll.filter((t) => t.cookielessPings).map((t) => ({ tool: t.tool, pings: t.cookielessPings })) : null;
  if (afterRefuse) attachCookies(afterRefuse, cookiesRefuse);

  // État par défaut du Consent Mode (gcd des hits Google après acceptation)
  const gcdSample = google.map((h) => h.url.searchParams.get('gcd')).find(Boolean);
  // Default présent au premier hit mais absent sur des hits suivants (pages vues après acceptation) : gcd en m/n
  const gcdLater = [...new Set(google.map((h) => h.url.searchParams.get('gcd')).filter(Boolean))].filter((g) => g !== gcdSample);
  const noDefaultLater = gcdLater.filter((g) => { const dd = decodeGcd(g); return dd && GCD_SIGNALS.some((sig) => dd[sig].default === 'absent'); });
  const gcd = decodeGcd(gcdSample);
  const grantedByDefault = gcd ? GCD_SIGNALS.filter((sig) => gcd[sig].default === 'granted') : [];
  const noDefault = gcd ? GCD_SIGNALS.filter((sig) => ['absent', 'non défini'].includes(gcd[sig].default)) : [];

  // 4) Estimation de perte (outil analytics principal)
  const B = BENCH;
  const sc = analytics ? analytics.clientScenario : 'A';
  // Safari : cookie serveur conservé 13 mois seulement si posé depuis la même IP / même origine (D, E)
  const safariCapped = !(serverVisitorId && ['D', 'E'].includes(vcScenario || sc));
  // Calcul unique (core/loss.js), partagé avec le recalage client, l'interface et l'export
  // Comportement face au refus, PAR OUTIL analytics : le Consent Mode ne concerne que les tags Google
  const refuseKnown = !!(p.harRefuse && refuseApplied && refuseTimed);
  const inList = (list, tool) => (list || []).some((t) => brandKey(t.tool) === brandKey(tool));
  const seenTools = new Set();
  const lossTools = collection.filter((c) => c.kind === 'analytics' && c.id !== 'ga4_signals').sort((a, b) => b.hits - a.hits).filter((c) => {
    const k = brandKey(c.tool); if (seenTools.has(k)) return false; seenTools.add(k); return true;
  }).map((c) => {
    let behavior, hint = null;
    if (c.id === 'ga4') {
      behavior = cmType === 'advanced' ? 'cookieless' : cmType === 'basic' ? 'blocked'
        : ['fires_before', 'absent', 'default_granted'].includes(cmType) || (refuseKnown && inList(afterRefuse, c.tool)) ? 'collects' : 'unknown';
      if (behavior === 'collects') hint = 'Consent Mode absent ou non appliqué';
    } else if (refuseKnown) {
      behavior = inList(afterRefuse, c.tool) ? 'collects' : 'blocked';
    } else {
      behavior = inList(preTrackers, c.tool) ? 'collects' : 'unknown';
      if (behavior === 'collects') hint = 'collecte dès l\'arrivée, sans attendre de choix';
    }
    if (behavior === 'collects' && c.id !== 'ga4') {
      const exemptHint = /piano|at internet/i.test(c.tool) ? pianoExemptHint : /wizaly/i.test(c.tool) ? (preAll.concat(afterRefuse || []).some((t) => /wizaly/i.test(t.tool) && t.anonymized)) : false;
      hint = [hint, exemptHint ? 'mode exempté probable (indices observés), à confirmer' : 'exempté CNIL ou non conforme, à vérifier'].filter(Boolean).join(' · ');
    }
    return { tool: c.tool, id: c.id, scenario: c.clientScenario, hits: c.hits, behavior, hint };
  });
  const loss = computeLoss({ consentMode: cmType || null, scenario: sc, safariCapped, tools: lossTools, refuseCaptured: refuseKnown }, null, B, analytics ? analytics.tool : null);

  // 4b) Séquence Consent Mode, noms d'events, fiabilité des endpoints
  const googleAccept = [...(vendors.ga4 ? vendors.ga4.hits : []), ...(vendors.gads ? vendors.gads.hits : []), ...(vendors.floodlight ? vendors.floodlight.hits : [])];
  const cseq = consentSequence(googleAccept);
  const defined = gcd ? GCD_SIGNALS.filter((sig) => ['denied', 'granted'].includes(gcd[sig].default)) : [];
  const BAD_EN = /^(undefined|null|NaN|\[object Object\]|)$/;
  const ga4Seq = (vendors.ga4 ? vendors.ga4.hits : []).slice().sort((a, b) => String(a.time).localeCompare(String(b.time))).flatMap((h) => h.events.map((en) => ({ en, status: h.status })));
  const badEvents = ga4Seq.map((x, i) => ({ ...x, prev: (ga4Seq[i - 1] || {}).en })).filter((x) => BAD_EN.test(String(x.en)));
  const genericIds = [...new Set(collection.flatMap((c) => c.genericIds || []))];
  const genericCookie = allCookies.some((c) => /^_ga_X{4,}$/i.test(c.name));
  const errEndpoints = collection.filter((c) => c.errors > 0);

  // 4c) Consent Mode PAR DESTINATION (GA4, Google Ads, Floodlight)
  // Règle : Basic (aucun envoi sans consentement) = conforme ; Advanced = configuration attendue ? à valider avec le DPO.
  const cbd = CONSENT.consentByDestination({ harPre: p.harPre, harRefuse: refuseKnown ? p.harRefuse : null, harAccept: p.harAccept, refuseAt: p.refuseAt });
  const cbdList = Object.values(cbd.destinations).filter((d) => d.verdict !== 'not_seen');
  const destTxt = (d) => `${d.dest}${d.ids.length ? ` (${d.ids.slice(0, 2).join(', ')})` : ''} : ${d.verdict === 'advanced' ? `Advanced, ${d.pre} ping(s) sans cookie avant choix${d.refuse != null ? ` et ${d.refusePings} après refus` : ''} : configuration attendue ? à valider avec le DPO`
    : d.verdict === 'basic' ? 'Basic, aucun envoi sans consentement : conforme à la règle'
      : d.verdict === 'none' ? 'aucun état de consentement transmis'
        : d.verdict === 'not_conditioned' ? `${d.pre} envoi(s) avant choix sans état de consentement`
          : 'envoi(s) avant choix avec un consentement accordé'}${d.refuseBad ? ` · ${d.refuseBad} envoi(s) après refus non conformes` : ''}`;
  const target = ['basic', 'either', 'advanced'].includes(POLICY.consentModeTarget) ? POLICY.consentModeTarget : 'basic';
  const cmStatus = (() => {
    if (cmType === 'none' && !cbdList.length) return 'n/a';
    if (!['advanced', 'basic', 'partial'].includes(cmType) && !cbdList.length) return 'ko';
    if (['fires_before', 'absent', 'default_granted', 'unknown'].includes(cmType)) return 'ko';
    let st = cmType === 'partial' ? 'partiel' : 'ok';
    const adv = cbd.advanced.length > 0 || cmType === 'advanced';
    const bas = cbd.basic.length > 0 || cmType === 'basic';
    if (adv && target === 'basic' && st === 'ok') st = 'à vérifier';
    if (bas && target === 'advanced' && st === 'ok') st = 'partiel';
    if (cbd.faulty.length || cbdList.some((d) => d.refuseBad)) st = st === 'ko' ? 'ko' : 'partiel';
    return st;
  })();
  const cmEvidence = (cm || 'non évalué') + (cbdList.length ? ` — par balise : ${cbdList.map(destTxt).join(' · ')}`
    : cmType === 'advanced' ? ' — pings sans cookie avant consentement : configuration attendue ? à valider avec le DPO'
      : cmType === 'basic' ? ' — aucun envoi avant consentement : conforme à la règle' : '');

  // 5) Combo parfait — checklist
  const st = (ok, partial) => (ok ? 'ok' : partial ? 'partiel' : 'ko');
  const checks = [
    { id: 'cmp', label: 'CMP en place', status: st(!!p.cmp), evidence: p.cmp ? `CMP détectée : ${p.cmp}` : 'Aucune CMP détectée' },
    { id: 'consent_mode', label: 'Consent Mode v2 (Basic attendu, Advanced à valider avec le DPO)', status: cmStatus, evidence: cmEvidence },
    { id: 'consent_default', label: 'Consent Mode : refusé par défaut', status: !gcd ? 'n/a' : grantedByDefault.length ? 'ko' : !defined.length ? 'ko' : noDefault.length || noDefaultLater.length ? 'partiel' : 'ok',
      evidence: !gcd ? 'Pas de paramètre gcd observé' : grantedByDefault.length ? `gcd=${gcdSample} → ACCORDÉ par défaut : ${grantedByDefault.join(', ')} (doit être refusé par défaut en UE)`
        : !defined.length ? `gcd=${gcdSample} → aucun état par défaut (commande default absente)`
          : noDefault.length ? `gcd=${gcdSample} → default incomplet : ${defined.length}/4 signaux définis, manquants : ${noDefault.join(', ')}` : `gcd=${gcdSample} → refusé par défaut puis mis à jour ✓` },
    { id: 'collect_reliable', label: 'Endpoint de collecte fiable', status: !collection.length ? 'n/a' : errEndpoints.some((c) => c.kind === 'analytics') ? 'ko' : errEndpoints.length ? 'partiel' : 'ok',
      evidence: !collection.length ? 'Aucun endpoint de collecte' : errEndpoints.length
        ? errEndpoints.map((c) => `${c.endpoint}${c.path || ''} (${c.tool}) : ${c.errors}/${c.hits} hits en erreur HTTP ${c.errorCodes.join('/')}${c.errorServer.length ? ` (server: ${c.errorServer.join(', ')})` : ''}${c.errorEvents.length ? ` — events : ${c.errorEvents.slice(0, 8).join(', ')}` : ''}`).join(' · ')
        : `Aucune erreur HTTP sur ${collection.reduce((a, c) => a + c.hits, 0)} hits${collection.some((c) => c.noResponse) ? ` (${collection.reduce((a, c) => a + c.noResponse, 0)} sans réponse enregistrée : beacons)` : ''}` },
    { id: 'event_names', label: 'Noms d\'events et ID de mesure valides', status: !(vendors.ga4) ? 'n/a' : badEvents.length ? 'ko' : (genericIds.length || genericCookie) ? (collection.some((c) => c.id === 'ga4' && c.serverSide) ? 'à vérifier' : 'ko') : 'ok', // v0.37.27 : identifiant fictif vers un relais server-side = pratique courante, à vérifier
      evidence: !(vendors.ga4) ? 'Pas de hit GA4' : [
        badEvents.length ? `${badEvents.length} event(s) GA4 au nom invalide : ${[...new Set(badEvents.map((x) => `« ${x.en || 'vide'} »${x.prev ? ` après ${x.prev}` : ''}`))].slice(0, 4).join(', ')}` : null,
        genericIds.length || genericCookie ? `ID de mesure générique (${[...genericIds, genericCookie ? 'cookie _ga_XXXXXXXX' : null].filter(Boolean).join(', ')}) : ${collection.some((c) => c.id === 'ga4' && c.serverSide) ? 'envoyé au relais server-side, qui renseigne la vraie propriété (non visible depuis le navigateur), à confirmer' : 'ID masqué ou non renseigné, à confirmer'}` : null,
      ].filter(Boolean).join(' · ') || `${new Set(ga4Seq.map((x) => x.en)).size} noms d'events, tous valides` },
    { id: 'pre_consent', label: 'Aucun tracker avant consentement', status: !p.harPre ? 'n/a' : st(preTrackers.length === 0 && cookiesPre.length === 0), evidence: !p.harPre ? 'Scénario non capturé' : (harSanitized ? '[Cookies absents du HAR : contrôle limité aux appels réseau] ' : '') + (cookiesPre.length ? `Cookies posés avant tout choix : ${fmtCookies(cookiesPre)}. ` : '') + (clarityNoCookie(preTrackers) ? 'Clarity collecte sans cookie _clck (mode sans cookie probable). ' : '') + (preTrackers.length ? `Avant tout choix : ${preTrackers.map((t) => label(t) + (t.proof && t.proof.afterPageStartMs != null ? ` (+${(t.proof.afterPageStartMs / 1000).toFixed(1).replace('.', ',')} s${t.cookies.length ? `, cookie ${t.cookies.slice(0, 3).join('/')}` : ''})` : '')).join(', ')}` : 'Aucune collecte avec cookie avant consentement') + (prePings.length ? ` — pings sans cookie (Consent Mode Advanced, gcs=G100) : ${prePings.map((x) => `${x.tool} ×${x.pings}`).join(', ')} : aucun cookie lu ni déposé, envoi à valider avec le DPO` : '') + (preLoadedOnly.length ? ` — chargés sans collecte observée : ${preLoadedOnly.join(', ')}` : '') },
    { id: 'compliance', label: 'Aucun tracker après refus', status: !p.harRefuse ? 'n/a' : !refuseApplied || !refuseTimed ? 'à vérifier' : (afterRefuse.length === 0 && cookiesRefuse.length ? 'à vérifier' : st(afterRefuse.length === 0 && cookiesRefuse.length === 0)), evidence: !p.harRefuse ? 'Scénario non capturé' : !refuseApplied ? 'Refus NON appliqué par le script (bouton CMP introuvable) — contrôle impossible' : !refuseTimed ? 'Capture sans horodatage du clic (version antérieure) — relancer la capture pour un verdict'
      : (afterRefuse.length ? `Collecte après le clic "refuser" : ${afterRefuse.map(label).join(', ')}` : 'Aucun appel de collecte après le clic "refuser"') + (cookiesRefuse.length ? ` — cookies présents en fin de scénario refus : ${fmtCookies(cookiesRefuse)}${afterRefuse.length ? '' : ' (sans envoi de données observé : à vérifier, rien ne montre qu\'ils ont été posés après le clic)'}` : '') },
    { id: 'first_party', label: 'Collecte sur même IP / même origine (D, E ou S3)', status: st(['D', 'E'].includes(sc), ['B', 'C'].includes(sc)), evidence: analytics ? [...new Set(collection.filter((c) => c.kind === 'analytics').map((c) => `${c.tool}${c.ids.length ? ' ' + c.ids.join('/') : ''} : ${c.scenario}${c === analytics ? ' (principal)' : ''}`))].join(' · ') : 'Pas d\'outil analytics détecté' },
    { id: 'server_side', label: 'Server-side tagging', status: st(collection.some((c) => c.serverSide)), evidence: (collection.some((c) => c.serverSide) ? 'sGTM détecté (hit GA4 envoyé à un sous-domaine 1st-party)' : 'Hits envoyés directement aux éditeurs') + (ga4Props.length > 1 ? ` — ⚠️ ${ga4Props.length} propriétés GA4 avec hits collect : ${ga4Props.join(', ')}` : '') + (signalsOnly.length ? ` — ${signalsOnly.join(', ')} vu uniquement dans Google Signals (destination à qualifier)` : '') },
    { id: 'visitor_id', label: 'ID visiteur serveur conservé 13 mois sur Safari', status: !ck.length ? 'à vérifier' : st(serverVisitorId && !safariCapped, serverVisitorId), evidence: !ck.length ? (harSanitized ? 'HAR exporté sans cookies (export « nettoyé » par défaut de Chrome) : réexporter avec « Export HAR (with sensitive data) »' : 'Cookies non disponibles') : !visitorCookie ? 'Cookie visiteur non trouvé'
      : `${visitorCookie.name} : ${visitorDays ?? '?'} j, ` + (!vcServerSet ? 'posé en JS (aucun Set-Cookie observé) → plafonné à 7 j sur Safari'
        : `posé par le serveur${vcHost ? ` (${vcHost}, Set-Cookie)` : ' (HttpOnly)'}` + (safariCapped
          ? ` → plafonné à 7 j sur Safari : ${vcScenario === 'B' ? 'CNAME vers un tiers (CNAME cloaking)' : vcScenario === 'C' ? 'IP différente du site' : 'endpoint de dépôt non identifié dans le HAR (à vérifier)'}`
          : ' → 13 mois conservés sur Safari')) },
    { id: 'enhanced_conversions', label: 'Enhanced Conversions Google', status: !google.length ? 'n/a' : enhancedConversions ? 'partiel' : 'à vérifier',
      evidence: enhancedConversions ? 'Paramètre em présent sur les balises Google : la collecte de données utilisateur est activée. L\'envoi réel sur une conversion n\'est pas vérifié (aucun formulaire rempli ni achat pendant le scan) : à confirmer avec un parcours enregistré ou dans Google Ads' : 'Non observé (n\'apparaît qu\'au moment d\'une conversion, aucune faite pendant le scan) — à vérifier dans Google Ads ou avec un parcours enregistré' },
    { id: 'meta_capi', label: 'Meta Conversions API + déduplication', status: capig.length ? 'partiel' : meta.length ? st(metaGateway, metaDedup) : 'n/a', evidence: capig.length ? `Passerelle Conversions API détectée (${capig[0].host}/events?cee=, ${capig.length} requête(s)) : Meta en server-side partiel, le pixel navigateur reste la source principale · ${metaDedup ? 'event_id (eid) présent sur le pixel : déduplication possible' : meta.length ? 'pas d\'event_id (eid) sur le pixel : déduplication non vérifiable' : 'aucun hit pixel observé'}` : !meta.length ? 'Pas de pixel Meta' : metaGateway ? 'Pixel relayé en 1st-party' : metaDedup ? 'event_id présent sur le pixel : déduplication possible si l\'API Conversions est en place (envoi serveur invisible depuis le navigateur, à confirmer)' : 'Pixel sans event_id → pas de déduplication CAPI (un envoi serveur éventuel n\'est pas vérifiable en crawl)' },
    { id: 'utm_governance', label: 'Gouvernance UTM / capture source côté serveur', status: 'à vérifier', evidence: 'Non observable en crawl — atelier' },
  ];

  if (noDefaultLater.length) { const cd0 = checks.find((c) => c.id === 'consent_default'); if (cd0) cd0.evidence += ` — sur les pages suivantes, la commande default n'est plus envoyée avant les balises (gcd=${noDefaultLater[0]}, état fixé seulement par la mise à jour) : à corriger pour que chaque page déclare le default`; }
  // a. Universal Analytics encore appelé (arrêté par Google le 1er juillet 2024)
  const uaHits = [p.harAccept, p.harPre, p.harRefuse].filter(Boolean).flatMap((h) => h.log.entries).filter((e) => { try { const u = new URL(e.request.url); return /google-analytics\.com$/.test(u.hostname) && /^\/(j\/)?collect$|^\/r\/collect$/.test(u.pathname) && /^UA-/.test(u.searchParams.get('tid') || ''); } catch (_) { return false; } });
  const uaIds = [...new Set(uaHits.map((e) => new URL(e.request.url).searchParams.get('tid')))];
  checks.splice(checks.findIndex((c) => c.id === 'event_names') + 1, 0, { id: 'legacy_ua', label: 'Aucune balise Universal Analytics résiduelle', status: uaIds.length ? 'ko' : 'ok',
    evidence: uaIds.length ? `${uaIds.join(', ')} encore appelé (${uaHits.length} hit(s)) : Universal Analytics ne traite plus aucune donnée depuis le 1er juillet 2024 → balise morte à supprimer (poids, cookies _gid/_gat inutiles)` : 'Aucun hit Universal Analytics' });
  // HAR « avant » inexploitable (import exporté trop tard) : pas de verdict avant consentement
  if (p.preReliable === false) checks.filter((c) => c.id === 'pre_consent').forEach((c) => { c.status = 'à vérifier'; c.evidence = `Capture « avant consentement » quasi vide : contrôle impossible. ${c.evidence}`; });
  // Acceptation non appliquée (bouton CMP non cliqué) : tout ce qui se lit après acceptation est non fiable
  if (p.acceptApplied === false) {
    const AFTER_ACCEPT = ['consent_mode', 'consent_default', 'collect_reliable', 'event_names', 'first_party', 'server_side', 'visitor_id', 'enhanced_conversions', 'meta_capi'];
    checks.filter((c) => AFTER_ACCEPT.includes(c.id)).forEach((c) => { c.status = 'à vérifier'; c.evidence = `Acceptation NON appliquée par le script (bouton « Tout accepter » non trouvé ou sans effet) : contrôle impossible. ${c.evidence}`; });
  }

  // P3 : Consent Mode « ok » seulement si l'état par défaut est complet et la séquence cohérente
  const cmCheck = checks.find((c) => c.id === 'consent_mode');
  const cdCheck = checks.find((c) => c.id === 'consent_default');
  // Un défaut de paramétrage (default incomplet, Floodlight hors Consent Mode, séquence incohérente) prime sur « à vérifier » (Advanced)
  const softOk = (c) => c && ['ok', 'à vérifier'].includes(c.status) && p.acceptApplied !== false;
  if (softOk(cmCheck) && cdCheck && ['ko', 'partiel'].includes(cdCheck.status)) { cmCheck.status = 'partiel'; cmCheck.evidence += ' — état par défaut incomplet (voir contrôle suivant)'; }
  if (softOk(cmCheck) && /sauf balise Floodlight/.test(cm)) cmCheck.status = 'partiel';
  if (cmCheck && cseq.incoherent.length) {
    if (softOk(cmCheck)) cmCheck.status = 'partiel';
    cmCheck.evidence += ` — séquence incohérente après acceptation : ${cseq.incoherent.slice(0, 3).map((x) => `${x.gcs}${x.en ? ` (${x.en})` : ''}`).join(', ')} après un G111`;
  }

  // 6) Offres d'accompagnement déclenchées par les écarts
  const gaps = new Set(checks.filter((c) => ['ko', 'partiel', 'à vérifier'].includes(c.status)).map((c) => c.id));
  const offers = OFFERS.offers.filter((o) => o.triggers.some((t) => gaps.has(t)) || o.triggers.includes('*'))
    .map((o) => ({ ...o, because: checks.filter((c) => o.triggers.includes(c.id) && gaps.has(c.id)).map((c) => c.label) }));

  return {
    collection,
    pageIp,
    ga4Properties: ga4Props,
    consentDefault: gcd,
    consentByDestination: cbd,
    tags: { source: hasOrigins ? (p.initiators && p.initiators.some(Boolean) ? 'initiateurs réseau (capture)' : 'initiateurs HAR') : null, containers,
      tools: (() => {
        const all = [...preTrackers, ...(afterRefuse || []), ...withOrigin(trackersIn(p.harAccept, p.rootDomain))];
        const isC = (x) => x && x !== 'code de la page' && !/non résolu/.test(x);
        const keys = [...new Set(all.map((t) => brandKey(t.tool) + (/first-party/.test(t.tool) ? '#1p' : '')))];
        return keys.map((k) => {
          const same = all.filter((t) => brandKey(t.tool) + (/first-party/.test(t.tool) ? '#1p' : '') === k);
          const lb = (same.find((t) => isC(t.loadedBy)) || same.find((t) => t.loadedBy) || {}).loadedBy || null;
          return { tool: same[0].tool, category: same[0].category, loadedBy: lb };
        });
      })() },
    consentSequence: cseq,
    harSanitized,
    acceptApplied: p.acceptApplied,
    legacyUa: uaIds,
    gaEvents: { invalid: badEvents.slice(0, 20), sequence: ga4Seq.slice(0, 80) },
    trackers: { preConsent: preTrackers, preConsentLoadedOnly: preLoadedOnly, preConsentCookielessPings: prePings, afterRefuseCookielessPings: refusePings, afterRefuse, cookiesPreConsent: cookiesPre, cookiesAfterRefuse: cookiesRefuse },
    loss,
    combo: { checks, score: (() => { const pts = checks.filter((c) => c.status === 'ok').length + 0.5 * checks.filter((c) => c.status === 'partiel').length; const max = checks.filter((c) => !['n/a', 'à vérifier'].includes(c.status)).length; return `${String(pts).replace('.', ',')}/${max}`; })(), scoring: '✅ = 1 point, 🟠 = 0,5, ❌ = 0 ; ❔ et ➖ hors barème' },
    offers,
    sources: Object.values(BENCH).filter((b) => b && b.source).map((b) => ({ source: b.source, url: b.url || null })),
    benchmarksUpdatedAt: BENCH.updatedAt,
  };
}

module.exports = { containerOfUrl, analyzeMeasurement, VENDORS, trackersIn };
