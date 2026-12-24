#!/usr/bin/env node
// capture.js — TrackMap capture layer
// Produit 3 HAR reproductibles par site : preconsent / refuse / accept
// + un summary.json (cookies, hits Google avec paramètres Consent Mode, domaines tiers)
//
// Usage :
//   node capture.js https://www.site.fr
//   node capture.js https://www.site.fr --pages /c/chaussures,/p/sku-123 --headed
//   node capture.js https://www.site.fr --scenarios refuse,accept --full
//
// Options :
//   --pages      Chemins ou URLs à visiter après la landing (séparés par des virgules)
//   --scenarios  preconsent,refuse,accept (défaut : les 3)
//   --headed     Navigateur visible (utile contre l'anti-bot et pour débugger)
//   --wait       Attente après chaque page en ms (défaut 5000)
//   --full       Inclut le body des réponses dans le HAR (fichiers plus lourds)
//   --out        Dossier de sortie (défaut ./captures)
//   --no-utm-check    Ne pas ajouter d'UTM de contrôle (utm_source=audit_test) à la page d'arrivée du scénario « après acceptation »

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { detectCmp, applyConsent, waitForManualConsent } = require('../core/cmp');
const { analyzeMeasurement } = require('../core/measurement');

// ---------- CLI ----------
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i > -1 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
// --import <pre.har> <post.har> : analyse des HAR exportés par l'extension TrackMap (audit manuel)
if (args.includes('--import')) {
  const i = args.indexOf('--import');
  const [preF, postF] = [args[i + 1], args[i + 2]].map((f) => f && path.resolve(f));
  if (!preF || !postF || !fs.existsSync(preF) || !fs.existsSync(postF)) { console.error('Usage: node cli/capture.js --import <pre.har> <post.har>'); process.exit(1); }
  const { isCMPUrl, resolveVendor } = require('../core/vendors');
  const post = JSON.parse(fs.readFileSync(postF, 'utf8'));
  const first = post.log.entries.find((e) => /text\/html/.test((e.response.content || {}).mimeType || '')) || post.log.entries[0];
  const url = new URL(first.request.url).origin + '/';
  const preHar = JSON.parse(fs.readFileSync(preF, 'utf8'));
  // CMP : souvent chargée uniquement dans le HAR « avant » (en cache ensuite)
  const cmpEntry = [...preHar.log.entries, ...post.log.entries].find((e) => isCMPUrl(e.request.url));
  const cmp = cmpEntry ? resolveVendor(cmpEntry.request.url).tool : null;
  const dir = path.resolve('./captures', `${new URL(url).hostname.replace(/^www\./, '')}_import_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(preF, path.join(dir, 'preconsent.har'));
  fs.copyFileSync(postF, path.join(dir, 'accept.har'));
  // Qualité des HAR : export lancé trop tard (HAR « avant » quasi vide), acceptation absente du HAR « après »
  const COLLECT = /\/g\/collect|google-analytics\.com\/.*collect|\/b\/ss\/|facebook\.com\/tr|\/pagead\/|doubleclick\.net|\/event\?s=|analytics\.tiktok\.com|bat\.bing\.com/;
  const postHits = post.log.entries.filter((e) => COLLECT.test(e.request.url) || /[?&]v=2&tid=G-/.test(e.request.url)).length;
  const importWarnings = [];
  if (preHar.log.entries.length < 10) importWarnings.push(`HAR « avant consentement » quasi vide (${preHar.log.entries.length} requête(s)) : export lancé après le chargement de la page, ou sans « Preserve log ». Le contrôle avant consentement n'est pas fiable : réexporter en ouvrant DevTools avant de charger la page.`);
  const isGa4 = (e) => /\/g\/collect/.test(e.request.url) || /[?&]v=2&tid=G-/.test(e.request.url);
  if (preHar.log.entries.some(isGa4) && !post.log.entries.some(isGa4)) importWarnings.push('GA4 envoie des hits avant consentement mais aucun dans le HAR « après acceptation » : HAR coupé trop tôt (GA4 regroupe ses envois), ou GA4 ne se déclenche plus une fois le consentement mémorisé. À confirmer en restant 10 s sur une page avant d\'exporter.');
  if (!postHits) importWarnings.push('Aucun envoi de mesure ni de balise publicitaire dans le HAR « après acceptation » : l\'acceptation n\'a pas été faite pendant l\'enregistrement, ou le HAR a été filtré. Les contrôles après acceptation ne sont pas fiables.');
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ url, source: 'extension', importWarnings, scenarios: {
    preconsent: { har: 'preconsent.har', cmp, errors: [] },
    accept: { har: 'accept.har', cmp, errors: [], cookies: [], consent: { ok: postHits > 0, method: 'import' } },
  } }));
  args.push('--from', dir);
}

