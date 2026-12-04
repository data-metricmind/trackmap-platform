// reversePdm.js — Pipeline : découverte → extraction → typage → vertical → events proposés
// Aucune dépendance UI : appelable depuis la CLI, l'app desktop (Electron) ou un worker serveur.

const { applyConsent, waitForManualConsent } = require('./cmp');
const { passBotChallenge } = require('./antibot');
const { extractSignals } = require('./extract');
const { classifyPage, detectVertical } = require('./classify');
const { proposeEvents } = require('./library');
const { parseGtmContainer, readClientTms, mergeExisting } = require('./tms');
const { translate, aliasesFor } = require('./tools');
const { matchExisting, SYNONYMS, norm: normName } = require('./equivalence');
const { EVENTS } = require('./library');
const { enrichSiteSpecific } = require('./categorize');

const SCHEMA_VERSION = '0.1.0'; // contrat de sortie — consommé par l'app, un futur MCP ou un agent
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

const BUCKETS = [
  ['product', /\/(p|produit|product|products|item|fiche)\/|-p-\d+|\/dp\//i],
  ['category', /\/(c|categor(y|ie)|collections?|rayon|shop|boutique|catalog)\b/i],
  ['cart', /\/(cart|panier|basket|bag)\b/i],
  ['booking', /\/(billetterie|tickets?|reservation|booking|tarifs?|prices|pricing)\b/i],
  ['lead', /\/(contact|devis|quote|simulat|rendez-vous|demo)\b/i],
  ['subscription', /\/(souscri|adhesion|offres?|plans?|abonnement|subscribe|treatments?)\b/i],
  ['article', /\/(blog|actualites?|news|magazine|conseils?|articles?)\/[^/]+/i],
  ['account', /\/(login|connexion|compte|account|register|inscription)\b/i],
];
const SKIP = /\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xlsx?|mp4)$|^mailto:|^tel:|^javascript:|#$|\/(cgv|cgu|mentions|legal|privacy|cookies?|politique|sitemap)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Entrées de tunnel : CTA de conversion qui mènent souvent vers un autre sous-domaine (start., app., shop.…)
const FUNNEL_CTA = /commencer|d[ée]marrer|get started|start|consult|devis|quote|simul|souscri|adh[ée]rer|r[ée]server|book|acheter|buy|essai|trial|tarif|obtenir/i;
async function collectFunnelLinks(page, rootDomain, startHost) {
  const links = await page.$$eval('a[href]', (as) => as.map((a) => ({ href: a.href, text: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 60) }))).catch(() => []);
  return [...new Set(links.filter((l) => {
    try {
      const u = new URL(l.href);
      const sameSite = u.hostname === rootDomain || u.hostname.endsWith('.' + rootDomain);
      return sameSite && u.hostname !== startHost && FUNNEL_CTA.test(l.text);
    } catch (_) { return false; }
  }).map((l) => (/#\//.test(l.href) ? l.href : l.href.split('#')[0])))];
}

async function collectLinks(page, rootDomain) {
  const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.href));
  return [...new Set(hrefs)].filter((h) => {
    try {
      const u = new URL(h);
      const sameSite = u.hostname === rootDomain || u.hostname.endsWith('.' + rootDomain);
      return /^https?:$/.test(u.protocol) && sameSite && !SKIP.test(u.pathname + u.search);
    } catch (_) { return false; }
  }).map((h) => (/#\//.test(h) ? h : h.split('#')[0])); // routes SPA en hash (#/…) conservées
}

function bucketOf(url) {
  const p = new URL(url).pathname + new URL(url).search;
  const hit = BUCKETS.find(([, rx]) => rx.test(p));
  return hit ? hit[0] : null;
}

/**
 * @param {import('playwright').BrowserContext} context
 * @param {object} opts { startUrl, rootDomain, maxPages=15, perBucket=2, wait=3000, log=console.log }
 */
async function runReversePdm(context, opts) {
  const { startUrl, rootDomain, maxPages = 15, perBucket = 2, wait = 3000, headed = false, extraPages = [], log = console.log } = opts;
  let blocked = 0; // pages perdues sur un anti-bot
  const page = await context.newPage();
  const visited = new Set();
  const queues = Object.fromEntries([['funnel'], ...BUCKETS].map(([b]) => [b, []]));
  const startHost = new URL(startUrl).hostname;
  const pages = [];
  let consent = null;
  const gtm = {};      // containerId → résumé
  let clientTms = {};  // Launch / Commander Act / ACDL

  const gtmUrls = {};   // containerId → URL du loader (pour relecture hors page)
  const tools = new Set(); // outils de mesure vus sur le réseau
  const TOOL_HITS = [
    ['ga4', (u) => /[?&]v=2(&|$)/.test(u) && /[?&]tid=G-/.test(u)],
    ['adobe_websdk', (u) => /\/ee\/.*\/v1\/(interact|collect)|edge\.adobedc\.net/.test(u)],
    ['adobe_appmeasurement', (u) => /\/b\/ss\//.test(u)],
    ['piano', (u) => /\.xiti\.com\/|pa-cd\.com|\/event\?s=\d+&idclient=/.test(u)],
  ];
  // Events réellement envoyés à GA4 (hits réseau), par page : « présent dans le dataLayer » ≠ « envoyé »
  const ga4Sent = {};
  page.on('request', (req) => {
    const u = req.url();
    for (const [t, f] of TOOL_HITS) if (f(u)) tools.add(t);
    if (!TOOL_HITS[0][1](u)) return;
    try {
      const url = new URL(u);
      const body = req.postData() || '';
      const names = [url.searchParams.get('en'), ...body.split('\n').map((l) => new URLSearchParams(l).get('en'))].filter(Boolean);
      let path = '/'; try { path = new URL(page.url()).pathname; } catch (_) {}
      names.forEach((n) => { (ga4Sent[n] = ga4Sent[n] || new Set()).add(path); });
    } catch (_) {}
  });

  // Containers GTM : on lit le gtm.js public (y compris servi en 1st-party / sGTM)
  // Loaders 1st-party (sGTM Addingwell / Stape / Google tag gateway) : chemin et id souvent maquillés
  // → on reconnaît le container à son contenu, pas à son URL.
  page.on('response', async (res) => {
    try {
      if (res.request().resourceType() !== 'script') return;
      const u = new URL(res.url());
      const qid = u.searchParams.get('id');
      const classic = /\/gtm\.js$/.test(u.pathname) && qid && /^GTM-/.test(qid);
      if (classic) gtmUrls[qid] = gtmUrls[qid] || u.href;
      if (!classic && !(u.hostname === rootDomain || u.hostname.endsWith('.' + rootDomain))) return; // tiers non-GTM : ignoré
      const js = await res.text();
      if (!/"resource"\s*:\s*\{\s*"version"/.test(js)) return;
      const ids = (js.match(/GTM-[A-Z0-9]{4,10}/g) || []);
      // Id absent du corps (loader maquillé) → id provisoire, rapproché de window.google_tag_manager en fin de crawl
      const id = classic ? qid : Object.entries(ids.reduce((a, x) => ((a[x] = (a[x] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).map(([k]) => k)[0] || `GTM (${u.hostname}${u.pathname})`;
      if (!id || gtm[id]) return;
      gtmUrls[id] = gtmUrls[id] || u.href;
      gtm[id] = { host: u.hostname, ...parseGtmContainer(js), ...(classic ? {} : { loader: '1st-party maquillé' }) };
    } catch (_) { /* corps indisponible (ex. service worker sGTM) → relu à la fin */ }
  });

  const enqueue = (links) => {
    for (const l of links) {
      const b = bucketOf(l);
      if (b && !visited.has(l) && !queues[b].includes(l) && queues[b].length < 20) queues[b].push(l);
    }
  };

  const visit = async (url) => {
    visited.add(url);
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      if (!(await passBotChallenge(page, { headed, log }))) { blocked++; throw new Error('bloqué par l\'anti-bot'); }
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await sleep(wait);
      if (!consent) {
        consent = await applyConsent(page, 'accept'); // consentement accepté → dataLayer complet visible
        if (!consent.ok && headed) {
          log('  👉 Bouton non trouvé automatiquement : clique toi-même sur ACCEPTER dans la fenêtre (2 min max)…');
          const done = await waitForManualConsent(page);
          consent = { ...consent, method: done ? 'manuel' : null, ok: done };
          log(done ? '  ✓ Choix enregistré, l\'analyse reprend' : '  ⚠️  Aucun clic : analyse sans consentement (dataLayer possiblement incomplet)');
        }
        if (consent.ok) await sleep(1500);
      }
      const signals = await page.evaluate(`(${extractSignals.toString()})()`);
      const pageInfo = classifyPage(signals);
      // Containers GTM chargés sur la page, même si la réponse réseau n'était pas lisible
      const ids = await page.evaluate(() => [
        ...Object.keys(window.google_tag_manager || {}).filter((k) => /^GTM-/.test(k)).map((id) => [id, null]),
        ...[...document.scripts].map((sc) => sc.src).filter((src) => /gtm\.js\?.*id=GTM-/.test(src)).map((src) => [new URL(src).searchParams.get('id'), src]),
      ]).catch(() => []);
      ids.forEach(([id, src]) => { if (src || !gtmUrls[id]) gtmUrls[id] = src || gtmUrls[id] || null; });
      for (const [id] of ids) if (!(id in gtmUrls)) gtmUrls[id] = null;
      const tmsNow = await page.evaluate(`(${readClientTms.toString()})()`).catch(() => ({}));
      clientTms = { ...clientTms, ...Object.fromEntries(Object.entries(tmsNow).filter(([, v]) => v)) };
      pages.push({ signals, page: pageInfo });
      log(`  ✓ ${signals.path.padEnd(45).slice(0, 45)} → ${pageInfo.type} (${pageInfo.reasons.join(', ') || '—'})`);
      enqueue(await collectLinks(page, rootDomain));
      for (const l of await collectFunnelLinks(page, rootDomain, startHost)) if (!visited.has(l) && !queues.funnel.includes(l) && queues.funnel.length < 5) queues.funnel.push(l);
    } catch (e) {
      log(`  ✗ ${url} — ${e.message.split('\n')[0]}`);
    }
  };

  // 1) Home
  await visit(startUrl);

  // 1b) Pages imposées par l'utilisateur (tunnel, fiche précise…) : toujours visitées
  for (const u of extraPages) if (!visited.has(u)) await visit(u);

  // 2) Tour de table : 1 page par bucket, puis on repasse jusqu'à perBucket / maxPages
  for (let round = 0; round < perBucket && pages.length < maxPages + extraPages.length; round++) {
    for (const [b] of [['funnel'], ...BUCKETS]) {
      if (pages.length >= maxPages + extraPages.length) break;
      const next = queues[b].find((u) => !visited.has(u));
      if (next) await visit(next);
    }
  }

  // 3) Complément si pages restantes : liens non bucketés de la home (navigation principale)
  if (pages.length < Math.min(maxPages, 5)) {
    const extra = (await collectLinks(page, rootDomain).catch(() => [])).filter((u) => !visited.has(u)).slice(0, maxPages - pages.length);
    for (const u of extra) await visit(u);
  }

  await page.close();

  // Relecture des containers non lus : requête hors page (contourne service worker / cache), puis loader Google
  for (const [id, url] of Object.entries(gtmUrls)) {
    if (gtm[id]) continue;
    for (const u of [url, `https://www.googletagmanager.com/gtm.js?id=${id}`].filter(Boolean)) {
      try {
        const r = await context.request.get(u, { timeout: 20000 });
        const js = r.ok() ? await r.text() : '';
        if (/"resource"|"tags"/.test(js)) { gtm[id] = { host: new URL(u).hostname, ...parseGtmContainer(js), via: u === url ? 'relecture' : 'googletagmanager.com' }; break; }
      } catch (_) { /* suivant */ }
    }
  }
  // Container lu sous un id provisoire + un seul id réel non lu → c'est le même
  const pseudo = Object.keys(gtm).filter((k) => !/^GTM-/.test(k));
  const unread = Object.keys(gtmUrls).filter((k) => /^GTM-/.test(k) && !gtm[k]);
  if (pseudo.length === 1 && unread.length === 1) { gtm[unread[0]] = gtm[pseudo[0]]; delete gtm[pseudo[0]]; delete gtmUrls[pseudo[0]]; }
  for (const id of Object.keys(gtmUrls)) {
    if (gtm[id]) log(`  GTM ${id} lu : ${Object.values(gtm[id].tagTypes).reduce((a, b) => a + b, 0) + gtm[id].customTemplates} tags`);
    else { log(`  ⚠️  GTM ${id} détecté mais container illisible (diff GTM incomplet)`); gtm[id] = { host: null, unreadable: true, tagTypes: {}, ga4Events: [], triggerEventCandidates: [], customTemplates: 0 }; }
  }
  // Outils déduits des TMS quand aucun hit n'a été vu (consentement, chargement différé)
  Object.values(gtm).forEach((g) => { if (Object.keys(g.tagTypes).some((t) => /GA4|Google Tag/.test(t))) tools.add('ga4'); });

  const vertical = detectVertical(pages, opts.vertical);

  // Couverture : types de page attendus pour ce secteur → vus / trouvés mais non visités / introuvables
  const BUCKET_OF_TYPE = { product: 'product', category: 'category', cart: 'cart', booking: 'booking', lead_form: 'lead', subscription: 'subscription', article: 'article', account: 'account' };
  const EXPECTED = {
    ecommerce: ['product', 'category', 'cart', 'checkout'], booking: ['booking', 'cart', 'checkout'],
    lead_gen: ['lead_form'], subscription: ['subscription', 'lead_form', 'checkout'], insurance: ['lead_form', 'account'], content: ['article'],
  };
  const want = [...new Set(['home', ...[vertical.primary, ...vertical.secondary].flatMap((v) => EXPECTED[v] || []), 'account'])];
  const coverage = want.map((type) => {
    const b = BUCKET_OF_TYPE[type];
    const seen = pages.filter((p) => p.page.type === type || (b && bucketOf(p.signals.url) === b)).map((p) => p.signals.path);
    const notVisited = b ? queues[b].filter((u) => !visited.has(u)) : [];
    const status = seen.length ? 'seen' : notVisited.length ? 'found' : 'missing';
    return {
      type, status, seen: [...new Set(seen)].slice(0, 5), notVisited: notVisited.slice(0, 5), notVisitedCount: notVisited.length,
      hint: status === 'missing' ? (type === 'checkout' ? 'Tunnel non lié depuis le site : ajouter son URL ou faire un parcours enregistré' : 'Aucun lien trouvé : ajouter une URL de ce type') : null,
    };
  });
  const funnelSeen = pages.filter((p) => p.signals.url && new URL(p.signals.url).hostname !== startHost).map((p) => p.signals.url);
  if (queues.funnel.length || funnelSeen.length) coverage.push({
    type: 'funnel', status: funnelSeen.length ? 'seen' : 'found', seen: funnelSeen.slice(0, 3).map((u) => { const x = new URL(u); return x.hostname + x.pathname + x.hash; }),
    notVisited: queues.funnel.filter((u) => !visited.has(u)).slice(0, 5), notVisitedCount: queues.funnel.filter((u) => !visited.has(u)).length,
    hint: 'Tunnel sur un autre sous-domaine : les étapes après le 1er écran demandent un parcours enregistré',
  });
  const dataLayerEvents = [...new Set(pages.flatMap((p) => p.signals.dataLayer.events))];
  const existing = mergeExisting({ gtm, client: clientTms, dataLayerEvents });

  // page_view est souvent envoyé sans event nommé : tag de config GA4 (envoi auto) ou règle Launch au chargement
  const autoPv = [
    ...Object.entries(gtm).filter(([, g]) => Object.keys(g.tagTypes || {}).some((t) => /GA4 config|Google Tag/i.test(t))).map(([id]) => `config GA4 (${id})`),
    ...(clientTms.launch ? clientTms.launch.rules.filter((r) => (r.events || []).some((x) => /libraryLoaded|pageBottom|domReady|windowLoaded/i.test(x))).map((r) => `Launch « ${r.name} »`) : []),
  ];

  // Où chaque nom existant a été trouvé (preuve affichée dans le plan)
  const sources = {};
  const addSrc = (n, src) => { (sources[n] = sources[n] || new Set()).add(src); };
  pages.forEach((p) => p.signals.dataLayer.events.forEach((n) => addSrc(n, 'dataLayer')));
  Object.entries(gtm).forEach(([id, g]) => [...g.ga4Events, ...g.triggerEventCandidates].forEach((n) => addSrc(n, `GTM ${id}`)));
  if (clientTms.launch) clientTms.launch.rules.forEach((r) => r.events.forEach((e) => { const n = e.split(':')[1]; if (n) addSrc(n, `Launch « ${r.name} »`); }));
  if (clientTms.commanderAct) clientTms.commanderAct.events.forEach((n) => addSrc(n, 'Commander Act'));
  if (clientTms.acdl) clientTms.acdl.events.forEach((n) => addSrc(n, 'ACDL'));
  const sentOn = (n) => [...new Set(pages.filter((p) => p.signals.dataLayer.events.includes(n)).map((p) => p.signals.path))].slice(0, 5);

  const proposed = proposeEvents(pages, vertical);
  const dlKeys = [...new Set(pages.flatMap((p) => p.signals.dataLayer.keys))];
  const { matches, used } = matchExisting(proposed.map((e) => e.event), existing, { aliasesFor, dlKeys, allCanonical: EVENTS.map((x) => x.name) });

  const events = proposed.map((e) => {
    let ex = matches.get(e.event);
    if (e.event === 'page_view' && ex.match === 'none' && autoPv.length) ex = { match: 'tool_alias', name: autoPv[0], foundAs: autoPv, rule: 'envoyé automatiquement au chargement' };
    return {
      id: `evt.${e.event}`,
      ...e,
      existing: { ...ex, sources: (ex.foundAs || []).flatMap((n) => [...(sources[n] || [])]).filter((v, k, a) => a.indexOf(v) === k), sentOn: ex.name ? sentOn(ex.name) : [],
        hitSeen: [e.event, ex.name, ...(ex.foundAs || [])].filter(Boolean).some((n) => ga4Sent[n]) },
      tools: translate(e),
    };
  });
  // Events standards d'un autre secteur déjà utilisés par le site (ex. view_item_list sur un site de réservation) → dans le plan
  for (const n of existing) {
    const lib = EVENTS.find((x) => x.name === n);
    if (!lib || events.some((e) => e.event === n)) continue;
    const e = { event: n, priority: lib.priority, status: 'observed', seenOn: sentOn(n), trigger: lib.trigger, params: lib.params };
    events.push({ id: `evt.${n}`, ...e, fromSite: true, existing: { match: 'exact', name: n, foundAs: [n], sources: [...(sources[n] || [])], sentOn: sentOn(n) }, tools: translate(e) });
    used.add(n);
  }
  // Events envoyés par le site sans équivalent recommandé : métier spécifique ou legacy → à garder / qualifier
  const siteSpecific = [...existing].filter((n) => !used.has(n) && !events.some((e) => e.existing.foundAs.includes(n)))
    .map((n) => {
      // Ressemble à un event standard d'un autre secteur ? (ex. contact_form_success → generate_lead)
      const like = Object.keys(SYNONYMS).find((k) => !events.some((e) => e.event === k) && SYNONYMS[k].test(normName(n)));
      return { name: n, sources: [...(sources[n] || [])], sentOn: sentOn(n), ...(like ? { looksLike: like } : {}) };
    });
  const agg = (k) => [...new Set(pages.flatMap((p) => p.signals[k]))];

  return {
    schemaVersion: SCHEMA_VERSION,
    // Hits GA4 vus sur le réseau pendant le parcours : nom d'event → pages
    observedHits: { ga4: Object.fromEntries(Object.entries(ga4Sent).map(([k, v]) => [k, [...v].slice(0, 5)])) },
    url: startUrl,
    generatedAt: new Date().toISOString(),
    consent,
    crawl: { pages: pages.length, blocked, maxPages, extraPages, linksFound: Object.values(queues).reduce((a, q) => a + q.length, 0) },
    coverage,
    stack: { platform: agg('platform'), tms: [...new Set([...(Object.keys(gtm).length ? ['GTM'] : []), ...agg('tms')])], tools: [...tools] },
    vertical,
    pageTypes: pages.reduce((acc, p) => ((acc[p.page.type] = (acc[p.page.type] || 0) + 1), acc), {}),
    events,
    existing: {
      gtm,
      launch: clientTms.launch || null,
      commanderAct: clientTms.commanderAct || null,
      acdl: clientTms.acdl || null,
      dataLayer: { events: dataLayerEvents, keys: [...new Set(pages.flatMap((p) => p.signals.dataLayer.keys))] },
      // Events présents sur le site mais absents de la proposition → à qualifier (custom métier ou legacy)
      notInProposal: siteSpecific.map((x) => x.name),
      siteSpecific: enrichSiteSpecific(siteSpecific),
    },
    pages: pages.map((p) => ({ url: p.signals.url, title: p.signals.title, type: p.page.type, reasons: p.page.reasons, alternatives: p.page.alternatives, jsonld: p.signals.jsonldTypes, forms: p.signals.forms.length })),
    limits: [
      'Events "proposed" : attendus pour le vertical mais non observables en crawl (post-paiement, back-office, espace connecté).',
      'Aucune interaction simulée (ajout panier, soumission formulaire) : les déclencheurs sont déduits des éléments visibles.',
      'Règles TMS lues depuis le container publié côté client (best effort) : pas de brouillons ni de workspace.',
    ],
  };
}

module.exports = { runReversePdm, bucketOf, SCHEMA_VERSION };
