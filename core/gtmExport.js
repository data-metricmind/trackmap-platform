// gtmExport.js — Lecture d'un container GTM fourni par le consultant
//   - export JSON (Admin GTM > Exporter le container) : le plus riche (noms des tags, déclencheurs, variables, consentement)
//   - fichier gtm.js (récupéré via DevTools, GA4 Spy, Tag Assistant…) : même contenu que la lecture pendant le crawl
// Sortie : résumé + constats d'audit, et la liste des noms d'events configurés (pour le diff du plan).

const { parseGtmContainer } = require('./tms');

const TYPE = {
  gaawe: 'GA4 Event', googtag: 'Google Tag (GA4 config)', gaawc: 'GA4 Config (legacy)', ua: 'Universal Analytics',
  awct: 'Google Ads Conversion', sp: 'Google Ads Remarketing', gclidw: 'Conversion Linker', flc: 'Floodlight Counter', fls: 'Floodlight Sales',
  html: 'Custom HTML', img: 'Custom Image', baut: 'Microsoft Ads UET', hjtc: 'Hotjar', bzi: 'LinkedIn Insight', pntr: 'Pinterest',
};
const typeLabel = (t) => TYPE[t] || (/^cvt_/.test(t) ? 'Modèle de la galerie' : t);
const param = (list, key) => ((list || []).find((p) => p.key === key) || {}).value;

function parseExport(json) {
  const cv = json.containerVersion || json;
  const triggers = new Map((cv.trigger || []).map((t) => [t.triggerId, t]));
  const triggerEvents = (t) => (t.customEventFilter || []).map((f) => param(f.parameter, 'arg1')).filter(Boolean);
  const tags = (cv.tag || []).map((t) => {
    const fire = (t.firingTriggerId || []).map((id) => triggers.get(id)).filter(Boolean);
    return {
      name: t.name,
      type: typeLabel(t.type),
      event: param(t.parameter, 'eventName') || null,
      paused: !!t.paused,
      triggers: fire.map((x) => x.name),
      triggerIds: t.firingTriggerId || [],
      customEvents: fire.flatMap(triggerEvents),
      allPages: (t.firingTriggerId || []).includes('2147479553'), // déclencheur intégré « All Pages »
      consent: (t.consentSettings && t.consentSettings.consentStatus) || 'notSet',
    };
  });
  const variables = (cv.variable || []).map((v) => ({ name: v.name, type: v.type, dlv: v.type === 'v' ? param(v.parameter, 'name') : null }));
  const usedTriggers = new Set(tags.flatMap((t) => t.triggerIds));

  const issues = [];
  const add = (level, label, items) => items.length && issues.push({ level, label, count: items.length, items: items.slice(0, 15) });
  add('warn', 'Tags en pause (à supprimer ou réactiver)', tags.filter((t) => t.paused).map((t) => t.name));
  add('ko', 'Tags sans déclencheur', tags.filter((t) => !t.paused && !t.triggerIds.length).map((t) => t.name));
  add('ko', 'Tags Universal Analytics (service arrêté)', tags.filter((t) => t.type === 'Universal Analytics').map((t) => t.name));
  add('warn', 'Tags sans réglage de consentement additionnel', tags.filter((t) => !t.paused && t.consent === 'notSet' && !/Conversion Linker|Google Tag/.test(t.type)).map((t) => t.name));
  add('warn', 'Custom HTML (à justifier : sécurité, performance)', tags.filter((t) => t.type === 'Custom HTML' && !t.paused).map((t) => t.name));
  add('info', 'Déclencheurs inutilisés', (cv.trigger || []).filter((t) => !usedTriggers.has(t.triggerId)).map((t) => t.name));
  const names = tags.map((t) => t.name); const dup = names.filter((n, i) => names.indexOf(n) !== i);
  add('warn', 'Noms de tags en double', [...new Set(dup)]);
  const ga4Events = [...new Set(tags.filter((t) => t.event).map((t) => t.event))];
  add('warn', 'Events GA4 hors snake_case', ga4Events.filter((e) => !/^[a-z0-9_]+$/.test(e) && !/^\{\{/.test(e)));

  const tagTypes = tags.filter((t) => !t.paused).reduce((a, t) => ((a[t.type] = (a[t.type] || 0) + 1), a), {});
  return {
    id: (cv.container && cv.container.publicId) || json.publicId || 'GTM-?',
    source: 'export',
    containerName: cv.container && cv.container.name,
    version: cv.name || cv.containerVersionId || null,
    host: 'export JSON',
    tagTypes,
    paused: tags.filter((t) => t.paused).length,
    customTemplates: tags.filter((t) => t.type === 'Modèle de la galerie').length,
    ga4Events,
    triggerEventCandidates: [...new Set(tags.flatMap((t) => t.customEvents))].filter((e) => !/^\{\{|^gtm\./.test(e)),
    dataLayerKeys: [...new Set(variables.map((v) => v.dlv).filter(Boolean))],
    tags, issues,
    counts: { tags: tags.length, triggers: (cv.trigger || []).length, variables: variables.length },
  };
}

// Détecte le format et renvoie le container lu
function readContainer(text, filename = '') {
  const t = String(text).trim();
  if (t.startsWith('{')) {
    const json = JSON.parse(t);
    if (!json.containerVersion && !json.tag) throw new Error('JSON non reconnu : attendu un export de container GTM');
    return parseExport(json);
  }
  if (!/"resource"\s*:\s*\{/.test(t)) throw new Error('Fichier non reconnu : attendu un export JSON GTM ou un fichier gtm.js');
  const id = ((t.match(/GTM-[A-Z0-9]{4,10}/g) || [])[0]) || ((filename.match(/GTM-[A-Z0-9]+/) || [])[0]) || 'GTM-?';
  return { id, source: 'gtm.js', host: 'fichier gtm.js', ...parseGtmContainer(t) };
}

module.exports = { readContainer, parseExport };