// --from <dossier de capture> : ré-analyse les HAR existants (pas de nouveau crawl)
const FROM = opt('from', null) ? path.resolve(opt('from')) : null;
const previous = FROM ? JSON.parse(fs.readFileSync(path.join(FROM, 'summary.json'), 'utf8')) : null;
const startUrl = previous ? previous.url : args.find((a) => /^https?:\/\//.test(a));
if (!startUrl) {
  console.error('Usage: node cli/capture.js <url> [--pages a,b] [--scenarios preconsent,refuse,accept] [--headed] [--chrome] [--wait 5000] [--full] [--out dir]\n       node cli/capture.js --from captures/<dossier>   (ré-analyse sans recrawler)');
  process.exit(1);
}
const flag = (name) => args.includes(`--${name}`);

const origin = new URL(startUrl).origin;
// Domaine racine (eTLD+1 simplifié) : uk.treated.com → treated.com, pour que les sous-domaines
// 1st-party (ex. sGTM sur data-eu.treated.com) ne soient pas comptés comme tiers
const rootDomain = (host) => {
  const parts = host.split('.');
  const twoLevel = /^(co|com|org|net|gouv|ac|gov)\.[a-z]{2}$/.test(parts.slice(-2).join('.'));
  return parts.slice(twoLevel ? -3 : -2).join('.');
};
const siteHost = rootDomain(new URL(startUrl).hostname);
const siteLabel = new URL(startUrl).hostname.replace(/^www\./, '');
const pages = (opt('pages', '') || '').split(',').filter(Boolean).map((p) => (p.startsWith('http') ? p : origin + p));
const scenarios = opt('scenarios', 'preconsent,refuse,accept').split(',');
const WAIT = parseInt(opt('wait', '5000'), 10);
// TRACKMAP_HEADLESS=1 (serveur sans écran, v0.37.46) : l'option navigateur visible est ignorée
const HEADED = flag('headed') && !process.env.TRACKMAP_HEADLESS;
const FULL = flag('full');
// --ux : scan UX / CRO (v0.36) : captures d'écran desktop et mobile + HTML de chaque page après acceptation, Core Web Vitals (PageSpeed)
const UX = flag('ux');
// --context <json> (v0.37) : contexte saisi au lancement (type de site, objectif, conversion attendue, notes, type de chaque page)
const CONTEXT = (() => { try { const c = JSON.parse(opt('context', 'null')); if (!c || typeof c !== 'object') return null; const t = (v, n) => String(v || '').trim().slice(0, n); const pt = c.pageTypes && typeof c.pageTypes === 'object' ? Object.fromEntries(Object.entries(c.pageTypes).slice(0, 20).map(([k, v]) => [t(k, 300), t(v, 40)])) : {}; return { siteType: t(c.siteType, 60), objective: t(c.objective, 80), conversion: t(c.conversion, 200), notes: t(c.notes, 1000), pageTypes: pt }; } catch (_) { return null; } })();
let acceptState = null; let uxPack = null;
// Pages clés choisies automatiquement quand aucune page n'est fournie (--no-auto-pages pour s'en tenir à la page de départ)
const AUTO_PAGES = !flag('no-auto-pages') && !pages.length;
const AUTO_MAX = Math.min(Math.max(parseInt(opt('auto-pages-max', '3'), 10) || 3, 1), 5);
let autoDone = false;

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = FROM || path.resolve(opt('out', './captures'), `${siteLabel}_${stamp}`);
fs.mkdirSync(outDir, { recursive: true });

// ---------- Helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  // Petit scroll pour déclencher le lazy-load / les tags au scroll
  await page.mouse.wheel(0, 1500).catch(() => {});
  await sleep(WAIT);
}

// Anti-bot (DataDome, Cloudflare, PerimeterX…) : détection de la page de challenge
async function isBotChallenge(page) {
  if (page.frames().some((f) => /captcha-delivery\.com|challenges\.cloudflare\.com|px-captcha|hcaptcha\.com/.test(f.url()))) return true;
  const txt = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 2000) : '')).catch(() => '');
  return /pas à un robot|not a robot|vérification de sécurité|verify you are human|checking your browser|un instant/i.test(txt);
}

// En --headed : on attend que l'utilisateur résolve le challenge (max 3 min). En headless : on signale.
async function handleBotChallenge(page, log) {
  if (!(await isBotChallenge(page))) return true;
  if (!HEADED) {
    console.warn('  ⛔ Anti-bot détecté — capture inexploitable. Relance avec --headed pour résoudre la vérification à la main.');
    log.errors.push('anti-bot challenge (headless)');
    return false;
  }
  console.log('  🧩 Anti-bot détecté → résous la vérification dans la fenêtre du navigateur (3 min max)…');
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    await sleep(2000);
    if (!(await isBotChallenge(page))) {
      console.log('  ✓ Vérification passée');
      log.botChallenge = 'résolu manuellement';
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await sleep(2000);
      return true;
    }
  }
  console.warn('  ⛔ Vérification non résolue après 3 min');
  log.errors.push('anti-bot challenge non résolu');
  return false;
}

// ---------- Pages clés : liens de la page de départ qui mènent vers la conversion ----------
// Un lien par famille (souscription / devis, panier, réservation, contact, offre / produit), les plus courts d'abord.
const KEY_RULES = [
  { group: 'conversion', weight: 6, re: /devis|simulat|souscri|adh[eé]si|ouvrir[- ]?un[- ]?compte|ouverture[- ]de[- ]compte|inscription|essai[- ]gratuit|demande[- ]de[- ]d[eé]mo|get[- ]?started|sign[- ]?up|quote/i },
  { group: 'panier', weight: 6, re: /panier|\/cart\b|basket|checkout|commande/i },
  { group: 'reservation', weight: 6, re: /r[eé]serv|booking|billet/i },
  { group: 'contact', weight: 4, re: /contact|rendez[- ]vous|\brdv\b|rappel|trouver[- ]une[- ]agence|agences?\b/i },
  { group: 'offre', weight: 3, re: /produit|product|\/p\/|fiche|programme|offres?\b|tarifs?\b|prix|pricing|nos[- ]|assurance-|credit|cr[eé]dit|compte-/i },
];
const KEY_EXCLUDE = /connexion|login|logout|se[- ]connecter|espace[- ](client|perso|adh)|mon[- ]compte|mentions|cookie|confidentialit|donn[eé]es[- ]perso|privacy|cg[uv]|conditions[- ]g[eé]n|recrut|carri[eè]re|emploi|jobs?\b|presse|press\b|blog|actualit|news|faq|aide|help|plan[- ]du[- ]site|sitemap|accessibilit|\.(pdf|jpe?g|png|zip|docx?)$/i;
async function discoverKeyPages(page) {
  const start = new URL(page.url());
  const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].slice(0, 800).map((a) => ({ href: a.href, text: (a.innerText || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim().slice(0, 80) }))).catch(() => []);
  const best = {};
  for (const l of links) {
    let u; try { u = new URL(l.href); } catch (_) { continue; }
    if (!/^https?:$/.test(u.protocol) || (u.hostname !== siteHost && !u.hostname.endsWith('.' + siteHost))) continue;
    u.hash = '';
    const key = `${u.hostname}${u.pathname}`;
    if (u.pathname === start.pathname && u.hostname === start.hostname) continue;
    const hay = `${decodeURIComponent(u.pathname)} ${l.text}`;
    if (KEY_EXCLUDE.test(hay)) continue;
    const rule = KEY_RULES.find((r) => r.re.test(hay)); if (!rule) continue;
    const depth = u.pathname.split('/').filter(Boolean).length;
    const score = rule.weight * 10 - depth - (u.search ? 3 : 0) - (u.hostname !== start.hostname ? 2 : 0);
    const cur = best[rule.group];
    if (!cur || score > cur.score) best[rule.group] = { url: u.href, key, score, group: rule.group };
  }
  return Object.values(best).sort((a, b) => b.score - a.score).slice(0, AUTO_MAX).map((x) => x.url);
}

