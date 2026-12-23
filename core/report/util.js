// report/util.js — Outils partagés du rapport (v0.37.29) : échappement, listes, familles d'outils, étapes du parcours cible.
// Extrait de core/report.js sans changement de comportement.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } };
const list = (a) => (Array.isArray(a) ? a : []);
const join = (a) => { const x = [...new Set(list(a).filter(Boolean))]; return x.length <= 1 ? (x[0] || '') : `${x.slice(0, -1).join(', ')} et ${x[x.length - 1]}`; };
const cleanTool = (t) => String(t || '').replace(/\s*\(endpoint first-party\)/, '').replace(/\s*\(attribution\)/, '').replace(/^Bing Ads$/, 'Microsoft Ads (UET)').replace(/^Dwin$/, 'Awin (affiliation)'); // v0.37.14 : dwin1.com = Awin

// Familles en langage client
const FAMILY = {
  Analytics: { name: 'Mesure d\'audience', role: 'Mesurer la fréquentation et les parcours' },
  Ads: { name: 'Balises publicitaires', role: 'Mesurer et optimiser les campagnes, recibler les visiteurs' },
  'CRM/Email': { name: 'Outils d\'audiences et CRM', role: 'Identifier les visiteurs, alimenter les campagnes e-mail et la personnalisation' },
  CRO: { name: 'Analyse comportementale et tests', role: 'Enregistrer les sessions, tester des variantes de pages' },
  Personalisation: { name: 'Personnalisation', role: 'Adapter le contenu affiché au visiteur' },
  Fingerprint: { name: 'Identification de l\'appareil', role: 'Reconnaître le navigateur sans cookie' },
  Media: { name: 'Contenus intégrés', role: 'Afficher des vidéos ou publications de plateformes tierces, qui déposent leurs propres traceurs' },
};
const familyOf = (cat) => FAMILY[cat] || { name: cat || 'Autre', role: '' };
const COOKIE_CAT = { 'Google Analytics': 'Analytics', 'Google Analytics (server-side)': 'Analytics', Piano: 'Analytics', Wizaly: 'Analytics', 'Adobe ECID': 'Analytics', 'Adobe AAM/ECID (tiers)': 'Ads', Contentsquare: 'CRO', 'MS Clarity': 'CRO', Hotjar: 'CRO', 'AB Tasty': 'CRO', Optimizely: 'CRO', 'Zeta Global': 'CRM/Email', Klaviyo: 'CRM/Email', Nosto: 'Personalisation', 'YouTube (vidéo intégrée)': 'Media' };
const { WEIGHT } = require('../findings'); // définition unique
// v0.37.4 : GA4 et Google Ads séparés (avant, « Google Analytics » et « Google Ads » donnaient tous deux « google » : cookies _ga attribués à Google Ads)
const brand = (t) => /bing|uet|microsoft ads/i.test(t) ? 'msads' : /floodlight|campaign manager/i.test(t) ? 'floodlight' : /^ga4\b|google analytics|google signals/i.test(t) ? 'ga4' : /google ads|adwords/i.test(t) ? 'gads' : cleanTool(t).toLowerCase().replace(/\s*(pixel|ads|insight|analytics|global|\(.*\))\s*/g, ' ').trim().split(' ')[0];

