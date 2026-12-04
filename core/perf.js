// perf.js — Poids des outils tiers et chargement des pages, à partir des HAR du scan (module CRO, lot 3, v0.35)
// Mesures par situation de consentement (sans choix, après refus, après acceptation) :
//   requêtes et poids transféré, part des domaines tiers, scripts tiers par catégorie, temps de réponse du document (TTFB),
//   scripts tiers terminés avant la fin du chargement du document (bloquants possibles, à confirmer).
// Limites, à rappeler dans le rapport : un scan = une visite, un réseau, un navigateur ; pas de Core Web Vitals terrain.
// Le poids est le poids transféré quand le HAR le donne (_transferSize), sinon la taille du contenu : ordre de grandeur.

const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (_) { return ''; } };
const site = (h) => { const p = String(h || '').split('.'); return p.slice(/\.(co|com|gouv|org)\.[a-z]{2}$/.test(h) ? -3 : -2).join('.'); };
const SCEN = ['preconsent', 'refuse', 'accept'];
// Poids réellement transféré : _transferSize quand le HAR le donne (0 = servi par le cache du navigateur), sinon bodySize.
// Jamais content.size quand un des deux existe : c'est la taille décompressée, qui gonfle le poids (x3 à x10 sur les scripts) et compte le cache.
const sizeOf = (e) => { const r = e.response || {}; if (typeof r._transferSize === 'number' && r._transferSize >= 0) return r._transferSize; if (typeof r.bodySize === 'number') return Math.max(r.bodySize, 0); return (r.content || {}).size > 0 ? r.content.size : 0; };
const isScript = (e) => /javascript|ecmascript/i.test(((e.response || {}).content || {}).mimeType || '') || e._resourceType === 'script' || /\.m?js(\?|$)/.test(((e.request || {}).url || '').split('#')[0]);
const isDoc = (e) => e._resourceType === 'document' || (/text\/html/i.test(((e.response || {}).content || {}).mimeType || '') && (e.request || {}).method === 'GET');
const median = (a) => { const s = a.filter((x) => x >= 0).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

// Domaine non reconnu : ressources propres du site (ex. aexp-static.com chez Amex) ou outil absent de la base. Jamais compté comme outil tiers.
const UNKNOWN = 'Domaines non identifiés';
// Catégorie d'un domaine tiers : outils CRO (core/cro.js) puis base des éditeurs (core/vendors.js)
function classifier() {
  let resolve = null; try { resolve = require('./vendors').resolveVendor; } catch (_) { /* base absente */ }
  let cro = []; try { const C = require('./cro'); cro = [...C.EXPERIMENTATION.map((t) => [t.tool, t.hosts, 'Tests et expérimentation']), ...C.STACK.flatMap((g) => g.tools.map(([tool, hs]) => [tool, hs, 'Analyse, écoute client et performance']))]; } catch (_) { /* module CRO absent */ }
  const CAT = { Analytics: 'Mesure d\'audience', Ads: 'Publicité', CRO: 'Analyse, écoute client et performance', 'CRM/Email': 'CRM et e-mail', TMS: 'Gestion des balises', CMP: 'Gestion du consentement', Personalisation: 'Personnalisation', Media: 'Contenus intégrés' };
  return (url) => {
    const h = host(url);
    const c = cro.find(([, hs]) => hs.some((d) => h === d || h.endsWith(`.${d}`)));
    if (c) return { tool: c[0], category: c[2] };
    if (resolve) { try { const v = resolve(url); if (v && v.category && v.category !== 'Inconnu') return { tool: v.tool, category: CAT[v.category] || v.category }; } catch (_) { /* suivant */ } }
    return { tool: h, category: UNKNOWN };
  };
}

function scenarioPerf(har, siteHost) {
  const log = (har && har.log) || {};
  const entries = (log.entries || []).filter((e) => /^https?:/.test((e.request || {}).url || ''));
  const mine = site(siteHost);
  const third = (e) => site(host(e.request.url)) !== mine;
  const cls = classifier();
  const pages = new Map((log.pages || []).map((p) => [p.id, { start: Date.parse(p.startedDateTime), dcl: (p.pageTimings || {}).onContentLoad, load: (p.pageTimings || {}).onLoad }]));
  // Coût par outil reconnu, toutes requêtes confondues (scripts, pixels, appels) : format attendu par le skill audit-page-web
  const perTool = {}; const beforeLoad = new Map();
  const byCat = {};
  let bytes = 0; let bytes3p = 0; let req3p = 0; let scripts3p = 0; let scriptBytes3p = 0; let toolScripts = 0; let toolBytes = 0;
  const beforeDisplay = new Map();
  const ttfb = [];
  entries.forEach((e) => {
    const sz = sizeOf(e); bytes += sz;
    if (isDoc(e) && !third(e) && e.response && e.response.status === 200) ttfb.push(Number((e.timings || {}).wait));
    if (!third(e)) return;
    req3p++; bytes3p += sz;
    const who = cls(e.request.url);
    if (who.category !== UNKNOWN) { const t = (perTool[who.tool] = perTool[who.tool] || { tool: who.tool, category: who.category, requests: 0, bytes: 0, scripts: 0 }); t.requests++; t.bytes += sz; if (isScript(e)) t.scripts++; }
    if (!isScript(e)) return;
    scripts3p++; scriptBytes3p += sz;
    const { tool, category } = cls(e.request.url);
    if (category !== UNKNOWN) { toolScripts++; toolBytes += sz; }
    const c = (byCat[category] = byCat[category] || { scripts: 0, bytes: 0, tools: {} });
    c.scripts++; c.bytes += sz; c.tools[tool] = (c.tools[tool] || 0) + sz;
    // Script tiers terminé avant la fin du chargement du document de sa page : bloquant possible
    const pg = pages.get(e.pageref);
    if (category !== UNKNOWN && pg && pg.load > 0 && Date.parse(e.startedDateTime) + Number(e.time || 0) <= pg.start + pg.load) beforeLoad.set(tool, { tool, category, bytes: (beforeLoad.get(tool) || { bytes: 0 }).bytes + sz });
    if (category !== UNKNOWN && pg && pg.dcl > 0 && Date.parse(e.startedDateTime) + Number(e.time || 0) <= pg.start + pg.dcl) beforeDisplay.set(tool, { tool, category, bytes: (beforeDisplay.get(tool) || { bytes: 0 }).bytes + sz });
  });
  const cats = Object.entries(byCat).map(([category, c]) => ({ category, scripts: c.scripts, bytes: c.bytes, tools: Object.entries(c.tools).sort((a, b) => b[1] - a[1]).map(([t]) => t) })).sort((a, b) => b.bytes - a.bytes);
  return {
    requests: entries.length, requests3p: req3p, bytes, bytes3p, scripts3p, scriptBytes3p,
    // Outils tiers reconnus seulement (hors domaines non identifiés)
    toolScripts, toolBytes,
    share3p: entries.length ? Math.round((req3p / entries.length) * 100) / 100 : 0,
    ttfbMs: median(ttfb) != null ? Math.round(median(ttfb)) : null,
    pages: pages.size || null,
    categories: cats,
    beforeDisplay: pages.size ? [...beforeDisplay.values()].sort((a, b) => b.bytes - a.bytes) : null,
    // Scripts terminés avant l'événement load de la page d'arrivée (seuil du skill audit-page-web)
    beforeLoad: pages.size ? [...beforeLoad.values()].sort((a, b) => b.bytes - a.bytes) : null,
    tools: Object.values(perTool).sort((a, b) => b.bytes - a.bytes),
  };
}

// hars = { preconsent, refuse, accept } (objets HAR) ; siteHost = domaine du site
function analyzePerf({ hars = {}, siteHost }) {
  const scenarios = {};
  SCEN.forEach((k) => { if (hars[k]) scenarios[k] = scenarioPerf(hars[k], siteHost); });
  const base = scenarios.refuse || scenarios.preconsent; const acc = scenarios.accept;
  const acceptDelta = base && acc ? { requests3p: acc.requests3p - base.requests3p, toolScripts: acc.toolScripts - base.toolScripts, toolBytes: acc.toolBytes - base.toolBytes, from: scenarios.refuse ? 'refuse' : 'preconsent' } : null;
  const exp = acc ? (acc.beforeDisplay || []).filter((x) => x.category === 'Tests et expérimentation') : [];
  return {
    // Méthode de calcul du poids (v0.36.1 : poids transféré, cache à 0). Un résultat sans ce champ vient d'une version qui gonflait les poids : ignoré par le rapport.
    method: 'transfer-v2',
    scenarios,
    acceptDelta,
    experimentationBeforeDisplay: exp.map((x) => x.tool),
    limits: 'Une visite par situation, un seul navigateur et un seul réseau : ordres de grandeur, pas des Core Web Vitals terrain.',
  };
}

module.exports = { analyzePerf, scenarioPerf, UNKNOWN };
