// guided.js — Tests guidés (v0.38.0) : une liste d'actions à faire selon le type de site, et ce qu'on a vu partir pour chacune.
// Quatre résultats, jamais confondus :
//   verifie     : l'action a été vue et envoyée à au moins un outil
//   alerte      : l'action a été faite, et l'envoi manque, part en double ou est incomplet
//   a_verifier  : l'action a été faite, un événement inconnu est parti au même moment : on ne conclut pas
//   non_teste   : rien vu et personne n'a dit avoir fait l'action : aucune conclusion
// « Fait » vient de deux sources : l'événement lui-même, ou le consultant qui clique « C'est fait » (journey.guided.marks).
const { analyzeConversion } = require('./conversion');
const list = (a) => (Array.isArray(a) ? a : []);

const TYPES = {
  ecommerce: { label: 'Achat en ligne', tests: [
    { id: 'consent', label: 'Accepter les cookies', how: 'Clique sur « Tout accepter » dans le bandeau.' },
    { id: 'view_item', label: 'Voir un produit', how: 'Ouvre une fiche produit.' },
    { id: 'add_to_cart', label: 'Ajouter au panier', how: 'Ajoute ce produit au panier.' },
    { id: 'view_cart', label: 'Voir le panier', how: 'Ouvre la page panier.' },
    { id: 'begin_checkout', label: 'Commencer la commande', how: 'Lance la commande, puis arrête-toi avant le paiement.' },
    { id: 'purchase', label: 'Acheter', how: 'Va jusqu\'à la page de confirmation.', risk: 'Crée une vraie commande' },
  ] },
  lead: { label: 'Formulaire ou devis', tests: [
    { id: 'consent', label: 'Accepter les cookies', how: 'Clique sur « Tout accepter » dans le bandeau.' },
    { id: 'form_start', label: 'Commencer le formulaire', how: 'Ouvre le formulaire et remplis le premier champ avec une donnée de test.' },
    { id: 'form_step', label: 'Passer à l\'étape suivante', how: 'Continue, si le formulaire a plusieurs étapes.' },
    { id: 'generate_lead', label: 'Envoyer le formulaire', how: 'Envoie-le avec des données de test.', risk: 'Crée un vrai contact chez le client' },
  ] },
};
const STATUS = { verifie: 'Vérifié', alerte: 'Alerte', a_verifier: 'À vérifier', non_teste: 'Non testé' };
const MEASURE = /^(GA4|Adobe|Piano)/;

// Accord transmis : lu dans l'état de consentement des envois GA4 ; sans GA4, on ne conclut pas
function consentResult(hits, mark) {
  const ga = hits.filter((h) => h.tool === 'GA4'); const ok = ga.filter((h) => /^G1[01]1$/.test(h.gcs || ''));
  if (ok.length) return { status: 'verifie', detail: `Envois GA4 avec accord (${ok[0].gcs})` };
  if (!mark) return { status: 'non_teste', detail: '' };
  const after = ga.filter((h) => h.t > mark.t);
  if (after.some((h) => h.gcs)) return { status: 'alerte', detail: `Après l'accord, GA4 continue d'envoyer « refusé » (${after.find((h) => h.gcs).gcs})` };
  if (after.length) return { status: 'a_verifier', detail: 'GA4 envoie sans indiquer d\'état de consentement' };
  const m = hits.filter((h) => h.t > mark.t && MEASURE.test(h.tool));
  return { status: 'a_verifier', detail: m.length ? `${m[0].tool} envoie après l'accord ; l'état de consentement ne se lit pas dans ses envois` : 'Aucun envoi GA4 pour lire l\'état de consentement' };
}

function evaluate(journey, summary) {
  const g = (journey || {}).guided || {}; const cv = analyzeConversion(journey, summary);
  const type = TYPES[g.type] ? g.type : cv && cv.type; if (!type || !cv) return null;
  const marks = Object.fromEntries(list(g.marks).map((m) => [m.id, m])); const hits = list((journey.timeline || {}).hits);
  const tests = TYPES[type].tests.map((t) => {
    if (t.id === 'consent') return { ...t, ...consentResult(hits, marks.consent) };
    const s = cv.steps.find((x) => x.id === t.id);
    if (!s || (!s.done && !s.marked)) return { ...t, status: 'non_teste', detail: '' };
    if (!s.done) return s.near.length
      ? { ...t, status: 'a_verifier', detail: `Aucun événement reconnu, mais vu au même moment : ${s.near.slice(0, 4).join(', ')}. Est-ce la même action ?` }
      : s.nearUnread.length ? { ...t, status: 'a_verifier', detail: `${s.nearUnread.slice(0, 3).join(', ')} : envoi vu au même moment, contenu non lisible. À contrôler dans l'outil.` }
        : { ...t, status: 'alerte', detail: 'Action faite, aucun envoi observé' };
    const tools = Object.keys(s.sent); const pb = [];
    if (!tools.length) pb.push(`préparé dans la page (${s.pushedName}), mais envoyé à aucun outil`);
    if (s.dup.length) pb.push(`envoyé deux fois à ${s.dup.join(', ')}`);
    if (s.missing.length) pb.push(`sans ${s.missing.join(', ')}`);
    const to = tools.length ? `Envoyé à ${tools.join(', ')}` : '';
    return { ...t, status: pb.length ? 'alerte' : 'verifie', detail: pb.length ? [to, pb.join(' ; ')].filter(Boolean).join(' · ').replace(/^./, (c) => c.toUpperCase()) : to };
  });
  const count = Object.fromEntries(Object.keys(STATUS).map((k) => [k, tests.filter((t) => t.status === k).length]));
  return { type, label: TYPES[type].label, tests, count, recordedAt: journey.recordedAt || null, done: tests.some((t) => t.status !== 'non_teste') };
}

// Type proposé d'après le contexte saisi, puis les pages scannées ; null si rien ne le montre (le consultant choisit)
function proposeType(s) {
  const c = `${((s || {}).context || {}).siteType || ''} ${((s || {}).context || {}).objective || ''}`;
  if (/commerce|achat/i.test(c)) return 'ecommerce';
  if (/lead|devis|assurance|banque|souscription|contact|rendez-vous/i.test(c)) return 'lead';
  const urls = Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.pages)).join(' ');
  const e = (urls.match(/panier|cart|basket|produit|product|checkout|\/p\//gi) || []).length; const l = (urls.match(/devis|contact|simul|souscri|formulaire|rendez-vous|rdv/gi) || []).length;
  return e > l ? 'ecommerce' : l > e ? 'lead' : null;
}

module.exports = { TYPES, STATUS, evaluate, proposeType };
