// guided.js — Tests guidés (v0.38.0) : une liste d'actions à faire selon le type de site, et ce qu'on a vu partir pour chacune.
// Quatre résultats, jamais confondus :
//   verifie     : l'action a été vue et envoyée à au moins un outil
//   alerte      : l'action a été faite, et l'envoi manque, part en double ou est incomplet
//   a_verifier  : l'action a été faite, un événement inconnu est parti au même moment : on ne conclut pas
//   non_teste   : rien vu et personne n'a dit avoir fait l'action : aucune conclusion
// « Fait » vient de deux sources : l'événement lui-même, ou le consultant qui clique « C'est fait » (journey.guided.marks).
const { analyzeConversion } = require('./conversion');
const list = (a) => (Array.isArray(a) ? a : []);

const CONSENT = { id: 'consent', label: 'Accepter les cookies', how: 'Clique sur « Tout accepter » dans le bandeau.' };
const PHONE = { id: 'contact_click', label: 'Cliquer sur le téléphone', how: 'Clique sur un numéro, sans appeler. Saute ce test s\'il n\'y en a pas.' };
const LEAD_RISK = 'Crée un vrai contact chez le client';

// Parcours : ce qu'on teste
const TYPES = {
  ecommerce: { label: 'Achat en ligne', tests: [
    CONSENT,
    { id: 'view_item', label: 'Voir un produit', how: 'Ouvre une fiche produit.' },
    { id: 'add_to_cart', label: 'Ajouter au panier', how: 'Ajoute ce produit au panier.' },
    { id: 'view_cart', label: 'Voir le panier', how: 'Ouvre la page panier.' },
    { id: 'begin_checkout', label: 'Commencer la commande', how: 'Lance la commande, puis arrête-toi avant le paiement.' },
    { id: 'purchase', label: 'Acheter', how: 'Va jusqu\'à la page de confirmation.', risk: 'Crée une vraie commande' },
  ] },
  booking: { label: 'Réservation', tests: [
    CONSENT,
    { id: 'view_item', label: 'Voir une offre ou un billet', how: 'Ouvre une offre, un séjour ou un type de billet.' },
    { id: 'select_date', label: 'Choisir une date', how: 'Sélectionne une date ou un créneau.' },
    { id: 'add_to_cart', label: 'Ajouter à la réservation', how: 'Choisis une quantité et ajoute.' },
    { id: 'begin_checkout', label: 'Commencer la réservation', how: 'Avance jusqu\'aux coordonnées, puis arrête-toi avant le paiement.' },
    { id: 'purchase', label: 'Réserver', how: 'Va jusqu\'à la page de confirmation.', risk: 'Crée une vraie réservation' },
  ] },
  quote: { label: 'Devis ou souscription', tests: [
    CONSENT,
    { id: 'quote_start', label: 'Commencer le devis ou la simulation', how: 'Lance le devis et réponds à la première question.' },
    { id: 'quote_step', label: 'Avancer d\'une étape', how: 'Continue avec des réponses fictives.' },
    { id: 'quote_complete', label: 'Voir le tarif ou le résultat', how: 'Va jusqu\'au prix ou au résultat, si le site le montre sans coordonnées.' },
    PHONE,
    { id: 'generate_lead', label: 'Envoyer la demande', how: 'Valide avec des données de test.', risk: LEAD_RISK },
  ] },
  lead: { label: 'Demande de contact', tests: [
    CONSENT,
    { id: 'form_start', label: 'Commencer le formulaire', how: 'Ouvre le formulaire et remplis le premier champ avec une donnée de test.' },
    { id: 'form_step', label: 'Passer à l\'étape suivante', how: 'Continue. Saute ce test si le formulaire tient sur une page.' },
    PHONE,
    { id: 'file_download', label: 'Télécharger un document', how: 'Brochure, plaquette ou livre blanc accessible sans formulaire. Saute s\'il n\'y en a pas.' },
    { id: 'generate_lead', label: 'Envoyer le formulaire', how: 'Envoie-le avec des données de test.', risk: LEAD_RISK },
  ] },
  signup: { label: 'Création de compte', tests: [
    CONSENT,
    { id: 'select_plan', label: 'Choisir une formule', how: 'Clique sur une offre dans la page des tarifs.' },
    { id: 'sign_up_start', label: 'Commencer l\'inscription', how: 'Remplis le premier champ avec une donnée de test.' },
    { id: 'form_step', label: 'Passer à l\'étape suivante', how: 'Continue. Saute ce test s\'il n\'y a qu\'une étape.' },
    { id: 'sign_up', label: 'Créer le compte', how: 'Valide l\'inscription.', risk: 'Crée un vrai compte' },
  ] },
  content: { label: 'Contenu et marque', tests: [
    CONSENT,
    { id: 'search', label: 'Chercher sur le site', how: 'Lance une recherche. Saute s\'il n\'y a pas de moteur.' },
    { id: 'outbound_click', label: 'Cliquer sur « Où acheter »', how: 'Clique vers un revendeur ou un point de vente.' },
    { id: 'video_start', label: 'Lancer une vidéo', how: 'Lis une vidéo quelques secondes. Saute s\'il n\'y en a pas.' },
    { id: 'file_download', label: 'Télécharger un document', how: 'Notice, fiche ou catalogue. Saute s\'il n\'y en a pas.' },
    { id: 'newsletter_signup', label: 'S\'inscrire à la newsletter', how: 'Inscris une adresse de test.', risk: 'Ajoute un vrai abonné' },
  ] },
};

