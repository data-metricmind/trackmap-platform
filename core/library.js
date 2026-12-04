// library.js — Bibliothèque d'events par vertical (nomenclature GA4 recommandée)
// ⚠️ Bibliothèque de démarrage : à remplacer / aligner sur pdm_data.py (catalogue PDM multi-outils)
//
// status :
//   observed → le déclencheur a été VU sur une page capturée (bouton, formulaire, type de page)
//   proposed → attendu pour ce vertical mais non observable en crawl (back-office, post-paiement, connecté)

const { RX, isLeadForm } = require('./classify');

// Même filtre que classify : un CTA newsletter n'est pas un CTA de souscription/inscription
const ctaMatch = (rx, t) => rx.test(t) && (rx === RX.newsletter || !RX.newsletter.test(t));

const ctaOn = (rx) => (p) => p.signals.ctas.some((t) => ctaMatch(rx, t));
const typeIs = (...types) => (p) => types.includes(p.page.type);
const formOn = (p) => p.signals.forms.some(isLeadForm);
const searchOn = (p) => p.signals.forms.some((f) => f.isSearch);

const ECOM_ITEM = ['item_id', 'item_name', 'item_brand', 'item_category', 'item_variant', 'price', 'quantity'];

const EVENTS = [
  // --- Socle (tous verticaux) ---
  { name: 'page_view', verticals: '*', priority: '🔴', params: ['page.type', 'page.name', 'page.language', 'user.logged_in'], evidence: () => true, trigger: 'Chaque chargement de page / route SPA' },
  { name: 'search', verticals: '*', priority: '🟡', params: ['search_term', 'search_results_count'], evidence: searchOn, trigger: 'Soumission du moteur de recherche interne' },
  { name: 'login', verticals: '*', priority: '🟢', params: ['method'], evidence: (p) => p.signals.hasLoginLink, trigger: 'Connexion réussie (confirmation serveur)' },
  { name: 'sign_up', verticals: '*', priority: '🟡', params: ['method'], evidence: ctaOn(RX.signup), trigger: 'Création de compte confirmée' },
  { name: 'newsletter_signup', verticals: '*', priority: '🟢', params: ['form_location'], evidence: ctaOn(RX.newsletter), trigger: 'Inscription newsletter confirmée' },
  { name: 'file_download', verticals: '*', priority: '🟢', params: ['file_name', 'file_extension'], evidence: ctaOn(RX.download), trigger: 'Clic sur un lien de fichier (pdf, docx…)' },
  { name: 'contact_click', verticals: ['content', 'lead_gen', 'insurance', 'subscription'], priority: '🟡', params: ['contact_type', 'link_url', 'page_location'], evidence: (p) => p.signals.ctas.some((t) => /appel|t[ée]l[ée]phone|\+33|nous contacter|e-?mail/i.test(t)), trigger: 'Clic sur un numéro de téléphone ou une adresse e-mail' },
  { name: 'outbound_click', verticals: ['content'], priority: '🟡', params: ['link_url', 'link_domain', 'outbound'], evidence: (p) => p.signals.ctas.some((t) => /o[uù] acheter|acheter en ligne|trouver une pharmacie|revendeur|points? de vente/i.test(t)), trigger: 'Clic vers un site partenaire (où acheter, revendeur…)' },
  { name: 'video_start', verticals: ['content', 'booking', 'ecommerce'], priority: '🟢', params: ['video_title', 'video_provider'], evidence: (p) => p.signals.hasVideo, trigger: 'Lecture vidéo' },

  // --- E-commerce ---
  { name: 'view_item_list', verticals: ['ecommerce'], priority: '🔴', params: ['item_list_id', 'item_list_name', ...ECOM_ITEM.map((k) => `items[].${k}`)], evidence: typeIs('category', 'search_results'), trigger: 'Affichage d\'une liste produits' },
  { name: 'select_item', verticals: ['ecommerce'], priority: '🟡', params: ['item_list_name', 'items[]'], evidence: typeIs('category', 'search_results'), trigger: 'Clic sur un produit dans une liste' },
  { name: 'view_item', verticals: ['ecommerce', 'booking'], priority: '🔴', params: ['currency', 'value', ...ECOM_ITEM.map((k) => `items[].${k}`)], evidence: typeIs('product'), trigger: 'Affichage fiche produit / offre' },
  { name: 'add_to_cart', verticals: ['ecommerce', 'booking'], priority: '🔴', params: ['currency', 'value', 'items[]'], evidence: ctaOn(RX.addToCart), trigger: 'Ajout panier confirmé (réponse API OK)' },
  { name: 'remove_from_cart', verticals: ['ecommerce'], priority: '🟡', params: ['currency', 'value', 'items[]'], evidence: typeIs('cart'), trigger: 'Suppression d\'un article du panier' },
  { name: 'view_cart', verticals: ['ecommerce', 'booking'], priority: '🟡', params: ['currency', 'value', 'items[]'], evidence: typeIs('cart'), trigger: 'Affichage du panier' },
  { name: 'begin_checkout', verticals: ['ecommerce', 'booking'], priority: '🔴', params: ['currency', 'value', 'coupon', 'items[]'], evidence: ctaOn(RX.checkout), trigger: 'Entrée dans le tunnel de commande' },
  { name: 'add_shipping_info', verticals: ['ecommerce'], priority: '🟡', params: ['shipping_tier', 'items[]'], evidence: typeIs('checkout'), trigger: 'Validation de l\'étape livraison' },
  { name: 'add_payment_info', verticals: ['ecommerce', 'booking'], priority: '🟡', params: ['payment_type', 'items[]'], evidence: typeIs('checkout'), trigger: 'Validation de l\'étape paiement' },
  { name: 'purchase', verticals: ['ecommerce', 'booking'], priority: '🔴', params: ['transaction_id', 'currency', 'value', 'tax', 'shipping', 'coupon', 'items[]'], evidence: () => false, trigger: 'Page de confirmation — idéalement doublé côté serveur' },

  // --- Booking / billetterie ---
  { name: 'select_date', verticals: ['booking'], priority: '🟡', params: ['visit_date', 'time_slot', 'item_id'], evidence: ctaOn(RX.booking), trigger: 'Choix d\'une date / créneau' },

  // --- Lead gen ---
  { name: 'cta_click', verticals: ['lead_gen', 'subscription', 'insurance'], priority: '🟡', params: ['cta_text', 'cta_location', 'cta_destination'], evidence: ctaOn(new RegExp(`${RX.quote.source}|${RX.contact.source}`, 'i')), trigger: 'Clic sur un CTA de conversion' },
  { name: 'form_start', verticals: ['lead_gen', 'subscription', 'insurance'], priority: '🟡', params: ['form_id', 'form_name'], evidence: formOn, trigger: 'Première interaction avec un champ' },
  { name: 'form_step', verticals: ['lead_gen', 'subscription', 'insurance'], priority: '🟡', params: ['form_name', 'step_number', 'step_name'], evidence: formOn, trigger: 'Validation d\'une étape (formulaires multi-étapes)' },
  { name: 'form_error', verticals: ['lead_gen', 'subscription', 'insurance'], priority: '🟢', params: ['form_name', 'field_name', 'error_type'], evidence: formOn, trigger: 'Erreur de validation affichée' },
  { name: 'generate_lead', verticals: ['lead_gen', 'subscription', 'insurance'], priority: '🔴', params: ['form_name', 'lead_type', 'value', 'currency'], evidence: formOn, trigger: 'Soumission confirmée (réponse serveur OK)' },

  // --- Souscription / assurance / abonnement ---
  { name: 'quote_start', verticals: ['subscription', 'insurance'], priority: '🔴', params: ['product_name', 'quote_type'], evidence: ctaOn(RX.quote), trigger: 'Démarrage simulation / devis' },
  { name: 'quote_complete', verticals: ['subscription', 'insurance'], priority: '🔴', params: ['product_name', 'quote_value', 'plan_name'], evidence: () => false, trigger: 'Affichage du tarif / résultat de simulation' },
  { name: 'select_plan', verticals: ['subscription', 'insurance'], priority: '🟡', params: ['plan_name', 'plan_price', 'billing_period'], evidence: ctaOn(RX.subscribe), trigger: 'Choix d\'une formule' },
  { name: 'subscription_complete', verticals: ['subscription', 'insurance'], priority: '🔴', params: ['transaction_id', 'plan_name', 'value', 'currency'], evidence: () => false, trigger: 'Souscription confirmée — doubler côté serveur' },

  // --- Assurance / mutuelle / banque (devis → tarif → formule → souscription, + canaux conseiller) ---
  { name: 'quote_step', verticals: ['insurance'], priority: '🟡', params: ['product_name', 'step_number', 'step_name'], evidence: ctaOn(RX.quote), trigger: 'Validation d\'une étape du devis (profil, véhicule/logement, garanties…)' },
  { name: 'callback_request', verticals: ['insurance', 'lead_gen'], priority: '🔴', params: ['product_name', 'form_location', 'lead_type'], evidence: ctaOn(RX.callback), trigger: 'Demande de rappel confirmée (réponse serveur OK) — à envoyer aussi en generate_lead (lead_type = callback)' },
  { name: 'appointment_request', verticals: ['insurance'], priority: '🟡', params: ['product_name', 'channel', 'agency_id'], evidence: ctaOn(RX.appointment), trigger: 'Prise de rendez-vous conseiller / agence confirmée' },
  { name: 'agency_search', verticals: ['insurance'], priority: '🟢', params: ['search_term', 'results_count'], evidence: ctaOn(/agence/i), trigger: 'Recherche d\'agence (localisateur)' },
  { name: 'claim_start', verticals: ['insurance'], priority: '🟢', params: ['claim_type', 'product_name'], evidence: ctaOn(/d[ée]clarer un sinistre|sinistre/i), trigger: 'Démarrage d\'une déclaration de sinistre (espace client)' },

  // --- Contenu ---
  { name: 'article_view', verticals: ['content'], priority: '🔴', params: ['content_type', 'content_category', 'author', 'publish_date'], evidence: typeIs('article'), trigger: 'Affichage d\'un article' },
  { name: 'scroll_depth', verticals: ['content'], priority: '🟢', params: ['percent_scrolled'], evidence: typeIs('article'), trigger: 'Seuils 25/50/75/90 %' },
];

