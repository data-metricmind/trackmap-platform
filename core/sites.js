// sites.js — Type de site (v0.38.1) : parcours à tester (core/guided.js) et mots employés dans le rapport et le mail.
// Le type ne crée, ne retire et ne change aucun constat : il adapte seulement ce que le constat veut dire pour l'entreprise.
const list = (x) => (Array.isArray(x) ? x : []);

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
const FROM_CONTEXT = [[/assurance|banque|mutuelle/i, 'finance'], [/r[ée]servation|tourisme/i, 'tourisme'], [/commerce/i, 'ecommerce'], [/lead|b2b|institution/i, 'service'], [/abonnement|saas/i, 'logiciel'], [/contenu|m[ée]dia/i, 'marque']];
// Typologie proposée, avec sa raison : choix déjà fait pour ce site, type saisi au scan, site déjà classé (config/typologies.json), sinon adresses des pages scannées. null si rien ne ressort (le consultant choisit)
function proposeSite(s, saved = {}) {
  let host = ''; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch (_) { /* adresse illisible */ }
  if (SITES[saved[host]]) return { id: saved[host], why: 'choix fait pour ce site', sure: true };
  const ctx = ((s || {}).context || {}).siteType || ''; const c = FROM_CONTEXT.find(([rx]) => rx.test(ctx));
  if (c) return { id: c[1], why: 'type de site saisi au moment du scan', sure: true };
  const known = KNOWN[host.split('.').slice(-2)[0]]; if (SITES[known]) return { id: known, why: 'site déjà classé', sure: true };
  const pages = [...new Set([(s || {}).url, ...Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.pages))].filter(Boolean))];
  const r = Object.entries(SITES).map(([id, x]) => { const hit = pages.map((u) => (decodeURIComponent(u).replace(/^https?:\/\/(www\.)?/, '').match(x.rx) || [])[0]).filter(Boolean); return { id, n: hit.length, words: [...new Set(hit.map((w) => w.toLowerCase()))] }; }).sort((a, b) => b.n - a.n);
  return r[0].n && (!r[1] || r[0].n > r[1].n) ? { id: r[0].id, why: `d'après les pages scannées (${r[0].words.slice(0, 3).join(', ')})` } : null;
}

// Mots du métier. Pas d'entrée pour « marque » : il n'y a pas de conversion évidente, le texte général reste.
const WORDS = {
  finance: { items: 'demandes et souscriptions', act: 'terminer sa demande' },
  tourisme: { items: 'réservations', act: 'réserver' },
  ecommerce: { items: 'ventes', act: 'acheter' },
  service: { items: 'demandes de contact', act: 'vous contacter' },
  logiciel: { items: 'créations de compte', act: 'créer son compte' },
};
// Seulement si le type est sûr (choisi, saisi ou déjà classé) : un type deviné sert à proposer des tests, jamais à écrire à un client
const wordsFor = (s) => { const id = (s || {}).siteType || (((p) => (p && p.sure ? p.id : null))(proposeSite(s))); return WORDS[id] || null; };

// « Pour vous » : conséquence d'un constat dans les mots du métier. Toujours au conditionnel de fait (« peuvent ») : le volume n'est pas mesuré.
const lost = (w) => `des ${w.items} peuvent ne pas être rattachées à la campagne qui les a amenées.`;
const safari = (w) => `sur Safari, un visiteur qui revient après plus de 7 jours pour ${w.act} compte comme nouveau, et la campagne qui l'a fait venir peut être oubliée.`;
const missed = (w) => `une partie des ${w.items} peut échapper à la mesure.`;
const twice = (w) => `des ${w.items} peuvent être comptées deux fois.`;
const blind = (w) => `vos campagnes ne savent pas quelles annonces amènent des ${w.items}.`;
const FOR_YOU = {
  consent_mode_absent: lost, consent_mode_partial: lost, consent_signals_missing: lost, consent_tags_unset: lost, consent_update_incoherent: lost, utm_lost: lost, landing_unmeasured: lost,
  safari_id: safari, sgtm_other_ip: safari, no_first_party: missed, tms_third_party: missed, collect_errors: missed,
  meta_no_dedup: twice, conv_dup: twice, conv_not_sent: blind, conv_ads_missing: (w) => blind(w).replace('campagnes', 'campagnes Meta'),
};
const forYou = (id, w) => (w && FOR_YOU[id] ? FOR_YOU[id](w) : null);

// Typologie écrite dans le suivi ou dans un fichier importé (« E-commerce », « Lead gen »…)
const fromLabel = (x) => { const c = FROM_CONTEXT.find(([rx]) => rx.test(String(x || ''))); return c ? c[1] : null; };

module.exports = { fromLabel, SITES, proposeSite, WORDS, wordsFor, forYou };
