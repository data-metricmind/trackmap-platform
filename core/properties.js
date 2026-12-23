// properties.js — Dictionnaire des variables : chaque variable est définie UNE fois.
// library.js référence ces clés dans `params` ; l'Excel, les snippets et les contrôles lisent ici
// le type, l'exemple, les valeurs possibles, la portée, l'exemption et le nom dans chaque outil.
// Partagé interface + serveur (UMD), comme snippets.js / decisions.js.
//
// Champs :
//   type      string | number | boolean | array
//   desc      description métier (colonne Description du PDM)
//   example   valeur d'exemple (colonne Valeur exemple)
//   values    valeurs possibles quand la liste est fermée → onglet « Valeurs » de l'Excel
//   scope     event | page | user | item   (portée de la valeur)
//   exempt    true = candidate à la collecte en mode exempté (Piano « essential » / doctrine CNIL)
//             → à valider avec la liste d'exemption de l'outil et le DPO, jamais affirmé
//   sensitive 'hash' = identifiant à hacher SHA-256 côté serveur
//   names     surcharges de nom par outil : ga4 | piano | xdm (sinon nom dérivé de la clé)
//
// ⚠️ Adobe AppMeasurement : aucun numéro eVar/prop ici. La grille vient du client (plan.adobeGrid).
(function (root) {
  const P = {
    // --- Page / utilisateur (socle)
    'page.type': { type: 'string', desc: 'Type de page (gabarit)', example: 'product', values: ['home', 'category', 'product', 'cart', 'checkout', 'confirmation', 'search_results', 'lead_form', 'account', 'article', 'other'], scope: 'page', exempt: true, names: { ga4: 'page_type', piano: 'page_type' } },
    'page.name': { type: 'string', desc: 'Nom de page stable (sans donnée dynamique)', example: 'devis auto::etape vehicule', scope: 'page', exempt: true, names: { ga4: 'page_name', piano: 'page', xdm: 'web.webPageDetails.name' } },
    'page.language': { type: 'string', desc: 'Langue du site (ISO 639-1)', example: 'fr', scope: 'page', exempt: true, names: { ga4: 'page_language', piano: 'site_language' } },
    'user.logged_in': { type: 'string', desc: 'Statut de connexion', example: 'oui', values: ['oui', 'non'], scope: 'user', exempt: false, names: { piano: 'user_logged_in' } },
    'user.id': { type: 'string', desc: 'Identifiant client haché SHA-256 côté serveur', example: '9f86d08188…', scope: 'user', exempt: false, sensitive: 'hash', names: { ga4: 'user_id', piano: 'user_id' } },
    page_location: { type: 'string', desc: 'URL de la page (sans paramètres personnels)', example: 'https://www.site.fr/contact', scope: 'page', exempt: true },

    // --- Recherche
    search_term: { type: 'string', desc: 'Mots-clés saisis (minuscules)', example: 'assurance auto', scope: 'event', exempt: false, names: { piano: 'ise_keyword' } },
    search_results_count: { type: 'number', desc: 'Nombre de résultats (0 si aucun)', example: '12', scope: 'event', exempt: false, names: { piano: 'ise_nbof_results' } },
    results_count: { type: 'number', desc: 'Nombre de résultats (0 si aucun)', example: '4', scope: 'event', exempt: false, names: { piano: 'ise_nbof_results' } },

    // --- Compte
    method: { type: 'string', desc: 'Méthode de connexion / création', example: 'email', values: ['email', 'google', 'apple', 'facebook'], scope: 'event', exempt: false },

    // --- Clics / engagement
    cta_text: { type: 'string', desc: 'Libellé du CTA (texte visible, stable)', example: 'obtenir mon tarif', scope: 'event', exempt: true, names: { piano: 'click' } },
    cta_location: { type: 'string', desc: 'Zone du CTA', example: 'header', values: ['header', 'hero', 'body', 'footer', 'sticky', 'popin'], scope: 'event', exempt: true, names: { piano: 'click_chapter1' } },
    cta_destination: { type: 'string', desc: 'URL ou parcours de destination', example: '/devis-auto', scope: 'event', exempt: true },
    contact_type: { type: 'string', desc: 'Canal de contact cliqué', example: 'phone', values: ['phone', 'email', 'chat'], scope: 'event', exempt: true },
    link_url: { type: 'string', desc: 'URL de destination du lien', example: 'https://partenaire.fr', scope: 'event', exempt: true },
    link_domain: { type: 'string', desc: 'Domaine de destination', example: 'partenaire.fr', scope: 'event', exempt: true },
    outbound: { type: 'boolean', desc: 'Lien sortant (autre domaine)', example: 'true', scope: 'event', exempt: true },
    file_name: { type: 'string', desc: 'Nom du fichier téléchargé', example: 'conditions-generales.pdf', scope: 'event', exempt: true, names: { piano: 'click' } },
    file_extension: { type: 'string', desc: 'Extension du fichier', example: 'pdf', values: ['pdf', 'docx', 'xlsx', 'zip'], scope: 'event', exempt: true },
    form_location: { type: 'string', desc: 'Emplacement du formulaire / module', example: 'footer', values: ['header', 'body', 'footer', 'popin'], scope: 'event', exempt: false },
    video_title: { type: 'string', desc: 'Titre de la vidéo', example: 'comprendre le PER', scope: 'event', exempt: false, names: { piano: 'av_content' } },
    video_provider: { type: 'string', desc: 'Lecteur / plateforme', example: 'youtube', values: ['youtube', 'vimeo', 'html5'], scope: 'event', exempt: false },
    percent_scrolled: { type: 'number', desc: 'Palier de scroll atteint (%)', example: '50', values: ['25', '50', '75', '90'], scope: 'event', exempt: false },

    // --- Formulaires / leads
    form_id: { type: 'string', desc: 'Identifiant technique du formulaire', example: 'contact_v2', scope: 'event', exempt: false, names: { piano: 'form_global_id' } },
    form_name: { type: 'string', desc: 'Nom métier du formulaire (liste à valider avec le client)', example: 'demande de rappel', scope: 'event', exempt: false, names: { piano: 'form_global_name' } },
    step_number: { type: 'number', desc: 'Numéro de l\'étape', example: '2', scope: 'event', exempt: false },
    step_name: { type: 'string', desc: 'Nom de l\'étape (liste à valider avec le client)', example: 'coordonnees', scope: 'event', exempt: false },
    field_name: { type: 'string', desc: 'Champ en erreur (nom technique, jamais la valeur saisie)', example: 'code_postal', scope: 'event', exempt: false },
    error_type: { type: 'string', desc: 'Type d\'erreur', example: 'format', values: ['required', 'format', 'server'], scope: 'event', exempt: false },
    lead_type: { type: 'string', desc: 'Nature du lead', example: 'callback', values: ['quote', 'callback', 'appointment', 'contact', 'newsletter'], scope: 'event', exempt: false, names: { piano: 'goal_type' } },

    // --- Devis / souscription / assurance
    product_name: { type: 'string', desc: 'Produit / offre concerné', example: 'assurance auto', scope: 'event', exempt: false },
    quote_type: { type: 'string', desc: 'Type de devis / simulation', example: 'auto', scope: 'event', exempt: false },
    quote_value: { type: 'number', desc: 'Tarif affiché (TTC, mensuel ou annuel selon la convention fixée)', example: '39.90', scope: 'event', exempt: false },
    plan_name: { type: 'string', desc: 'Formule choisie', example: 'tous risques', scope: 'event', exempt: false },
    plan_price: { type: 'number', desc: 'Prix de la formule', example: '39.90', scope: 'event', exempt: false },
    billing_period: { type: 'string', desc: 'Périodicité de paiement', example: 'monthly', values: ['monthly', 'yearly'], scope: 'event', exempt: false },
    channel: { type: 'string', desc: 'Canal du rendez-vous', example: 'agence', values: ['agence', 'telephone', 'visio'], scope: 'event', exempt: false },
    agency_id: { type: 'string', desc: 'Identifiant de l\'agence', example: 'AG-0412', scope: 'event', exempt: false },
    claim_type: { type: 'string', desc: 'Type de sinistre', example: 'bris de glace', scope: 'event', exempt: false },

    // --- Contenu
    content_type: { type: 'string', desc: 'Type de contenu', example: 'article', values: ['article', 'guide', 'actualite', 'video'], scope: 'page', exempt: true },
    content_category: { type: 'string', desc: 'Rubrique éditoriale', example: 'retraite', scope: 'page', exempt: true },
    author: { type: 'string', desc: 'Auteur (signature publique)', example: 'redaction', scope: 'page', exempt: false },
    publish_date: { type: 'string', desc: 'Date de publication (AAAA-MM-JJ)', example: '2026-10-01', scope: 'page', exempt: false },

    // --- Réservation
    visit_date: { type: 'string', desc: 'Date choisie (AAAA-MM-JJ)', example: '2026-11-14', scope: 'event', exempt: false },
    time_slot: { type: 'string', desc: 'Créneau', example: '10:00-11:00', scope: 'event', exempt: false },
    item_id: { type: 'string', desc: 'Identifiant de l\'offre / produit', example: 'SKU_123', scope: 'event', exempt: false, names: { piano: 'product_id' } },

    // --- E-commerce (GA4)
    currency: { type: 'string', desc: 'Devise ISO 4217', example: 'EUR', scope: 'event', exempt: false, names: { xdm: 'commerce.order.currencyCode' } },
    value: { type: 'number', desc: 'Valeur de l\'action (TTC, convention à fixer)', example: '49.90', scope: 'event', exempt: false, names: { piano: 'cart_turnovertaxincluded', xdm: 'commerce.order.priceTotal' } },
    transaction_id: { type: 'string', desc: 'Identifiant unique de commande / contrat, identique dans le navigateur, le serveur et le CRM (dédoublonnage)', example: 'CMD-2026-000123', scope: 'event', exempt: false, names: { xdm: 'commerce.order.purchaseID' } },
    tax: { type: 'number', desc: 'Montant des taxes', example: '8.32', scope: 'event', exempt: false },
    shipping: { type: 'number', desc: 'Frais de livraison', example: '4.90', scope: 'event', exempt: false },
    coupon: { type: 'string', desc: 'Code promo', example: 'BIENVENUE10', scope: 'event', exempt: false },
    shipping_tier: { type: 'string', desc: 'Mode de livraison', example: 'relais', scope: 'event', exempt: false },
    payment_type: { type: 'string', desc: 'Moyen de paiement', example: 'carte', values: ['carte', 'paypal', 'virement', 'prelevement'], scope: 'event', exempt: false },
    item_list_id: { type: 'string', desc: 'Identifiant de la liste produits', example: 'collection_trail', scope: 'event', exempt: false },
    item_list_name: { type: 'string', desc: 'Nom de la liste produits (liste à valider avec le client)', example: 'collection trail', scope: 'event', exempt: false, names: { piano: 'product_list' } },
    'items[]': { type: 'array', desc: 'Produits : item_id, item_name, item_brand, item_category, price, quantity', example: '[{ item_id, item_name, price, quantity }]', scope: 'event', exempt: false, names: { piano: 'product_*', xdm: 'productListItems[]' } },
    'items[].item_id': { type: 'string', desc: 'SKU / identifiant produit', example: 'SKU_123', scope: 'item', exempt: false, names: { piano: 'product_id', xdm: 'productListItems[].SKU' } },
    'items[].item_name': { type: 'string', desc: 'Nom du produit', example: 'trail x', scope: 'item', exempt: false, names: { piano: 'product', xdm: 'productListItems[].name' } },
    'items[].item_brand': { type: 'string', desc: 'Marque', example: 'marque', scope: 'item', exempt: false, names: { piano: 'product_brand' } },
    'items[].item_category': { type: 'string', desc: 'Catégorie principale', example: 'chaussures', scope: 'item', exempt: false, names: { piano: 'product_category1' } },
    'items[].item_variant': { type: 'string', desc: 'Variante (taille, couleur…)', example: '42', scope: 'item', exempt: false, names: { piano: 'product_variant' } },
    'items[].price': { type: 'number', desc: 'Prix unitaire TTC', example: '49.90', scope: 'item', exempt: false, names: { piano: 'product_pricetaxincluded' } },
    'items[].quantity': { type: 'number', desc: 'Quantité', example: '1', scope: 'item', exempt: false, names: { piano: 'product_quantity', xdm: 'productListItems[].quantity' } },
  };

  // Propriétés standards Piano Analytics (sinon : à déclarer en personnalisé dans le Data Model)
  const PIANO_STANDARD = new Set(['page', 'page_chapter1', 'page_chapter2', 'page_chapter3', 'click', 'click_chapter1', 'click_chapter2', 'click_chapter3',
    'ise_keyword', 'ise_page', 'ise_nbof_results', 'ise_click_rank', 'form_global_id', 'form_global_name', 'goal_type', 'user_id', 'user_category', 'site_level2',
    'product_id', 'product', 'product_brand', 'product_category1', 'product_variant', 'product_pricetaxincluded', 'product_quantity', 'transaction_id', 'cart_turnovertaxincluded', 'av_content']);

  // Données personnelles interdites dans la couche de données (noms de variables)
  const PII = /(^|[._])(e-?mail|mail|phone|telephone|tel|mobile|nom|prenom|first_?name|last_?name|full_?name|address|adresse|birth|naissance|iban|password)([._]|$)/i;

  const leaf = (k) => k.replace(/^items\[\]\./, '').split('.').pop();

  // Fiche d'une variable : dictionnaire si connue, sinon déduction minimale marquée known:false
  function propInfo(key) {
    const d = P[key];
    const l = leaf(key);
    if (d) {
      const n = d.names || {};
      const piano = n.piano || l;
      return {
        key, known: true, type: d.type, desc: d.desc, example: d.example, values: d.values || [], scope: d.scope || 'event',
        exempt: !!d.exempt, sensitive: d.sensitive || (PII.test(key) ? 'pii' : null),
        names: { ga4: n.ga4 || (key === 'items[]' ? 'items' : l), piano, pianoStandard: PIANO_STANDARD.has(piano) || piano === 'product_*', xdm: n.xdm || `_<tenant>.${l}` },
      };
    }
    const NUM = /value|price|tax|shipping|quantity|count|_number|percent/;
    const type = key === 'items[]' ? 'array' : NUM.test(l) ? 'number' : 'string';
    return {
      key, known: false, type, desc: '', example: type === 'number' ? '0' : `<${l}>`, values: [], scope: 'event', exempt: false,
      sensitive: PII.test(key) ? 'pii' : null, names: { ga4: l, piano: l, pianoStandard: PIANO_STANDARD.has(l), xdm: `_<tenant>.${l}` },
    };
  }

  // Règle de valeur (colonne « Règle de valeur » du PDM) : ce que le dev doit produire, pas seulement un exemple
  // Listes métier propres au client (servent au reporting) : onglet « Listes de valeurs » à compléter avec lui
  const CLIENT_LISTS = new Set(['form_name', 'step_name', 'item_list_name', 'lead_type', 'product_name', 'plan_name', 'quote_type', 'claim_type', 'content_category']);
  const NO_LOWER = /(^|[._])(id|currency|url|location|date)$|_id$/;
  function ruleOf(key) {
    const i = propInfo(key);
    if (!i.known) return 'À définir avec le client';
    if (key === 'page.type') return 'Valeur de la page dans l\'onglet « Page mapping »';
    if (key === 'page.name') return 'Nom de page stable (sans donnée dynamique). Valeur de la page dans l\'onglet « Page mapping »';
    if (i.sensitive === 'hash') return `${i.desc}. undefined si non connecté`;
    if (key === 'item_list_name') return 'Nom de la liste produits, format template.liste (ex. product_page.similar_products). Valeurs dans l\'onglet « Listes de valeurs »';
    if (CLIENT_LISTS.has(key)) return `${i.desc.replace(/ \(liste à valider avec le client\)/, '')}. Valeurs dans l'onglet « Listes de valeurs »`;
    // Liste fermée technique : valeurs écrites directement dans la règle (pas d'onglet dédié)
    if (i.values.length) return `${i.desc}. Une des valeurs : ${i.values.join(' / ')}`;
    if (key === 'currency') return 'Code ISO 4217 en majuscules (EUR)';
    if (i.type === 'number') return `${i.desc}. Nombre sans guillemets, séparateur décimal point`;
    if (i.type === 'boolean') return `${i.desc}. true / false sans guillemets`;
    if (i.type === 'array') return i.desc;
    return NO_LOWER.test(key) ? i.desc : `${i.desc}. En minuscules`;
  }

  const api = { PROPERTIES: P, PIANO_STANDARD, PII, CLIENT_LISTS, propInfo, ruleOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TrackMapProperties = api;
})(typeof window !== 'undefined' ? window : globalThis);