async function waitForCmp(page, timeoutMs = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const cmp = await detectCmp(page);
    if (cmp) return cmp;
    await sleep(500);
  }
  return null;
}

// ---------- Un scénario = un contexte navigateur vierge + un HAR ----------
async function runScenario(browser, scenario) {
  const harPath = path.join(outDir, `${scenario}.har`);
  const context = await browser.newContext({
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    viewport: { width: 1440, height: 900 },
    recordHar: { path: harPath, content: FULL ? 'embed' : 'omit' },
  });
  const page = await context.newPage();
  // Initiateur de chaque requête (via CDP) : quel script / container a chargé quel outil
  const initiators = {};
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', (ev) => {
      const url = String(ev.request.url).slice(0, 500);
      if (initiators[url] || Object.keys(initiators).length > 8000 || url.startsWith('data:')) return;
      const ini = ev.initiator || {};
      const chain = []; if (ini.url) chain.push(ini.url);
      let st = ini.stack; while (st) { (st.callFrames || []).forEach((f) => f.url && chain.push(f.url)); st = st.parent; }
      const uniq = [...new Set(chain)].slice(0, 12).map((x) => x.slice(0, 500));
      initiators[url] = { type: ini.type, by: uniq[0] || null, chain: uniq };
    });
  } catch (_) { /* CDP indisponible (Firefox / WebKit) : pas d'origine des tags */ }
  const log = { scenario, cmp: null, consent: null, pages: [], errors: [] };

  page.on('pageerror', (e) => log.errors.push(String(e.message).slice(0, 200)));
  // Lecture ciblée des scripts et réponses (module CRO, v0.34) : seuls les signaux sont gardés (core/cro.js), jamais le contenu
  const croPending = [];
  const { scanBody } = require('../core/cro');
  page.on('response', (resp) => {
    const type = resp.request().resourceType();
    if (!['script', 'xhr', 'fetch'].includes(type) || resp.status() >= 300) return;
    const ct = (resp.headers()['content-type'] || '') || type;
    croPending.push(resp.text().then((text) => { const sig = scanBody(resp.url(), `${type} ${ct}`, text); if (sig) (log.cro = log.cro || []).push(sig); }).catch(() => {}));
  });

  try {
    // 1) Landing
    // v0.37.14 : taux d'arrivée. Le scénario « après acceptation » s'ouvre avec des UTM de contrôle (core/arrival.js) :
    // conservés dans les redirections ? transmis par le premier envoi de mesure ? (--no-utm-check pour s'en passer)
    const landingUrl = scenario === 'accept' && !flag('no-utm-check') ? (() => { const u = new URL(startUrl); if (!u.searchParams.has('utm_source')) { u.searchParams.set('utm_source', 'audit_test'); u.searchParams.set('utm_medium', 'test'); u.searchParams.set('utm_campaign', 'audit_test'); } return u.href; })() : startUrl;
    const resp = await page.goto(landingUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    if (landingUrl !== startUrl) {
      log.landingRequested = landingUrl; log.landingFinal = page.url().slice(0, 500);
      try { const chain = []; let rq = resp && resp.request().redirectedFrom(); while (rq && chain.length < 10) { chain.unshift(rq.url().slice(0, 300)); rq = rq.redirectedFrom(); } log.landingRedirects = chain; } catch (_) { /* chaîne de redirection illisible */ }
    }
    if (resp) {
      const h = resp.headers();
      log.landingStatus = resp.status();
      // Protection anti-bot présente ≠ blocage : DataDome ajoute ses en-têtes même quand on passe
      const vendor = h['x-datadome'] || h['x-dd-b'] ? 'DataDome' : h['cf-mitigated'] ? 'Cloudflare' : /akamai/i.test(h['server'] || '') ? 'Akamai' : null;
      if (vendor) log.protection = vendor;
      if (resp.status() >= 400) log.antiBot = { status: resp.status(), vendor: vendor || 'inconnu' };
    }
    await sleep(1500);
    if (!(await handleBotChallenge(page, log))) throw new Error('Bloqué par l\'anti-bot');
    const cmp = await waitForCmp(page);
    log.cmp = cmp ? cmp.name : null;
    await settle(page);
    if (log.landingRequested) log.landingAfterLoad = page.url().slice(0, 500);
    log.pages.push(startUrl);
    if (AUTO_PAGES && !autoDone) {
      autoDone = true;
      const found = await discoverKeyPages(page).catch(() => []);
      pages.push(...found);
      console.log(found.length ? `    ↳ Pages clés choisies : ${found.map((u) => new URL(u).pathname).join(', ')}` : '    ↳ Aucune page clé trouvée dans les liens de la page de départ');
    }

    // 2) Action consentement
    if (scenario === 'refuse' || scenario === 'accept') {
      log.consent = await applyConsent(page, scenario);
      if (!log.consent.ok && HEADED) {
        // Bouton introuvable → on laisse l'utilisateur cliquer lui-même, puis on reprend
        const verb = scenario === 'refuse' ? 'REFUSER (Refuser / Non merci / Continuer sans accepter)' : 'ACCEPTER (Tout accepter)';
        console.log(`  👉 Bouton non trouvé automatiquement : clique toi-même sur ${verb} dans la fenêtre (2 min max)…`);
        const done = await waitForManualConsent(page);
        log.consent = { ...log.consent, method: done ? 'manuel' : null, ok: done };
        console.log(done ? '  ✓ Choix enregistré, la capture reprend' : '  ⛔ Aucun clic détecté');
      }
      // Horodatage du choix : seuls les appels APRÈS ce moment comptent pour le contrôle "après refus"
      if (log.consent.ok) log.consentAt = new Date(Date.now() - (log.consent.method === 'manuel' ? 2500 : 0)).toISOString();
      if (!log.consent.ok) console.warn(`  ⚠️  [${scenario}] Bouton CMP introuvable — capture à vérifier (essayer --headed)`);
      await settle(page);
      // Recharge pour capturer un "vrai" pageview avec le consentement stocké
      log.reloadAt = new Date().toISOString(); // v0.37.14 : un envoi de mesure avant ce moment = page d'arrivée mesurée dès le choix
      await page.reload({ waitUntil: 'domcontentloaded' });
      await handleBotChallenge(page, log);
      await settle(page);
    }

    // 3) Parcours
    for (const url of pages) {
      // Page qui ne charge pas (coupure réseau, site indisponible) : erreur gardée, page jamais comptée comme visitée
      let loaded = true;
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => { loaded = false; log.errors.push(`goto ${url}: ${e.message}`); });
      if (!loaded) continue;
      if (!(await handleBotChallenge(page, log))) break;
      await settle(page);
      log.pages.push(url);
    }

    log.cookies = (await context.cookies()).map((c) => ({ name: c.name, domain: c.domain, expires: c.expires, httpOnly: c.httpOnly, secure: c.secure }));
    // Noms des clés du stockage local : certaines CMP y gardent le choix (Didomi : didomi_token), sans cookie
    log.storageKeys = await page.evaluate(() => Object.keys(window.localStorage)).catch(() => []);
  } catch (e) {
    log.errors.push(e.message);
  } finally {
    await Promise.race([Promise.allSettled(croPending), new Promise((r) => setTimeout(r, 5000))]);
    // Scan UX : état du navigateur après acceptation (cookies du choix), réutilisé pour des captures sans bandeau. Jamais écrit dans summary.json
    if (UX && scenario === 'accept') { try { acceptState = await context.storageState(); } catch (_) { acceptState = null; } }
    await context.close(); // écrit le HAR
  }
  log.har = path.basename(harPath);
  if (Object.keys(initiators).length) {
    log.initiators = `${scenario}.initiators.json`;
    fs.writeFileSync(path.join(outDir, log.initiators), JSON.stringify(initiators));
  }
  return log;
}

