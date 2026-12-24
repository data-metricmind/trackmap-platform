// conversion.js — Parcours de conversion (v0.37.23) : à partir d'un parcours enregistré et rattaché à un audit (captures/<id>/journey.json),
// tableau étape par étape (dataLayer poussé ? envoyé à GA4, Google Ads, Meta, Adobe, TikTok, Pinterest ?) et constats prouvés.
// Rien n'est estimé : une étape non faite pendant le parcours est « non testée », jamais « manquante ». L'achat n'est pas testé (pas de commande réelle).

const STEPS = {
  ecommerce: [
    { id: 'view_item', label: 'Fiche produit', dl: /^(view_item|productDetail|product_view|detail|viewItem)$/i, ga4: ['view_item'], meta: ['ViewContent'], adobe: /prodView/, tiktok: ['ViewContent'], pin: ['pagevisit'] },
    { id: 'add_to_cart', label: 'Ajout au panier', dl: /^(add_to_cart|addToCart|add-to-cart|productAdd|ajout_panier|cart_add)$/i, ga4: ['add_to_cart'], meta: ['AddToCart'], adobe: /scAdd/, tiktok: ['AddToCart'], pin: ['addtocart'], key: true },
    { id: 'view_cart', label: 'Panier', dl: /^(view_cart|viewCart|cart_view|cart)$/i, ga4: ['view_cart'], meta: [], adobe: /scView/, tiktok: [], pin: [] },
    { id: 'begin_checkout', label: 'Début de commande', dl: /^(begin_checkout|checkout|beginCheckout|initiate_checkout|checkout_start)$/i, ga4: ['begin_checkout'], meta: ['InitiateCheckout'], adobe: /scCheckout/, tiktok: ['InitiateCheckout'], pin: ['checkout'], key: true },
    { id: 'add_shipping_info', label: 'Livraison', dl: /^(add_shipping_info|shipping|checkout_shipping)$/i, ga4: ['add_shipping_info'], meta: [], adobe: null, tiktok: [], pin: [] },
    { id: 'add_payment_info', label: 'Paiement', dl: /^(add_payment_info|payment|checkout_payment)$/i, ga4: ['add_payment_info'], meta: ['AddPaymentInfo'], adobe: null, tiktok: ['AddPaymentInfo'], pin: [] },
    // v0.38.0 : tests guidés seulement, avec l'accord du client (une vraie commande)
    { id: 'purchase', label: 'Achat', dl: /^(purchase|transaction|order_complete|order_confirmation|achat|commande_validee|commande_confirmee)$/i, ga4: ['purchase'], meta: ['Purchase'], adobe: /(^|[\s,])purchase/, tiktok: ['CompletePayment', 'PlaceAnOrder', 'Purchase'], pin: [], key: true, guidedOnly: true },
  ],
  lead: [
    // v0.37.24 : formulaires, devis et souscriptions nommés « <parcours>_entree / _parcours / _confirmation » (assurance, banque : mcf_lead_entree, wcb_entree…)
    { id: 'form_start', label: 'Début de formulaire ou de devis', dl: /^(form_start|formStart|form_begin|quote_start|devis_start|([a-z]+_)?(lead|formulaire|form|devis|quote|souscription|wcb|rdv|etude|contact)_(entree|start|debut))$/i, ga4: ['form_start', 'quote_start'], meta: [], adobe: null, tiktok: [], pin: [] },
    { id: 'form_step', label: 'Étapes du formulaire', dl: /^(form_step|quote_step|([a-z]+_)?(lead|formulaire|form|devis|quote|souscription|wcb|rdv|etude|contact)_(parcours|etape|step))$/i, ga4: ['form_step', 'quote_step'], meta: [], adobe: null, tiktok: [], pin: [] },
    { id: 'generate_lead', label: 'Envoi du formulaire', dl: /^(generate_lead|form_submit|formSubmit|lead|sign_up|demande_devis|contact_submit|formulaire_envoye|quote_complete|([a-z]+_)?(lead|formulaire|form|devis|quote|souscription|wcb|rdv|etude|contact)_(confirmation|envoi|submit|valide))$/i, ga4: ['generate_lead', 'form_submit', 'sign_up', 'quote_complete'], meta: ['Lead', 'CompleteRegistration', 'SubmitApplication', 'Contact'], adobe: null, tiktok: ['SubmitForm', 'CompleteRegistration', 'Contact'], pin: ['lead', 'signup'], key: true },
  ],
};
// v0.38.0 : parcours des tests guidés, au-delà de l'achat et du formulaire. Jamais choisis automatiquement : seulement quand le consultant les lance
const E = Object.fromEntries(STEPS.ecommerce.map((x) => [x.id, x])); const L = Object.fromEntries(STEPS.lead.map((x) => [x.id, x]));
const NONE = { meta: [], adobe: null, tiktok: [], pin: [] };
const CALL = { ...NONE, id: 'contact_click', label: 'Clic sur le téléphone', dl: /^(contact_click|click_to_call|(phone|tel|call)_?click|clic_?(tel|telephone|appel)|appel)$/i, ga4: ['contact_click', 'click_to_call', 'phone_click', 'call_click', 'clic_telephone'], meta: ['Contact'], guidedOnly: true };
const FILE = { ...NONE, id: 'file_download', label: 'Téléchargement', dl: /^(file_download|download|telechargement|brochure(_download)?|(clic_)?telecharg\w*)$/i, ga4: ['file_download', 'download', 'brochure_download'], guidedOnly: true };
STEPS.lead.push(CALL, FILE);
STEPS.booking = [
  { ...E.view_item, label: 'Offre ou billet' },
  { ...NONE, id: 'select_date', label: 'Choix de la date', dl: /^(select_date|date_?select(ed)?|choix_date|calendar_select|select_slot|(choix_)?creneau)$/i, ga4: ['select_date', 'date_selected', 'select_slot'] },
  { ...E.add_to_cart, label: 'Ajout à la réservation' }, { ...E.begin_checkout, label: 'Début de réservation' }, { ...E.purchase, label: 'Réservation confirmée' },
];
STEPS.quote = [
  { ...L.form_start, id: 'quote_start', label: 'Début du devis ou de la simulation', dl: new RegExp(`${L.form_start.dl.source}|^(simulation|simulateur|tarif)_(start|debut|entree)$`, 'i'), ga4: ['quote_start', 'form_start', 'simulation_start'] },
  { ...L.form_step, id: 'quote_step', label: 'Étapes du devis', dl: new RegExp(`${L.form_step.dl.source}|^(simulation|simulateur|tarif)_(step|etape|parcours)$`, 'i'), ga4: ['quote_step', 'form_step', 'simulation_step'] },
  { ...NONE, id: 'quote_complete', label: 'Tarif ou résultat affiché', dl: /^(quote_(complete|result)|view_quote|(devis|simulation|simulateur|tarif)_(complete|resultat|result|affiche|fin|ok))$/i, ga4: ['quote_complete', 'quote_result', 'view_quote', 'simulation_complete', 'simulation_result'], meta: ['SubmitApplication'], key: true },
  { ...L.generate_lead, label: 'Demande ou souscription envoyée', dl: /^(generate_lead|form_submit|formSubmit|lead|demande_devis|contact_submit|formulaire_envoye|subscription_complete|callback_request|appointment_request|([a-z]+_)?(lead|formulaire|form|devis|quote|souscription|wcb|rdv|etude|contact)_(confirmation|envoi|submit|valide))$/i, ga4: ['generate_lead', 'form_submit', 'subscription_complete', 'callback_request', 'appointment_request', 'purchase'], meta: ['Lead', 'CompleteRegistration', 'Subscribe', 'Contact', 'Purchase'] },
  CALL,
];
STEPS.signup = [
  { ...NONE, id: 'select_plan', label: 'Choix d\'une formule', dl: /^(select_plan|plan_?select(ed)?|choix_(formule|offre)|pricing_click)$/i, ga4: ['select_plan', 'plan_selected', 'select_item'] },
  { ...L.form_start, id: 'sign_up_start', label: 'Début de l\'inscription', dl: /^((sign_?up|registration|inscription|form)_(start|begin|debut|entree)|begin_sign_?up|form_start)$/i, ga4: ['sign_up_start', 'form_start', 'begin_sign_up', 'registration_start'] },
  L.form_step,
  { ...L.generate_lead, id: 'sign_up', label: 'Compte créé', dl: /^(sign_?up|registration(_complete)?|account_created|inscription(_(confirmation|ok|complete))?|creation_compte|start_trial|generate_lead)$/i, ga4: ['sign_up', 'start_trial', 'account_created', 'generate_lead'], meta: ['CompleteRegistration', 'StartTrial', 'Lead'] },
];
STEPS.content = [
  { ...NONE, id: 'search', label: 'Recherche', dl: /^(search|site_search|recherche|view_search_results)$/i, ga4: ['search', 'view_search_results'], meta: ['Search'], tiktok: ['Search'], pin: ['search'] },
  { ...NONE, id: 'outbound_click', label: 'Clic « Où acheter »', dl: /^(outbound(_click)?|where_to_buy|ou_acheter|store_?locator|find_store|clic_(sortant|revendeur|ou_acheter))$/i, ga4: ['outbound_click', 'click', 'where_to_buy', 'store_locator', 'find_store'], meta: ['FindLocation'], key: true },
  { ...NONE, id: 'video_start', label: 'Lecture d\'une vidéo', dl: /^(video_(start|play)|play_video|lecture_video)$/i, ga4: ['video_start', 'video_play'] },
  FILE,
  { ...NONE, id: 'newsletter_signup', label: 'Inscription à la newsletter', dl: /^(newsletter(_(signup|subscribe|inscription|submit|confirmation))?|inscription_newsletter|sign_?up|generate_lead|form_submit)$/i, ga4: ['newsletter_signup', 'newsletter_subscribe', 'sign_up', 'generate_lead', 'form_submit'], meta: ['Lead', 'CompleteRegistration', 'Subscribe'], key: true },
];
const LABELS = { ecommerce: 'achat en ligne', booking: 'réservation ou billetterie', quote: 'devis, simulation ou souscription', lead: 'demande de contact', signup: 'création de compte', content: 'contenu et marque' };
const { PIANO_STD } = require('./tools');
const TOOLS = ['GA4', 'Piano Analytics', 'Google Ads', 'Floodlight', 'Meta', 'Adobe Analytics', 'TikTok', 'Pinterest'];
const list = (x) => (Array.isArray(x) ? x : []);
const host = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname; } catch (_) { return String(u || ''); } };