// Typologies : quel parcours tester en premier, et lesquels en plus. Définies à partir des sites déjà analysés (24/12).
// rx : adresse du site et pages scannées ; une page compte une fois.
const SITES = {
  finance: { label: 'Assurance, banque, crédit', main: 'quote', also: ['lead', 'signup'], rx: /assur|mutuelle|banq|bank|credit|pret-|epargne|carte-de-paiement/i },
  tourisme: { label: 'Tourisme, loisirs, réservation', main: 'booking', also: ['lead', 'ecommerce'], rx: /billet|reserv|booking|ticket|sejour|hotel|hebergement|parc\b|camping|croisiere|visite/i },
  ecommerce: { label: 'E-commerce', main: 'ecommerce', also: ['lead', 'signup'], rx: /panier|\bcart\b|basket|checkout|boutique|\bshop|\/products?\/|\/produits?\/|\/collections?\//i },
  service: { label: 'Immobilier, service, B2B', main: 'lead', also: ['quote', 'booking'], rx: /immobilier|\bdevis|rendez-vous|\brdv\b|artisan|depannage/i },
  logiciel: { label: 'Logiciel, abonnement, compte en ligne', main: 'signup', also: ['lead', 'quote'], rx: /pricing|tarifs|essai|trial|sign-?up|inscription|ouvrir-un-compte|compte-pro|facturation|business-account/i },
  marque: { label: 'Marque ou média', main: 'content', also: ['lead', 'ecommerce'], rx: /blog|article|magazine|actualite|recette|conseil|nos-marques|ou-acheter/i },
};
const KNOWN = require('../config/typologies.json');
const FROM_CONTEXT = [[/assurance|banque|mutuelle/i, 'finance'], [/r[ée]servation|tourisme/i, 'tourisme'], [/commerce/i, 'ecommerce'], [/leads/i, 'service'], [/abonnement|saas/i, 'logiciel'], [/contenu|m[ée]dia/i, 'marque']];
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

// Typologie proposée, avec sa raison : choix déjà fait pour ce site, type saisi au scan, site déjà classé (config/typologies.json), sinon adresses des pages scannées. null si rien ne ressort (le consultant choisit)
function proposeSite(s, saved = {}) {
  let host = ''; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch (_) { /* adresse illisible */ }
  if (SITES[saved[host]]) return { id: saved[host], why: 'choix fait pour ce site' };
  const ctx = ((s || {}).context || {}).siteType || ''; const c = FROM_CONTEXT.find(([rx]) => rx.test(ctx));
  if (c) return { id: c[1], why: 'type de site saisi au moment du scan' };
  const known = KNOWN[host.split('.').slice(-2)[0]]; if (SITES[known]) return { id: known, why: 'site déjà classé' };
  const pages = [...new Set([(s || {}).url, ...Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.pages))].filter(Boolean))];
  const r = Object.entries(SITES).map(([id, x]) => { const hit = pages.map((u) => (decodeURIComponent(u).replace(/^https?:\/\/(www\.)?/, '').match(x.rx) || [])[0]).filter(Boolean); return { id, n: hit.length, words: [...new Set(hit.map((w) => w.toLowerCase()))] }; }).sort((a, b) => b.n - a.n);
  return r[0].n && (!r[1] || r[0].n > r[1].n) ? { id: r[0].id, why: `d'après les pages scannées (${r[0].words.slice(0, 3).join(', ')})` } : null;
}

// Résultats de tous les parcours testés sur un audit, le plus récent en premier
const evaluateAll = (s) => list((s || {}).conversionJourneys).map((j) => evaluate(j, s)).filter((r) => r && r.done).sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));

module.exports = { TYPES, SITES, STATUS, evaluate, evaluateAll, proposeSite };
