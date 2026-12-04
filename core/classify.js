// classify.js — Typage des pages et détection du vertical (règles déterministes, pas de LLM)
// Chaque décision garde ses "raisons" : le consultant doit pouvoir vérifier pourquoi.

const RX = {
  addToCart: /ajouter au panier|add to (cart|bag|basket)|ajouter au sac|acheter maintenant|buy now|^acheter$/i,
  checkout: /commander|valider (mon|le) panier|checkout|passer (la|à la) commande|proceed to checkout|paiement/i,
  quote: /devis|demander un devis|get a quote|simul(er|ation)|obtenir (mon|un) tarif|calculer/i,
  subscribe: /souscri(re|ption)|adh[ée]rer|s'abonner|subscribe|start (your )?subscription|essai gratuit|free trial/i,
  booking: /r[ée]server|billetterie|acheter (un|mes|des) billets?|book now|tickets?/i,
  // Rendez-vous conseiller / agence : signal lead (assurance, banque, santé), pas billetterie
  appointment: /prendre (un )?rendez-vous|prendre rdv|\brdv\b|rencontrer un conseiller|trouver (une|mon) agence|agence la plus proche/i,
  callback: /[êe]tre rappel[ée]|rappel gratuit|call ?back|on vous rappelle|demande de rappel/i,
  contact: /contact|nous [ée]crire|être rappel[ée]|call ?back|demande d'information/i,
  signup: /cr[ée]er (un|mon) compte|inscri(re|ption)|sign ?up|register/i,
  newsletter: /newsletter|lettre d'info|s'abonner à la lettre/i,
  download: /t[ée]l[ée]charger|download|brochure|livre blanc|white ?paper/i,
  // Secteur assurance / mutuelle / banque : vocabulaire métier dans les titres et URL
  insurance: /assurances?\b|assureur|mutuelle|pr[ée]voyance|sinistre|garanties?\b|compl[ée]mentaire sant[ée]|assurance[- ](auto|habitation|moto|vie|emprunteur|sant[ée])|cr[ée]dit (immo|conso)|pr[êe]t immobilier|[ée]pargne|insurance|insurer|claims?\b/i,
  consult: /consultation|consult(er|ez) un|ordonnance|prescription|treatment/i,
};

const URL_RX = {
  product: /\/(p|produit|product|products|item|article-\d|fiche)\/|\.html$|-p-\d+|\/dp\//i,
  category: /\/(c|categor(y|ie)|collections?|rayon|shop|boutique|catalog)\b/i,
  cart: /\/(cart|panier|basket|bag)\b/i,
  checkout: /\/(checkout|commande|tunnel|order)\b/i,
  search: /\/(search|recherche)\b|[?&](q|s|query)=/i,
  blog: /\/(blog|actualites?|news|magazine|conseils?|articles?)\b/i,
  account: /\/(account|compte|login|connexion|mon-espace)\b/i,
  contact: /\/(contact|nous-contacter)\b/i,
  booking: /\/(billetterie|tickets?|reservation|booking)\b/i,
};

// Les CTA newsletter matchent "s'abonner" / "inscription" → exclus des signaux de vertical
const has = (ctas, rx) => ctas.some((t) => rx.test(t) && (rx === RX.newsletter || !RX.newsletter.test(t)));
const isLeadForm = (f) => !f.isSearch && f.fieldCount >= 2 && !f.fields.some((x) => x.type === 'password') && f.fields.some((x) => /email|tel|phone/i.test(x.type + x.name + (x.autocomplete || '')));

function classifyPage(s) {
  const scores = {};
  const reasons = {};
  const add = (type, pts, why) => { scores[type] = (scores[type] || 0) + pts; (reasons[type] = reasons[type] || []).push(why); };
  const t = s.jsonldTypes;

  if (s.path === '/' || /^\/(fr|en|uk|de|es|it)\/?$/i.test(s.path)) add('home', 10, 'racine du site');

  if (t.includes('Product')) add('product', 6, 'JSON-LD Product');
  if (s.ogType === 'product' || s.ogType === 'og:product') add('product', 3, 'og:type product');
  if (has(s.ctas, RX.addToCart)) add('product', 4, 'CTA ajout panier');
  if (URL_RX.product.test(s.path)) add('product', 2, 'pattern URL produit');

  if (t.includes('ItemList') || t.includes('CollectionPage') || t.includes('OfferCatalog')) add('category', 5, 'JSON-LD liste');
  if (s.priceCount >= 6 && !t.includes('Product')) add('category', 3, `${s.priceCount} éléments prix`);
  if (URL_RX.category.test(s.path)) add('category', 3, 'pattern URL catégorie');

  if (URL_RX.cart.test(s.path)) add('cart', 6, 'pattern URL panier');
  if (URL_RX.checkout.test(s.path)) add('checkout', 6, 'pattern URL checkout');
  if (has(s.ctas, RX.checkout) && URL_RX.cart.test(s.path)) add('cart', 2, 'CTA commander');

  if (URL_RX.search.test(s.path)) add('search_results', 6, 'pattern URL recherche');

  if (t.some((x) => /Article|BlogPosting|NewsArticle/.test(x))) add('article', 6, 'JSON-LD Article');
  if (URL_RX.blog.test(s.path)) add('article', 3, 'pattern URL éditorial');

  if (s.forms.some(isLeadForm)) add('lead_form', 5, 'formulaire avec email/tél');
  if (URL_RX.contact.test(s.path)) add('lead_form', 3, 'pattern URL contact');
  if (has(s.ctas, RX.quote)) add('lead_form', 2, 'CTA devis/simulation');

  if (URL_RX.account.test(s.path)) add('account', 6, 'pattern URL compte');

  if (t.some((x) => /Event|TouristAttraction|Museum/.test(x))) add('booking', 4, 'JSON-LD Event/attraction');
  if (URL_RX.booking.test(s.path)) add('booking', 5, 'pattern URL billetterie');

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [type, score] = ranked[0] || ['other', 0];
  return { type: score >= 3 ? type : 'other', score, reasons: reasons[type] || [], alternatives: ranked.slice(1, 3).map(([k, v]) => `${k}:${v}`) };
}

