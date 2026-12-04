// tms.js — Lecture des règles / events DÉJÀ configurés dans les TMS du site
// GTM          : parsing du container public gtm.js (tags, events GA4, conditions de triggers)
// Adobe Launch : _satellite._container.rules (noms de règles + types d'events) — lisible côté client
// Commander Act: fonctions tC.event.* déclarées dans le container
// ⚠️ Lecture "best effort" côté client : le container publié, pas l'espace de travail (pas de brouillons,
//    pas de règles en pause côté serveur). Suffisant pour un diff, pas pour un audit exhaustif.

// Types de tags GTM connus (fonction interne → libellé)
const GTM_TAG_TYPES = {
  __gaawe: 'GA4 Event', __googtag: 'Google Tag (GA4 config)', __gaawc: 'GA4 Config (legacy)', __ua: 'Universal Analytics',
  __awct: 'Google Ads Conversion', __sp: 'Google Ads Remarketing', __gclidw: 'Conversion Linker', __flc: 'Floodlight Counter',
  __fls: 'Floodlight Sales', __html: 'Custom HTML', __img: 'Custom Image', __baut: 'Microsoft Ads UET', __hjtc: 'Hotjar',
  __bzi: 'LinkedIn Insight', __cegg: 'Crazy Egg', __pntr: 'Pinterest', __twitter_website_tag: 'X (Twitter)',
};

// Fonctions présentes dans la ressource "tags" mais qui sont des écouteurs de déclencheurs, pas des tags
const GTM_LISTENERS = {
  __cl: 'Clics (tous éléments)', __lcl: 'Clics sur liens', __evl: 'Visibilité d\'élément', __tg: 'Groupes de déclencheurs',
  __fsl: 'Envois de formulaire', __hl: 'Historique (SPA)', __sdl: 'Scroll', __ytl: 'Vidéos YouTube', __tl: 'Minuteurs', __jel: 'Erreurs JavaScript',
};

function parseGtmContainer(js) {
  const out = { tagTypes: {}, ga4Events: [], triggerEventCandidates: [], customTemplates: 0 };
  // Tags : "function":"__xxx" dans la ressource "tags"
  const tagsBlock = (js.match(/"tags"\s*:\s*\[([\s\S]*?)\]\s*,\s*"predicates"/) || [])[1] || js;
  for (const m of tagsBlock.matchAll(/"function":"(__[a-z0-9_]+)"/gi)) {
    const f = m[1];
    if (/^__cvt_/.test(f)) { out.customTemplates++; continue; }
    if (f === '__paused') { out.paused = (out.paused || 0) + 1; continue; }
    if (GTM_LISTENERS[f]) { out.listeners = out.listeners || {}; out.listeners[GTM_LISTENERS[f]] = (out.listeners[GTM_LISTENERS[f]] || 0) + 1; continue; }
    const label = GTM_TAG_TYPES[f] || f;
    out.tagTypes[label] = (out.tagTypes[label] || 0) + 1;
  }
  out.ga4Events = [...new Set([...js.matchAll(/"vtp_eventName":"([^"]{1,60})"/g)].map((m) => m[1]).filter((n) => !/^\["?macro/.test(n)))];
  // Conditions de triggers : valeurs comparées (heuristique : ressemble à un nom d'event snake/camel)
  const predBlock = (js.match(/"predicates"\s*:\s*\[([\s\S]*?)\]\s*,\s*"rules"/) || [])[1] || '';
  // Seules les conditions sur la macro {{Event}} (__e) sont des noms d'events ; les autres (hostname, URL…) sont ignorées
  const macrosBlock = (js.match(/"macros"\s*:\s*\[([\s\S]*?)\]\s*,\s*"tags"/) || [])[1] || '';
  const macroFns = [...macrosBlock.matchAll(/\{"function":"(__\w+)"/g)].map((m) => m[1]);
  const eventIdx = new Set(macroFns.map((f, i) => (f === '__e' ? i : -1)).filter((i) => i >= 0));
  out.triggerEventCandidates = [...new Set([...predBlock.matchAll(/"function":"_(?:eq|sw|cn|re)","arg0":\["macro",(\d+)\],"arg1":"([A-Za-z][\w.\-]{2,50})"/g)]
    .filter((m) => !eventIdx.size || eventIdx.has(Number(m[1]))).map((m) => m[2]))]
    .filter((v) => !/^gtm\.|^https?|\.(js|html)$/.test(v));
  return out;
}

/* eslint-disable no-undef */
function readClientTms() {
  const res = {};
  try {
    const c = window._satellite && window._satellite._container;
    if (c && Array.isArray(c.rules)) {
      res.launch = {
        property: c.property && c.property.name,
        rules: c.rules.slice(0, 300).map((r) => ({
          name: r.name,
          events: (r.events || []).map((ev) => {
            const type = (ev.modulePath || '').split('/').pop().replace('.js', '');
            const s = ev.settings || {};
            // Extension Adobe Client Data Layer (« Data Pushed ») : nom de l'event dans specificEvent
            const acdl = /adobe-client-data-layer/.test(ev.modulePath || '');
            const name = s.identifier || s.specificEvent || s.eventSpecific || s.eventName || s.type;
            return name ? `${acdl ? 'acdl' : type}:${name}` : type;
          }),
        })),
      };
    }
  } catch (_) { /* ignore */ }
  try {
    if (window.tC && window.tC.event) res.commanderAct = { events: Object.keys(window.tC.event).filter((k) => typeof window.tC.event[k] === 'function') };
  } catch (_) { /* ignore */ }
  try {
    if (Array.isArray(window.adobeDataLayer)) {
      const st = typeof window.adobeDataLayer.getState === 'function' ? window.adobeDataLayer.getState() : {};
      res.acdl = { events: [...new Set(window.adobeDataLayer.map((e) => e && e.event).filter(Boolean))], stateKeys: Object.keys(st || {}).slice(0, 40) };
    }
  } catch (_) { /* ignore */ }
  return res;
}

// Fusion de toutes les sources → liste unique des events déjà "connus" du site
function mergeExisting({ gtm, client, dataLayerEvents }) {
  const names = new Set(dataLayerEvents);
  Object.values(gtm || {}).forEach((g) => { g.ga4Events.forEach((n) => names.add(n)); g.triggerEventCandidates.forEach((n) => names.add(n)); });
  if (client.launch) client.launch.rules.forEach((r) => r.events.forEach((e) => { const id = e.split(':')[1]; if (id) names.add(id); }));
  if (client.commanderAct) client.commanderAct.events.forEach((n) => names.add(n));
  if (client.acdl) client.acdl.events.forEach((n) => names.add(n));
  return names;
}

module.exports = { GTM_LISTENERS, parseGtmContainer, readClientTms, mergeExisting };