// Événements qui partent sur toutes les pages ou avec le bandeau : ils ne disent rien de l'action faite (tests guidés)
const NOISE = /^(page.?view.*|page\.display|virtual_page_view|user_engagement|scroll|session_start|first_visit|remarketing|gtm\..*|consent.*|.*(didomi|axeptio|onetrust|cookie|cmp|trustcommander).*|web.?vitals|LCP|CLS|INP|FCP|TTFB)$/i;

// Une étape a-t-elle été envoyée à tel outil ? (hit horodaté du parcours)
function hitMatches(h, st) {
  if (h.tool === 'GA4') return st.ga4.includes(h.event);
  if (h.tool === 'Piano Analytics') return st.ga4.some((e) => PIANO_STD[e] === h.event || e === h.event) || st.dl.test(String(h.event).replace(/\./g, '_'));
  if (h.tool === 'Meta') return st.meta.includes(h.event);
  if (h.tool === 'TikTok') return st.tiktok.includes(h.event);
  if (h.tool === 'Pinterest') return st.pin.includes(String(h.event || '').toLowerCase());
  if (h.tool === 'Adobe Analytics' || h.tool === 'Adobe Web SDK') return !!(st.adobe && st.adobe.test(`${h.events || ''} ${h.event || ''}`));
  return false;
}