// v0.37.17 : balises Google Ads / Floodlight qui partent après acceptation sans état ad_user_data ni ad_personalization (tous leurs envois)
function adSignalsUnset(s) {
  const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
  const a = (s.scenarios || {}).accept || {}; const t0 = a.consentAt ? Date.parse(a.consentAt) : 0;
  const per = {}; let seen = 0;
  // 2e caractère de chaque paire du gcd = (déclaré << 4) | (défaut << 2) | mise à jour ; 2 = refusé, 3 = accordé (décodage thyngster.com, comme core/consent.js)
  const set = (c) => { const b = A.indexOf(c); return b >= 0 && [(b >> 4) & 3, (b >> 2) & 3, b & 3].some((v) => v >= 2); };
  list(a.googleHits).forEach((h) => {
    const g = String(h.gcd || ''); if (!(g.length === 10 || g.length === 12) || Date.parse(h.time) < t0) return;
    const dest = /^DC-/.test(h.tid || '') || /fls\.doubleclick\.net$/.test(h.host || '') ? 'Floodlight' : /^AW-/.test(h.tid || '') || /googleads\.g\.doubleclick\.net$|googleadservices\.com$/.test(h.host || '') ? 'Google Ads' : null;
    if (!dest) return; seen++;
    const key = h.tid && !/x{3,}/i.test(h.tid) ? `${dest} ${h.tid}` : dest;
    const o = (per[key] = per[key] || { n: 0, unset: 0 }); o.n++; if (!(set(g[6]) && set(g[8]))) o.unset++;
  });
  return seen ? Object.entries(per).filter(([, o]) => o.unset && o.unset === o.n).map(([k]) => k) : null;
}

// v0.37.14 : conteneurs GTM servis depuis le domaine du site (Google Tag Gateway ou chargeur d'un relais server-side), relevés par capture.js
function tmsFirstParty(s) {
  const all = Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.tmsFirstParty));
  const ids = [...new Set(all.map((x) => x.id).filter(Boolean))]; const hosts = [...new Set(all.map((x) => x.host))];
  const gtgSite = Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.gtgHealth)).some((x) => hosts.includes(x.host));
  return all.length ? { ids, hosts, gtg: gtgSite || all.some((x) => x.gtg) } : null;
}

// v0.37.28 : étapes du parcours cible, mêmes noms et même ordre partout (page d'audit, rapport, offres, validation, suivi)
const AXN = { consent: 'Conformité', cm: 'Consent Mode', ads: 'Signaux de conversion', collect: 'Collecte first-party', perf: 'Performances et tests' };
const STEP_ORDER = [AXN.consent, AXN.cm, AXN.ads, AXN.collect, AXN.perf];
// Statut d'une étape, même échelle que les niveaux des constats : Élevé = prioritaire, Moyen = à traiter, Faible ou à confirmer = à vérifier
const STATUS = { prioritaire: ['h', 'Prioritaire'], 'à traiter': ['m', 'À traiter'], 'à vérifier': ['l', 'À vérifier'], 'en place': ['ok', 'En place'], 'sans objet': ['na', 'Sans objet'] };

function ga4PropsTxt(s, props) {
  const ev = {};
  Object.values(s.scenarios || {}).forEach((sc) => list(sc.googleHits).forEach((h) => { if (!props.includes(h.tid)) return; ev[h.tid] = ev[h.tid] || new Set(); list(h.events).filter(Boolean).forEach((e) => ev[h.tid].add(e)); }));
  const GENERIC = /^(user_engagement|session_start|first_visit)$/;
  const sets = props.map((p) => [p, [...(ev[p] || [])].filter((e) => !GENERIC.test(e))]);
  if (!sets.every(([, l]) => l.length)) return `${props.length} propriétés Google Analytics reçoivent des données (${props.join(', ')}) : vérifier qu'il ne s'agit pas d'un doublon.`;
  const shared = sets[0][1].filter((e) => sets.slice(1).every(([, l]) => l.includes(e)));
  if (shared.length) return `${props.length} propriétés Google Analytics reçoivent les mêmes événements (${shared.slice(0, 4).join(', ')}) : ${props.join(', ')}. Vérifier qu'il ne s'agit pas d'un doublon.`;
  return `${props.length} propriétés Google Analytics reçoivent des événements différents (${sets.map(([p, l]) => `${p} : ${l.slice(0, 3).join(', ')}`).join(' ; ')}) : pas de doublon observé, mais une propriété annexe (application tierce ou autre conteneur) à identifier.`;
}

module.exports = { esc, host, list, join, cleanTool, FAMILY, familyOf, COOKIE_CAT, WEIGHT, brand, adSignalsUnset, tmsFirstParty, AXN, STEP_ORDER, STATUS, ga4PropsTxt };
