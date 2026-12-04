// psi.js — Core Web Vitals des visiteurs réels (CrUX) et Lighthouse labo, par l'API PageSpeed Insights (v0.36, scan UX)
// Appelée depuis le poste qui fait le scan. Clé facultative : TRACKMAP_PSI_KEY ou config/secrets.json { "psiApiKey" }.
// Sans clé, l'API accepte un petit volume ; au-delà elle répond 429 : la page est alors notée « non disponible », jamais estimée.
// Données terrain : 75e percentile sur 28 jours glissants, à l'adresse si le trafic suffit, sinon à l'origine (le dire).

const fs = require('fs');
const path = require('path');

const ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const CAT = { FAST: 'bon', AVERAGE: 'à améliorer', SLOW: 'mauvais' };

function apiKey() {
  if (process.env.TRACKMAP_PSI_KEY) return process.env.TRACKMAP_PSI_KEY;
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'secrets.json'), 'utf8')).psiApiKey || null; } catch (_) { return null; }
}

// Lecture d'une réponse PageSpeed : terrain (adresse, sinon origine) + labo
function parsePsi(j, url, strategy) {
  const field = (le) => {
    if (!le || !le.metrics) return null;
    const m = le.metrics; const v = (k) => (m[k] ? { p75: m[k].percentile, category: CAT[m[k].category] || m[k].category } : null);
    const cls = v('CUMULATIVE_LAYOUT_SHIFT_SCORE'); if (cls) cls.p75 = cls.p75 / 100; // l'API renvoie le CLS x 100
    return { lcpMs: v('LARGEST_CONTENTFUL_PAINT_MS'), inpMs: v('INTERACTION_TO_NEXT_PAINT'), cls, overall: CAT[le.overall_category] || le.overall_category || null, originFallback: !!le.origin_fallback };
  };
  const lh = j.lighthouseResult || {}; const a = lh.audits || {};
  const num = (id) => (a[id] && a[id].numericValue != null ? Math.round(a[id].numericValue * (id === 'cumulative-layout-shift' ? 1000 : 1)) / (id === 'cumulative-layout-shift' ? 1000 : 1) : null);
  const tp = a['third-party-summary'] && a['third-party-summary'].details ? (a['third-party-summary'].details.items || []).slice(0, 8).map((x) => ({ entity: typeof x.entity === 'object' ? x.entity.text : x.entity, transferSize: x.transferSize, blockingTimeMs: Math.round(x.blockingTime || 0) })) : [];
  return {
    url, strategy,
    page: field(j.loadingExperience),
    origin: field(j.originLoadingExperience),
    lab: { performance: lh.categories && lh.categories.performance ? Math.round(lh.categories.performance.score * 100) : null, lcpMs: num('largest-contentful-paint'), tbtMs: num('total-blocking-time'), cls: num('cumulative-layout-shift'), thirdParty: tp },
    lighthouseVersion: lh.lighthouseVersion || null,
    fetchedAt: lh.fetchTime || j.analysisUTCTimestamp || null,
  };
}

async function callPsi(url, strategy, key, timeoutMs = 90000) {
  const q = new URLSearchParams({ url, strategy, category: 'performance' }); if (key) q.set('key', key);
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${ENDPOINT}?${q}`, { signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { url, strategy, error: `${r.status}${j.error && j.error.message ? ` : ${String(j.error.message).slice(0, 120)}` : ''}` };
    return parsePsi(j, url, strategy);
  } catch (e) { return { url, strategy, error: e.name === 'AbortError' ? 'délai dépassé' : e.message }; } finally { clearTimeout(t); }
}

// Pages : la page d'arrivée en mobile et desktop, puis jusqu'à 3 autres pages en mobile (l'appel prend 15 à 40 s)
async function runPsi(urls, { max = 4 } = {}) {
  if (typeof fetch !== 'function') return { error: 'Node 18 ou plus récent requis pour PageSpeed' };
  const key = apiKey(); const raw = urls.filter(Boolean); const list = [...new Set(raw)];
  const landing = raw[raw.length - 1] || list[0]; // l'adresse de départ est passée en dernier par capture.js (avant dédoublonnage)
  const order = [landing, ...list.filter((u) => u !== landing)].slice(0, max);
  const results = [];
  for (const [i, u] of order.entries()) {
    results.push(await callPsi(u, 'mobile', key));
    if (i === 0) results.push(await callPsi(u, 'desktop', key));
    if (results.filter((x) => /^429/.test(x.error || '')).length) break; // quota atteint : inutile d'insister
  }
  const quota = results.some((x) => /^429/.test(x.error || ''));
  return { ...(quota ? { quota: key ? 'Quota de la clé PageSpeed atteint pour aujourd\'hui.' : 'Quota gratuit sans clé épuisé : ajouter une clé PageSpeed (gratuite) dans config/secrets.json, champ psiApiKey.' } : {}), source: 'PageSpeed Insights (Chrome UX Report : visiteurs réels, 75e percentile sur 28 jours ; Lighthouse : test labo)', withKey: !!key, results };
}

module.exports = { runPsi, parsePsi };