function analyzeConversion(journey, summary) {
  if (!journey || !journey.timeline) return null;
  const pushes = list(journey.timeline.pushes); const hits = list(journey.timeline.hits);
  // v0.37.24 : le type se lit dans le dataLayer et la mesure d'audience (GA4, Adobe), jamais sur un seul envoi publicitaire
  // (un InitiateCheckout Meta sur une page de souscription ne fait pas d'un assureur un site e-commerce)
  const pushHas = (st) => pushes.some((p) => p.event && st.dl.test(p.event));
  const measHas = (st) => hits.some((h) => /^(GA4|Adobe|Piano)/.test(h.tool) && hitMatches(h, st));
  const isEco = STEPS.ecommerce.some((st) => pushHas(st) || measHas(st));
  const isLead = STEPS.lead.some((st) => pushHas(st) || measHas(st)) || hits.some((h) => STEPS.lead.some((st) => hitMatches(h, st)));
  const guided = journey.guided || null; const marks = list(guided && guided.marks).slice().sort((a, b) => a.t - b.t); // v0.38.0 : « C'est fait » du consultant
  const type = guided && STEPS[guided.type] ? guided.type : isEco ? 'ecommerce' : isLead ? 'lead' : null;
  if (!type) return { type: null, steps: [], findings: [], note: 'Aucune étape de conversion reconnue pendant le parcours (ni panier, ni commande, ni formulaire).' };
  const toolsOnSite = new Set(hits.map((h) => (h.tool === 'Adobe Web SDK' ? 'Adobe Analytics' : h.tool)));
  const adsOnSite = new Set(list(((summary || {}).measurement || {}).adsAccepted).concat(list((summary || {}).adsTools)));
  // Conversions Google Ads / Floodlight : rattachées à l'étape la plus récente (poussée ou envoi GA4) partie dans les 5 s avant elles
  const shop = type === 'ecommerce' || type === 'booking';
  const base = STEPS[type].filter((st) => !st.guidedOnly || guided).map((st) => { const P = pushes.filter((p) => p.event && st.dl.test(p.event)); const H = hits.filter((h) => hitMatches(h, st)); return { st, P, H, anchors: [...P.map((p) => p.t), ...H.filter((h) => h.tool === 'GA4').map((h) => h.t)] }; });
  const owner = (h) => { let best = null; base.forEach((b, i) => b.anchors.forEach((t) => { if (h.t >= t && h.t - t <= 5000 && (!best || t > best.t)) best = { i, t }; })); return best ? best.i : -1; };
  const adsAll = hits.filter((h) => (h.tool === 'Google Ads' && !/^(remarketing|page_view|user_engagement)$/.test(h.event || '')) || h.tool === 'Floodlight');
  const steps = base.map(({ st, P, H }, idx) => {
    const adsConv = adsAll.filter((h) => owner(h) === idx);
    const all = [...H, ...adsConv];
    const done = P.length > 0 || all.length > 0;
    const sent = {}; all.forEach((h) => { const k = h.tool === 'Adobe Web SDK' ? 'Adobe Analytics' : h.tool; sent[k] = (sent[k] || 0) + 1; });
    // Doublon : même outil, même événement, même page, à moins de 3 s d'écart
    const dup = [...new Set(all.filter((h, i) => all.some((x, j) => j < i && x.tool === h.tool && x.event === h.event && x.url === h.url && h.t - x.t < 3000)).map((h) => h.tool))];
    // Valeur, devise, produits : lus dans l'envoi GA4 (preuve réseau), à défaut dans la poussée dataLayer
    const g = H.filter((h) => h.tool === 'GA4');
    const ec = (P[0] && P[0].data && (P[0].data.ecommerce || P[0].data)) || null;
    const items = ec && Array.isArray(ec.items) ? ec.items : null;
    const missing = !shop || ['view_cart', 'select_date'].includes(st.id) ? [] : g.length
      ? [g.some((h) => h.items) ? null : 'produits', g.some((h) => h.currency) ? null : 'devise', st.id === 'view_item' || g.some((h) => h.value != null) ? null : 'valeur'].filter(Boolean)
      : ec ? [items && items.length ? null : 'produits', ec.currency ? null : 'devise', st.id === 'view_item' || ec.value != null ? null : 'valeur'].filter(Boolean) : [];
    // Action déclarée faite : autres événements partis entre le « C'est fait » précédent et celui-ci (60 s au plus)
    const mi = marks.findIndex((x) => x.id === st.id); const mk = marks[mi] || null;
    const from = mk ? Math.max(mk.t - 60000, mi > 0 ? marks[mi - 1].t : 0) : 0; const known = (x) => base.some((b) => (x.tool ? hitMatches(x, b.st) : b.st.dl.test(x.event))); // déjà attribué à une autre étape
    const near = mk && !done ? [...new Set([...pushes, ...hits].filter((x) => x.t >= from && x.t <= mk.t + 3000 && x.event && !NOISE.test(x.event) && !known(x)).map((x) => x.event))] : [];
    // Outils qui ont reçu quelque chose dans les 5 s avant « C'est fait », sans qu'on sache lire quoi
    const nearUnread = mk && !done ? [...new Set(list(journey.timeline.unread).filter((x) => x.t >= Math.max(from, mk.t - 5000) && x.t <= mk.t + 3000).map((x) => x.tool))] : [];
    return { id: st.id, label: st.label, key: !!st.key, marked: !!mk, near, nearUnread, done, pushed: P.length, pushedName: P[0] ? P[0].event : null, sent, dup, missing, page: (P[0] || all[0]) ? host((P[0] || all[0]).url) : null };
  });

  const findings = []; const add = (id, level, detail, why) => { if (!findings.some((f) => f.id === id)) findings.push({ id, level, detail, why }); };
  const doneKey = steps.filter((s) => s.key && s.done);
  const notSent = doneKey.filter((s) => s.pushed && !Object.keys(s.sent).length);
  if (notSent.length) add('conv_not_sent', 'Élevé', notSent.map((s) => s.label.toLowerCase()).join(', '), `Poussé dans le dataLayer (${notSent.map((s) => s.pushedName).join(', ')}) mais envoyé à aucun outil de mesure ni de publicité.`);
  const dups = steps.filter((s) => s.done && s.dup.length);
  if (dups.length) add('conv_dup', 'Moyen', dups.map((s) => `${s.label.toLowerCase()} (${s.dup.join(', ')})`).join(', '), 'Le même événement part deux fois pour une seule action : ajouts au panier ou leads comptés en double.');
  const noVal = steps.filter((s) => s.key && s.done && s.missing.length);
  if (noVal.length) add('conv_no_value', 'Moyen', noVal.map((s) => `${s.label.toLowerCase()} sans ${s.missing.join(', ')}`).join(' ; '), 'Sans valeur, devise ou produits, les outils publicitaires ne peuvent ni optimiser sur la valeur ni recibler les produits vus.');
  const metaOnSite = toolsOnSite.has('Meta') || [...adsOnSite].some((t) => /Meta/.test(t));
  if (metaOnSite && type !== 'content' && doneKey.length && !doneKey.some((s) => s.sent.Meta)) add('conv_ads_missing', 'Moyen', `Meta : aucun ${shop ? 'AddToCart / InitiateCheckout' : type === 'signup' ? 'CompleteRegistration' : 'Lead'} pendant le tunnel`, 'Le pixel Meta est présent sur le site mais ne reçoit aucune étape du tunnel : ses campagnes optimisent sans signal de conversion intermédiaire.');
  const absent = steps.filter((s) => s.key && s.marked && !s.done && !s.near.length && !s.nearUnread.length);
  if (absent.length) add('conv_absent', 'Moyen', absent.map((s) => s.label.toLowerCase()).join(', '), 'Action faite pendant les tests, sans aucun envoi observé.');
  const consentless = hits.filter((h) => h.tool === 'GA4').length && hits.filter((h) => h.tool === 'GA4').every((h) => h.gcs === 'G100');
  return {
    type, steps, findings,
    tools: TOOLS.filter((t) => steps.some((s) => s.sent[t])),
    consentless: !!consentless,
    recordedAt: journey.recordedAt || null,
    note: type === 'content' ? '' : shop ? (steps.some((x) => x.id === 'purchase' && x.done) ? `${type === 'booking' ? 'Réservation' : 'Commande'} de test passée avec l'accord du client.` : 'Parcours arrêté avant le paiement : l\'achat lui-même n\'est pas testé (pas de commande réelle).') : steps.some((x) => ['generate_lead', 'sign_up'].includes(x.id) && x.done) ? 'Formulaire envoyé avec des données de test.' : 'Formulaire commencé mais pas envoyé : la confirmation n\'est pas testée.',
  };
}

module.exports = { analyzeConversion, STEPS, LABELS };
