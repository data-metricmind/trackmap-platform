// categorize.js — Catégorise les events propres au site (hors recommandations) et propose une décision par défaut
// Règles explicables sur le nom normalisé ; la 1re règle qui matche gagne (ordre = du plus spécifique au plus général).

const RULES = [
  ['consent', 'Consentement', /didomi|onetrust|optanon|cookiebot|axeptio|usercentrics|tarteaucitron|trustcommander|quantcast|sourcepoint|consent|cmp_|_cmp|tcf|gdpr|rgpd|cookie_?(accept|refus|deny|banner|choice)/],
  ['technical', 'Technique / TMS', /^gtm[._]|^gtag|page_?loaded|dom_?ready|window_?loaded|container|library_?loaded|^tc_|tag_?fired|^optimize|^ab_?test|experiment|^ecid|^identity|data_?ready|^init|_init$|^load(ed)?$|^ready$|^set_/],
  ['ecommerce', 'E-commerce', /cart|basket|panier|checkout|product|produit|item|purchase|order|commande|transaction|refund|coupon|promo_?code|wishlist|favori/],
  ['form', 'Formulaire', /form|submit|field|validation|contact|lead|inscription|signup|sign_up|register|newsletter|optin|callback|rappel|devis|quote/],
  ['video', 'Vidéo / média', /video|youtube|vimeo|player|(^|_)play|(^|_)pause|audio|podcast|(^|_)media/],
  ['search', 'Recherche', /search|recherche|filter|filtre|(^|_)sort|(^|_)tri(_|$)/],
  ['account', 'Compte', /login|logout|signin|connexion|account|compte|password|profile|profil/],
  ['promotion', 'Promotion / bannière', /promo|banner|banniere|campaign|offer|offre|slider|carousel|hero/],
  ['navigation', 'Navigation', /page_?view|virtual|pageview|menu|nav|header|footer|breadcrumb|internal_?(click|link)|outbound|exit|back_?to_?top|(^|_)tabs?(_|$)|anchor|step|route/],
  ['interaction', 'Interaction / clic', /click|clic|cta|button|bouton|tap|link|lien|select|toggle|open|close|expand|accordion|modal|popin|popup|share|social|copy/],
  ['download', 'Téléchargement', /download|telecharg|pdf|brochure/],
  ['engagement', 'Engagement', /scroll|time_?on|engag|read|lecture|visible|view|impression/],
  ['error', 'Erreur', /error|erreur|404|500|fail|echec/],
];

// Décision par défaut : le bruit technique et la CMP ne vont pas dans le plan ; le reste est à qualifier
const DEFAULT_DECISION = { consent: 'ignore', technical: 'ignore' };

const norm = (s) => String(s).toLowerCase().replace(/[\s.-]+/g, '_');

function categorize(name) {
  const n = norm(name);
  const hit = RULES.find(([, , rx]) => rx.test(n));
  return hit ? { category: hit[0], categoryLabel: hit[1] } : { category: 'other', categoryLabel: 'Autre' };
}

function enrichSiteSpecific(list = []) {
  return list.map((x) => {
    const c = x.category ? { category: x.category, categoryLabel: x.categoryLabel } : categorize(x.name);
    return { ...x, ...c, suggested: x.suggested || (x.looksLike ? 'rename' : DEFAULT_DECISION[c.category] || 'todo') };
  });
}

const DECISIONS = require('./decisions').LABELS;

module.exports = { categorize, enrichSiteSpecific, RULES, DECISIONS };