// ---------- Analyse rapide du HAR (le détail reste dans TrackMap) ----------
function summarizeHar(harFile) {
  const har = JSON.parse(fs.readFileSync(harFile, 'utf8'));
  const entries = har.log.entries;
  const thirdParty = new Set();
  const tms1p = []; const gtg = []; // v0.37.14 : gestionnaire de balises servi depuis le domaine du site, contrôles Google Tag Gateway (gtg_health)
  const googleHits = [];
  const measureHits = []; // v0.37.19 : envois des outils de mesure d'audience hors Google (Piano, Adobe, Matomo) : heure seulement (taux d'arrivée)
  // Lecteur YouTube intégré : ses appels doubleclick (/pagead/id) ne sont pas des balises Google du site
  const youtube = entries.some((e) => { try { return /(^|\.)youtube(-nocookie)?\.com$/.test(new URL(e.request.url).hostname); } catch (_) { return false; } });

  for (const e of entries) {
    let u;
    try { u = new URL(e.request.url); } catch (_) { continue; }
    if (!/^https?:$/.test(u.protocol) || !u.hostname) continue; // data:, blob:, chrome-extension:… : ni hôte ni hit
    if (youtube && /doubleclick\.net$/.test(u.hostname) && /^\/(pagead\/id|instream\/)/.test(u.pathname)) { if (u.hostname !== siteHost && !u.hostname.endsWith('.' + siteHost)) thirdParty.add(u.hostname); continue; }
    if (u.hostname !== siteHost && !u.hostname.endsWith('.' + siteHost)) thirdParty.add(u.hostname);
    if ((u.hostname === siteHost || u.hostname.endsWith('.' + siteHost)) && (/\/gtm\.js$/.test(u.pathname) || /^GTM-[A-Z0-9]+$/.test(u.searchParams.get('id') || '')) && tms1p.length < 10) tms1p.push({ host: u.hostname, id: u.searchParams.get('id') || null, gtg: u.searchParams.get('gtg_health') === '1' });
    if (u.searchParams.get('gtg_health') === '1' && gtg.length < 5) gtg.push({ host: u.hostname, id: u.searchParams.get('id') || null });

    // Hits de mesure Google (GA4, UA legacy, Ads, Floodlight) — y compris sGTM sur 1st-party via /g/collect
    const googleHost = /google-analytics\.com|googletagmanager\.com|doubleclick\.net|googleadservices\.com|googlesyndication\.com|(^|\.)google\.[a-z.]+$/.test(u.hostname);
    const googlePath = /\/g\/collect|\/collect$|\/pagead\/|\/ccm\/collect|\/pagead\/viewthroughconversion|\/activityi?;/.test(u.pathname);
    // googlePath seul sur un host 1st-party = sGTM (/g/collect uniquement, pour éviter les faux positifs)
    const ga4Params = u.searchParams.get('v') === '2' && /^G-[A-Z0-9]+$/.test(u.searchParams.get('tid') || '');
    { const mt = /\.pa-cd\.com$|\.xiti\.com$|\.ati-host\.net$|\.piano\.io$/.test(u.hostname) || /\/hit\.xiti$/.test(u.pathname) || (/^\/event$/.test(u.pathname) && u.searchParams.has('s') && u.searchParams.has('idclient')) ? 'Piano Analytics' : /\/b\/ss\//.test(u.pathname) || (/\.adobedc\.net$/.test(u.hostname) && /\/ee\/|\/interact|\/collect/.test(u.pathname)) ? 'Adobe Analytics' : /\/(matomo|piwik)\.php$/.test(u.pathname) ? 'Matomo' : null;
      if (mt && !/\.js$/.test(u.pathname) && measureHits.length < 80) measureHits.push({ time: e.startedDateTime, tool: mt, status: e.response ? e.response.status : null }); }
    if ((googleHost && googlePath) || (!googleHost && (/\/g\/collect/.test(u.pathname) || ga4Params))) {
      // Noms d'events : paramètre en= de l'URL, ou une ligne par event dans le corps des envois groupés (POST)
      const body = (e.request.postData && e.request.postData.text) || '';
      const lines = body.split('\n').filter((l) => /(^|&)en=/.test(l));
      const events = lines.length ? lines.map((l) => new URLSearchParams(l).get('en')) : u.searchParams.has('en') ? [u.searchParams.get('en')] : [];
      const status = e.response ? e.response.status : null;
      const serverHeader = status >= 400 ? (((e.response.headers || []).find((h) => /^server$/i.test(h.name)) || {}).value || null) : undefined;
      googleHits.push({
        time: e.startedDateTime,
        host: u.hostname,
        path: u.pathname,
        tid: u.searchParams.get('tid'),
        en: events[0] ?? null,
        events,
        status,
        ...(serverHeader !== undefined ? { server: serverHeader } : {}),
        gcs: u.searchParams.get('gcs'),
        gcd: u.searchParams.get('gcd'),
        npa: u.searchParams.get('npa'),
        // v0.37.14 : paramètres de campagne présents dans l'adresse transmise (dl) ? (taux d'arrivée, core/arrival.js) ; l'adresse elle-même n'est pas gardée
        ...(() => { const dl = u.searchParams.get('dl') || new URLSearchParams(body.split('\n')[0]).get('dl'); return dl ? { dlUtm: /[?&](utm_source|gclid)=/.test(dl) } : {}; })(),
      });
    }
  }
  return { totalRequests: entries.length, thirdPartyHosts: [...thirdParty].sort(), googleHits, ...(measureHits.length ? { measureHits } : {}), ...(tms1p.length ? { tmsFirstParty: tms1p } : {}), ...(gtg.length ? { gtgHealth: gtg } : {}) };
}