const NON_TRANSACTIONAL = new Set(['insurance', 'subscription', 'lead_gen', 'content', 'institutional']);

function proposeEvents(pages, vertical) {
  const active = new Set([vertical.primary, ...vertical.secondary]);

  return EVENTS
    .filter((e) => e.verticals === '*' || e.verticals.some((v) => active.has(v)))
    .map((e) => {
      const seenOn = pages.filter((p) => { try { return e.evidence(p); } catch (_) { return false; } }).map((p) => p.signals.path);
      return {
        event: e.name,
        priority: e.priority,
        status: seenOn.length ? 'observed' : 'proposed',
        seenOn: [...new Set(seenOn)].slice(0, 5),
        trigger: e.trigger,
        params: e.params,
      };
    })
    // Les events du vertical secondaire non observés sont du bruit → on les retire
    .filter((e) => e.status === 'observed' || EVENTS.find((x) => x.name === e.event).verticals === '*' ||
      EVENTS.find((x) => x.name === e.event).verticals.includes(vertical.primary))
    // Site non marchand (assurance, lead, abonnement, contenu) : pas de tunnel panier proposé, même si un CTA
    // « paiement » ou « réserver » ressemble à un signal. Si le site envoie déjà ces events, ils reviennent par l'existant.
    .filter((e) => {
      const v = EVENTS.find((x) => x.name === e.event).verticals;
      return !(NON_TRANSACTIONAL.has(vertical.primary) && v !== '*' && v.every((x) => x === 'ecommerce' || x === 'booking'));
    });
}

module.exports = { EVENTS, proposeEvents };