// Vertical = agrégat sur toutes les pages capturées
function detectVertical(pages, forced) {
  const all = pages.flatMap((p) => p.signals.ctas);
  const types = pages.map((p) => p.page.type);
  const jsonld = new Set(pages.flatMap((p) => p.signals.jsonldTypes));
  const platform = new Set(pages.flatMap((p) => p.signals.platform));
  const score = { ecommerce: 0, insurance: 0, lead_gen: 0, subscription: 0, booking: 0, content: 0 };
  const why = { ecommerce: [], insurance: [], lead_gen: [], subscription: [], booking: [], content: [] };
  const add = (v, pts, r) => { score[v] += pts; why[v].push(r); };

  // Assurance / mutuelle / banque : vocabulaire métier (titres, URL, domaine) + JSON-LD + devis
  const insPages = pages.filter((p) => RX.insurance.test(`${p.signals.title || ''} ${p.signals.path || ''} ${p.signals.url || ''}`));
  if (insPages.length >= 2 || (pages.length && insPages.length / pages.length >= 0.3)) add('insurance', 6, `vocabulaire assurance/banque sur ${insPages.length}/${pages.length} pages`);
  else if (insPages.length) add('insurance', 2, 'vocabulaire assurance/banque sur 1 page');
  if ([...jsonld].some((x) => /InsuranceAgency|FinancialService|FinancialProduct|BankOrCreditUnion|InsuranceProduct/.test(x))) add('insurance', 5, 'JSON-LD assurance/finance');
  if (has(all, RX.quote) && score.insurance > 0) add('insurance', 3, 'CTA devis/tarif');
  if (has(all, RX.callback) && score.insurance > 0) add('insurance', 1, 'CTA rappel');
  if (has(all, RX.appointment) && score.insurance > 0) add('insurance', 1, 'CTA rendez-vous conseiller/agence');
  const insuranceLike = score.insurance >= 6;

  // E-commerce : une page « produit » (JSON-LD Product, souvent utilisé par les assureurs pour les avis)
  // ne suffit pas sans panier : il faut un signal d'achat
  const buySignal = has(all, RX.addToCart) || pages.some((p) => p.signals.hasCartLink) || types.includes('cart');
  if (types.includes('product')) buySignal ? add('ecommerce', 4, 'pages produit détectées') : add('ecommerce', 1, 'pages « produit » sans panier (offres / avis)');
  if (has(all, RX.addToCart)) add('ecommerce', 4, 'CTA ajout panier');
  if (pages.some((p) => p.signals.hasCartLink)) add('ecommerce', 2, 'lien panier');
  if ([...platform].some((x) => /Shopify|WooCommerce|Magento|PrestaShop|Salesforce/.test(x))) add('ecommerce', 4, `plateforme ${[...platform].join(', ')}`);

  if (has(all, RX.subscribe)) add('subscription', insuranceLike ? 2 : 4, 'CTA souscription/abonnement');
  if (has(all, RX.quote)) add('subscription', 2, 'CTA devis/tarif');
  if (has(all, RX.consult)) add('subscription', 3, 'CTA consultation/traitement');

  if (types.includes('lead_form')) add('lead_gen', 3, 'formulaires de contact/lead');
  if (has(all, RX.quote)) add('lead_gen', 2, 'CTA devis');
  if (has(all, RX.callback) || has(all, RX.appointment)) add('lead_gen', 1, 'CTA rappel / rendez-vous');
  if (has(all, RX.download)) add('lead_gen', 1, 'CTA téléchargement');

  if (has(all, RX.booking)) add('booking', 4, 'CTA réservation/billetterie');
  if ([...jsonld].some((x) => /Event|TouristAttraction|Museum|Aquarium|Zoo/.test(x))) add('booking', 4, 'JSON-LD lieu/événement');

  if (types.filter((x) => x === 'article').length >= 2) add('content', 3, 'plusieurs articles');
  if ([...jsonld].some((x) => /NewsArticle|BlogPosting/.test(x))) add('content', 2, 'JSON-LD éditorial');

  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  // Aucun signal transactionnel : site d'information / de marque → objectifs de contenu (pas « secteur inconnu »)
  if (ranked[0][1] < 3) { why.content.push('aucun signal transactionnel (panier, devis, réservation) : site d\'information ou de marque'); score.content = Math.max(score.content, 3); ranked.sort((a, b) => (a[0] === 'content' ? -1 : b[0] === 'content' ? 1 : b[1] - a[1])); }
  const detected = ranked[0][1] > 0 ? ranked[0][0] : 'content';
  const primary = forced && score[forced] !== undefined ? forced : detected;
  return {
    primary,
    detected, // ce que l'outil a déduit (≠ primary si le consultant a imposé le secteur)
    forced: primary !== detected ? true : undefined,
    secondary: ranked.filter(([k, v]) => k !== primary && v >= 4).map(([k]) => k),
    scores: score,
    reasons: primary !== detected ? ['secteur imposé par le consultant'] : why[primary] || [],
  };
}

module.exports = { classifyPage, detectVertical, RX, isLeadForm };