// Lecture Consent Mode sur le scénario pré-consentement
function consentModeVerdict(pre0, accept0) {
  if (!pre0) return 'n/a';
  // Appels du lecteur vidéo YouTube (doubleclick /pagead/id, /instream/) : jamais une balise Google du site.
  // Filtrés ici aussi pour que la ré-analyse d'un ancien scan donne le même verdict qu'un scan récent.
  const playerHit = (h) => /doubleclick\.net$/.test(h.host || '') && /^\/(pagead\/id|instream\/)/.test(h.path || '');
  const clean = (x) => (x ? { ...x, googleHits: (x.googleHits || []).filter((h) => !playerHit(h)) } : x);
  const pre = clean(pre0); const accept = clean(accept0);
  const hits = pre.googleHits;
  if (hits.length === 0) {
    // Rien avant consentement : Basic Consent Mode… ou simple blocage par la CMP sans Consent Mode.
    // On tranche avec les hits APRÈS acceptation : présence du paramètre gcs = Consent Mode implémenté.
    const after = accept ? accept.googleHits : [];
    if (!after.length) return 'Aucun hit Google avant ni après consentement → pas de tag Google détecté';
    const ga4After = after.filter((h) => /\/g\/collect/.test(h.path));
    // Floodlight /activity, /ccm/s/ et scripts /pagead/js : pas d'état lisible dans l'URL, ils ne servent pas à trancher
    const readable = after.filter((h) => !/^\/activity|^\/ccm\/s\/|\/pagead\/js\/|\.js$/.test(h.path));
    const ref = ga4After.length ? ga4After : readable.length ? readable : after;
    // gcs ou gcd : les deux prouvent que la balise connaît l'état de consentement
    const withGcs = ref.filter((h) => h.gcs || h.gcd);
    if (withGcs.length === ref.length) return `Aucun hit Google avant consentement, gcs=${[...new Set(withGcs.map((h) => h.gcs).filter(Boolean))].join(',')} après acceptation → Basic Consent Mode`;
    if (withGcs.length === 0) return `Aucun hit Google avant consentement, mais ${ref.length} hit(s) après acceptation SANS paramètre gcs → Consent Mode absent (tags simplement bloqués par la CMP)`;
    return `⚠️ Aucun hit Google avant consentement ; après acceptation ${withGcs.length}/${ref.length} hits avec gcs → Consent Mode partiel (certains tags sans Consent Mode)`;
  }
  const withGcs = hits.filter((h) => h.gcs);
  if (withGcs.length === hits.length) {
    // gcs = G1<ad_storage><analytics_storage> → G100 = tout refusé
    const denied = withGcs.every((h) => h.gcs === 'G100');
    return denied
      ? 'Hits Google cookieless avant consentement (gcs=G100) → Advanced Consent Mode'
      : `⚠️ Hits Google avant consentement avec gcs=${[...new Set(withGcs.map((h) => h.gcs))].join(',')} → consentement accordé par défaut ? À investiguer`;
  }
  const acceptHasGcs = accept && accept.googleHits.some((h) => h.gcs);
  // Consent Mode en place (tous les hits avec gcs sont refusés) : seule une balise Floodlight échappe au consentement
  const isFloodlight = (h) => /^DC-/.test(h.tid || '') || (/ad\.doubleclick\.net$/.test(h.host) && /^\/ccm\//.test(h.path));
  const noGcs = hits.filter((h) => !h.gcs);
  if (acceptHasGcs && withGcs.length && withGcs.every((h) => h.gcs === 'G100') && noGcs.every(isFloodlight)) {
    const ids = [...new Set(noGcs.map((h) => h.tid).filter(Boolean))];
    return `Hits Google cookieless avant consentement (gcs=G100) → Advanced Consent Mode, sauf balise Floodlight sans état de consentement${ids.length ? ` (${ids.join(', ')})` : ''}`;
  }
  if (acceptHasGcs) return `⚠️ ${hits.length} hit(s) Google partent AVANT consentement (${hits.length - withGcs.length} sans gcs) alors que le Consent Mode est présent après acceptation → tags non conditionnés au consentement`;
  return `⚠️ ${hits.length - withGcs.length} hit(s) Google avant consentement SANS paramètre gcs → Consent Mode absent ou mal branché`;
}

// ---------- Contrôle de chaque scénario ----------
// Trace laissée par la CMP quand le visiteur a fait un choix, en cookie ou dans le stockage local (absente = clic sans effet).
// Didomi : didomi_token, ou euconsent-v2 (chaîne TCF) quand le site est en mode TCF ; didomi_dcs ne compte pas, il existe avant tout choix.
const CHOICE_COOKIE = { OneTrust: /^OptanonAlertBoxClosed$/, Didomi: /^didomi_token$|^euconsent-v2$/, 'TrustCommander (Commander Act)': /^TC_PRIVACY$/, Axeptio: /^axeptio_cookies$/, Cookiebot: /^CookieConsent$/ };
function checkScenarios(results) {
  const { resolveVendor } = require('../core/vendors');
  let matchesChoice = null; try { ({ matchesChoice } = require('../core/cmp')); } catch (_) { /* ancienne version */ }
  const out = {};
  for (const [k, r] of Object.entries(results)) {
    const reasons = []; let status = 'ok';
    const ko = (t) => { reasons.push(t); status = 'ko'; };
    const warn = (t) => { reasons.push(t); if (status === 'ok') status = 'warn'; };
    if ((r.totalRequests || 0) < 3) ko(`${r.totalRequests || 0} requête(s) seulement : page bloquée ou inaccessible`);
    // Pages du parcours qui n'ont pas chargé : le scan ne couvre pas tout ce qui était prévu
    const notLoaded = [...new Set((r.errors || []).filter((e) => /^goto \S+: [\s\S]*(net::ERR_|Timeout \d+ms exceeded)/.test(e)).map((e) => { const u = e.split(' ')[1].replace(/:$/, ''); try { return new URL(u).pathname; } catch (_) { return u; } }))];
    if (notLoaded.length) warn(`${notLoaded.length} page(s) non chargée(s) (${notLoaded.join(', ')}) : coupure réseau ou site indisponible, relancer le scan`);
    if (k === 'refuse' || k === 'accept') {
      const verb = k === 'refuse' ? 'refus' : 'acceptation';
      const c = r.consent || {};
      if (!c.ok) ko(`bouton d'${verb} introuvable : aucun choix fait`);
      else {
        const other = k === 'refuse' ? 'accept' : 'refuse';
        if (c.label && matchesChoice && typeof matchesChoice === 'function' && matchesChoice(other, c.label)) ko(`le bouton cliqué (« ${c.label} ») correspond à l'inverse du choix voulu`);
        const re = CHOICE_COOKIE[c.cmp || r.cmp];
        const stored = Array.isArray(r.cookies) && (r.cookies.some((x) => re && re.test(x.name)) || (r.storageKeys || []).some((n) => re && re.test(n)));
        // Bandeau maison (v0.36) : le cookie de choix posé après le refus doit aussi exister après l'acceptation
        if (!re && k === 'accept' && results.refuse && Array.isArray(r.cookies)) {
          const before = new Set(((results.preconsent || {}).cookies || []).map((x) => x.name));
          const marks = ((results.refuse || {}).cookies || []).map((x) => x.name).filter((n) => CONSENT_COOKIE.test(n) && !before.has(n));
          if (marks.length && !r.cookies.some((x) => marks.includes(x.name))) warn(`choix non enregistré après acceptation : le cookie de consentement posé après le refus (${[...new Set(marks)].slice(0, 2).join(', ')}) est absent${c.method === 'manuel' ? ' (clic fait à la main)' : ''}`);
        }
        if (re && Array.isArray(r.cookies) && !stored) warn(`choix non enregistré par la CMP ${c.cmp || r.cmp} (aucune trace du choix dans les cookies ni le stockage du navigateur après le clic${c.label ? ` sur « ${c.label} »` : ''})`);
      }
      if (k === 'accept' && c.ok) {
        const ads = (r.thirdPartyHosts || []).filter((h) => { try { return resolveVendor(`https://${h}/`).category === 'Ads'; } catch (_) { return false; } });
        // v0.37.17 : mesure d'audience autorisée après le clic (gcs=G1x1, ou cookie _ga absent sans choix) = acceptation effective, site simplement sans publicité
        const t0 = r.consentAt ? Date.parse(r.consentAt) : 0; const pre = new Set(((results.preconsent || {}).cookies || []).map((x) => x.name));
        const grantedAfter = (r.googleHits || []).some((h) => Date.parse(h.time) >= t0 && /^G1[01]1$/.test(h.gcs || '')) || (r.cookies || []).some((x) => /^_ga(_|$)/.test(x.name) && !pre.has(x.name));
        if (!ads.length && !grantedAfter) warn('aucune balise publicitaire vue après acceptation : site sans publicité, ou acceptation sans effet');
      }
    }
    out[k] = { status, reasons, label: r.consent && r.consent.label ? r.consent.label : null };
  }
  return out;
}

// ---------- CMP du site (v0.34) ----------
// CMP reconnue si un scénario l'a identifiée. Sinon, bandeau maison (ex. American Express) : le bouton de choix a été cliqué
// ET un cookie de consentement apparaît après le clic, absent sans choix → « propriétaire (non identifiée) ».
// Un clic sans cookie de consentement nouveau ne suffit pas : pas de CMP affirmée.
const CONSENT_COOKIE = /consent|optanon|didomi|axeptio|tarteaucitron|cookiebot|cookielaw|cookie_?pref|privacy|gdpr|rgpd|^ucm|^cmp|tc_privacy|euconsent|^usprivacy/i;
function siteCmp(results) {
  const named = [results.accept, results.refuse, results.preconsent].map((r) => r && r.cmp).find(Boolean);
  if (named) return { name: named, identified: true, evidence: `CMP détectée : ${named}` };
  const before = new Set(((results.preconsent || {}).cookies || []).map((c) => c.name));
  for (const r of [results.refuse, results.accept]) {
    if (!r || !r.consent || !r.consent.ok) continue;
    const fresh = (r.cookies || []).map((c) => c.name).filter((n) => CONSENT_COOKIE.test(n) && !before.has(n));
    if (fresh.length) return { name: 'propriétaire (non identifiée)', identified: false, evidence: `Bandeau de consentement maison : choix « ${r.consent.label || r.scenario} » enregistré, cookie(s) ${[...new Set(fresh)].slice(0, 4).join(', ')} posé(s) après le clic` };
  }
  return null;
}

// ---------- Main ----------
(async () => {
  const results = {};
  if (FROM) {
    console.log(`▶ Ré-analyse ${startUrl} ← ${outDir}`);
    for (const [s, prev] of Object.entries(previous.scenarios || {})) {
      // on garde le journal de capture, on recalcule tout le reste depuis le HAR
      const log = { scenario: s, cmp: prev.cmp, consent: prev.consent, pages: prev.pages, errors: prev.errors || [], cookies: prev.cookies, storageKeys: prev.storageKeys, har: prev.har, landingStatus: prev.landingStatus, protection: prev.protection || (prev.antiBot && prev.antiBot.status < 400 ? prev.antiBot.vendor : undefined), antiBot: prev.antiBot && prev.antiBot.status >= 400 ? prev.antiBot : undefined, botChallenge: prev.botChallenge, consentAt: prev.consentAt, initiators: prev.initiators, cro: prev.cro, reloadAt: prev.reloadAt, landingRequested: prev.landingRequested, landingFinal: prev.landingFinal, landingAfterLoad: prev.landingAfterLoad, landingRedirects: prev.landingRedirects };
      results[s] = { ...log, ...summarizeHar(path.join(outDir, prev.har)) };
      console.log(`  • ${s} : ${results[s].totalRequests} requêtes, ${results[s].googleHits.length} hits Google, CMP: ${log.cmp || 'non détectée'}`);
    }
  } else {
  console.log(`▶ Capture ${startUrl} → ${outDir}`);
  const browser = await chromium.launch({
    headless: !HEADED,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    channel: !process.env.CHROMIUM_PATH && flag('chrome') ? 'chrome' : undefined, // optionnel : Chrome/Chromium déjà installé
    // TRACKMAP_CHROMIUM_ARGS : options supplémentaires (tests : --host-resolver-rules=…)
    args: ['--disable-blink-features=AutomationControlled', ...(process.env.TRACKMAP_CHROMIUM_ARGS ? process.env.TRACKMAP_CHROMIUM_ARGS.split(/\s+(?=--)/) : [])],
  });

  for (const s of scenarios) {
    console.log(`  • ${s}…`);
    let log = await runScenario(browser, s);
    results[s] = { ...log, ...summarizeHar(path.join(outDir, log.har)) };
    // Scénario vide (timeout, coupure réseau, limitation de débit) → 1 nouvelle tentative après une pause
    if (results[s].totalRequests < 3 && !log.cmp) {
      console.log(`    ↻ ${results[s].totalRequests} requête(s) seulement${log.errors.length ? ` (${log.errors[0].split('\n')[0].slice(0, 120)})` : ''} — nouvelle tentative dans 10 s…`);
      await sleep(10000);
      log = await runScenario(browser, s);
      results[s] = { ...log, ...summarizeHar(path.join(outDir, log.har)) };
    }
    if (log.errors.length && results[s].totalRequests < 3) console.log(`    ⚠️  ${log.errors[0].split('\n')[0].slice(0, 160)}`);
    console.log(`    ${results[s].totalRequests} requêtes, ${results[s].googleHits.length} hits Google, CMP: ${log.cmp || 'non détectée'}${log.consent ? `, action: ${log.consent.method || 'échec'}` : ''}`);
  }
  if (UX) {
    console.log('  • captures UX / CRO (desktop et mobile, après acceptation)…');
    try { uxPack = await require('../core/uxpack').captureUxPack({ browser, outDir, pages: (results.accept || results.preconsent || {}).pages || [startUrl], storageState: acceptState, wait: Math.min(WAIT, 4000) }); } catch (e) { uxPack = { error: e.message }; }
  }
  await browser.close();
  }

  // ---------- Contrôle des scénarios : un scénario raté ne doit jamais passer pour réussi ----------
  const scenarioChecks = checkScenarios(results);
  const bad = Object.entries(scenarioChecks).filter(([, c]) => c.status !== 'ok');
  if (bad.length) {
    console.log('\n— Contrôle des scénarios —');
    bad.forEach(([k, c]) => c.reasons.forEach((r) => console.log(`  [${k}] ${c.status === 'ko' ? '⛔' : '⚠️ '} ${r}`)));
  }

  // Trackers tiers présents après refus (candidats anomalie — à qualifier dans TrackMap)
  const preHosts = new Set(results.preconsent ? results.preconsent.thirdPartyHosts : []);
  const summary = {
    url: startUrl,
    // v0.37.18 : une ré-analyse garde la date du scan (lue dans le nom du dossier) ; analyzedAt et trackmapVersion disent quand et avec quelle version l'analyse a été faite
    capturedAt: (() => { if (!FROM) return new Date().toISOString(); const m = path.basename(outDir).match(/_(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})$/); return m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}.000Z` : (previous && previous.capturedAt) || new Date().toISOString(); })(),
    analyzedAt: new Date().toISOString(),
    trackmapVersion: (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version; } catch (_) { return null; } })(),
    scanMode: { headed: HEADED, chrome: flag('chrome') },
    consentMode: consentModeVerdict(results.preconsent, results.accept),
    thirdPartyAfterRefuse: results.refuse ? results.refuse.thirdPartyHosts : null,
    newHostsAfterAccept: results.accept ? results.accept.thirdPartyHosts.filter((h) => !preHosts.has(h)) : null,
    scenarios: results,
    scenarioChecks,
    cmp: siteCmp(results),
    ...(uxPack || (previous && previous.ux) ? { ux: uxPack || previous.ux } : {}),
    ...(CONTEXT || (previous && previous.context) ? { context: CONTEXT || previous.context } : {}),
    scanComplete: !bad.length,
    ...(previous && previous.importWarnings && previous.importWarnings.length ? { source: previous.source, importWarnings: previous.importWarnings } : previous && previous.source ? { source: previous.source } : {}),
  };

  // Qualité de mesure : mode de collecte, perte estimée, combo cible, offres
  const readHar = (s) => (results[s] ? JSON.parse(fs.readFileSync(path.join(outDir, results[s].har), 'utf8')) : null);
  // ⛔ Garde-fou : une capture bloquée ne doit JAMAIS produire de verdict
  const solved = (r) => r.botChallenge === 'résolu manuellement';
  const invalid = Object.entries(results).filter(([, r]) => (r.totalRequests < 3 && !r.cmp) || (!solved(r) && (r.antiBot || (r.landingStatus && r.landingStatus >= 400))));
  summary.valid = invalid.length === 0;
  if (!summary.valid) {
    summary.invalidReason = invalid.map(([s, r]) => `${s} : ${r.totalRequests} requête(s)${r.landingStatus ? `, HTTP ${r.landingStatus}` : ''}${r.antiBot ? `, anti-bot ${r.antiBot.vendor}` : ''}`);
    summary.consentMode = 'non évalué (capture inexploitable)';
    fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
    console.log('\n⛔ CAPTURE INEXPLOITABLE — aucun verdict produit');
    summary.invalidReason.forEach((r) => console.log(`   • ${r}`));
    console.log('   → Le site bloque le navigateur automatisé. Essaie --headed --chrome, sinon audit manuel avec l\'extension TrackMap.');
    process.exit(2);
  }
  summary.measurement = await analyzeMeasurement({
    startUrl,
    rootDomain: siteHost,
    harAccept: readHar('accept'),
    harPre: readHar('preconsent'),
    harRefuse: readHar('refuse'),
    cookiesAccept: results.accept ? results.accept.cookies : [],
    consentMode: summary.consentMode,
    refuseApplied: results.refuse ? !!(results.refuse.consent && results.refuse.consent.ok) : undefined,
    refuseAt: results.refuse ? results.refuse.consentAt : undefined,
    cookiesPre: results.preconsent ? results.preconsent.cookies : undefined,
    cookiesRefuse: results.refuse ? results.refuse.cookies : undefined,
    // CMP reconnue, ou bandeau maison prouvé par un cookie de consentement posé après le clic (siteCmp)
    cmp: (siteCmp(results) || {}).name || null,
    // Acceptation réellement cliquée ? Sinon les contrôles « après acceptation » ne valent rien
    acceptApplied: results.accept ? !!(results.accept.consent && results.accept.consent.ok) : undefined,
    // HAR « avant » exploitable ? (import : export lancé trop tard = quasi vide)
    preReliable: results.preconsent ? (results.preconsent.totalRequests || 0) >= 10 : undefined,
    // Initiateurs réseau enregistrés pendant la capture (origine des tags)
    initiators: Object.values(results).map((r) => { try { return r.initiators ? JSON.parse(fs.readFileSync(path.join(outDir, r.initiators), 'utf8')) : null; } catch (_) { return null; } }),
  }).catch((e) => ({ error: e.message }));
  // Poids des outils tiers et chargement des pages, par situation de consentement (core/perf.js, v0.35)
  try { summary.perf = require('../core/perf').analyzePerf({ hars: { preconsent: readHar('preconsent'), refuse: readHar('refuse'), accept: readHar('accept') }, siteHost }); } catch (e) { summary.perf = { error: e.message }; }
  // Scan UX : Core Web Vitals des visiteurs réels et Lighthouse, par l'API PageSpeed Insights (core/psi.js), depuis ce poste
  if (UX) { console.log('  • Core Web Vitals (PageSpeed Insights)…'); try { summary.psi = await require('../core/psi').runPsi(((summary.ux && summary.ux.pages) || []).map((x) => x.url).concat(startUrl)); } catch (e) { summary.psi = { error: e.message }; } }
  else if (previous && previous.psi) summary.psi = previous.psi;
  // Outils d'optimisation de la conversion : expérimentation, stack CRO, intégrations configurées (core/cro.js)
  try { summary.cro = require('../core/cro').analyzeCro(summary); } catch (e) { summary.cro = { error: e.message }; }
  // Taux d'arrivée (v0.37.14) : paramètres de campagne et mesure de la page d'arrivée après acceptation (recalculé aussi par le rapport)
  try { summary.arrival = require('../core/arrival').analyzeArrival(summary); } catch (e) { summary.arrival = { error: e.message }; }
  // Recalage client déjà saisi (ré-analyse) : réappliqué pour que summary.json reste la source de vérité
  try { const cf = path.join(outDir, 'calibration.json'); if (fs.existsSync(cf)) require('../core/loss').applyToSummary(summary, JSON.parse(fs.readFileSync(cf, 'utf8')), require('../core/benchmarks')); } catch (_) {}
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));

  // v0.38.1 : tests guidés déjà faits sur ce site (30 jours au plus) repris dans ce nouvel audit
  try { const kept = require('../core/carry').carryTests(path.resolve(outDir)); if (kept.length) console.log(`Tests guidés repris du précédent audit : ${kept.length}`); } catch (_) { /* sans effet sur le scan */ }

  const m = summary.measurement;
  if (!m.error) {
    console.log('\n— Mode de collecte —');
    m.collection.forEach((c) => console.log(`  ${(c.tool + (c.ids.length ? ' ' + c.ids.join(',') : '')).padEnd(32)} ${c.scenario.padEnd(3)} ${c.label || ''} (${c.evidence})`));
    console.log('\n— Perte estimée (moyennes marché FR, à recaler sur GA4) —');
    console.log(`  Visites      : ${m.loss.visits ? m.loss.visits.label : m.loss.caveat}`);
    (m.loss.visits ? m.loss.visits.detail : []).forEach((d) => console.log(`                 · ${d}`));
    if (m.loss.cookieless) console.log(`  Sans cookie  : ${m.loss.cookieless.label}`);
    console.log(`  ID visiteur  : ${m.loss.visitorId.label}`);
    if (m.loss.attribution) console.log(`  Attribution  : ${m.loss.attribution.label}`);
    console.log(`\n— Combo cible : ${m.combo.score} — (${m.combo.scoring})`);
    const icon = { ok: '✅', partiel: '🟠', ko: '❌', 'n/a': '➖', 'à vérifier': '❔' };
    m.combo.checks.forEach((c) => console.log(`  ${icon[c.status] || '•'} ${c.label.padEnd(50)} ${c.evidence}`));
    const pre = (m.trackers && m.trackers.preConsent) || [];
    if (pre.length || (m.trackers.cookiesPreConsent || []).length) {
      console.log('\n— Preuves : trackers avant consentement (preconsent.har) —');
      (m.trackers.cookiesPreConsent || []).forEach((c) => console.log(`  • Cookie ${c.tool} présent avant tout choix : ${c.names.join(', ')}`));
      pre.forEach((t) => console.log(`  • ${t.tool} — ${t.proof.time} (+${t.proof.afterPageStartMs} ms) — ${t.proof.request} → HTTP ${t.proof.status}${t.cookies.length ? ` — Set-Cookie : ${t.cookies.join(', ')}` : ''}`));
    }
    console.log('\n— Accompagnement proposé —');
    m.offers.forEach((o) => console.log(`  • ${o.title} — ${o.promise}${o.because.length ? ` (écarts : ${o.because.join(', ')})` : ''}`));
  } else console.warn(`⚠️ Analyse mesure : ${m.error}`);

  console.log(`\n✔ Terminé — ${summary.consentMode}`);
  console.log(`  HAR + summary.json dans ${outDir}`);
})();
