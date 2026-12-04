// equivalence.js — Rapprochement entre les events recommandés et ce que le site envoie déjà
//
// Un site peut couvrir un besoin sans utiliser le nom GA4 recommandé :
//   productDetail → view_item, cart_add → add_to_cart, ecommerce.detail (format UA) → view_item…
// On distingue donc « rien n'est envoyé » de « c'est envoyé sous un autre nom ».
// Matching déterministe (pas d'IA) : chaque correspondance est explicable par sa règle.

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// Motifs appliqués au nom normalisé (minuscules, sans séparateurs)
const SYNONYMS = {
  page_view: /^(pageview|pageload(ed)?|virtualpageview|vpv|pagedisplay|pageviewed|pageinfo|pagedata|pagetop|routechange|librayloaded|libraryloaded)$/,
  view_item: /(productview|productdetail|detailview|viewproduct|pdpview|prodview|productpage(view)?|productdisplay|fiche(produit)?view|viewoffer|offerview|treatmentview|serviceview)/,
  view_item_list: /(productimpression|impressions?$|productlist(view)?|viewlist|plpview|categoryview|listview|listingview|collectionview)/,
  select_item: /(productclick|selectproduct|productlistclick|clickproduct|listclick)/,
  add_to_cart: /(addtocart|addtobasket|addtobag|cartadd|basketadd|scadd|addproduct|ajoutpanier|addtocard)/,
  remove_from_cart: /(removefromcart|cartremove|scremove|removeproduct|removefrombasket|deletefromcart)/,
  view_cart: /(viewcart|cartview|scview|viewbasket|basketview|cartdisplay|cartopen|minicart)/,
  begin_checkout: /(begincheckout|startcheckout|checkoutstart|sccheckout|checkoutstep1|initiatecheckout|checkoutbegin|tunnelstart)/,
  add_shipping_info: /(shipping|delivery|livraison|checkoutstep2)/,
  add_payment_info: /(paymentinfo|addpayment|paymentstep|paymentmethod|paiement|checkoutstep3)/,
  purchase: /(purchase|transaction|ordercomplete|orderconfirm|orderplaced|ordersuccess|checkoutcomplete|commandevalidee|confirmationcommande|thankyou)/,
  search: /(search|recherche)/,
  login: /(^login|signin|loginsuccess|connexion|logged(in)?$)/,
  sign_up: /(signup|register|accountcreat|createaccount|inscription|creationcompte)/,
  newsletter_signup: /(newsletter|optin|emailsubscri)/,
  file_download: /(download|telecharg)/,
  video_start: /(videostart|videoplay|playvideo|videoprogress|video)/,
  view_promotion: /(promoview|promotionview|promoimpression)/,
  select_promotion: /(promoclick|selectpromo|promotionclick|bannerclick)/,
  generate_lead: /(generatelead|lead$|leadsubmit|formsubmit|formsuccess|formsent|contactsubmit|formvalidat|formulaireenvoye|demandeenvoyee|formcomplete)/,
  form_start: /(formstart|formbegin|forminteract|formfocus)/,
  form_step: /(formstep|stepview|funnelstep|etape)/,
  form_error: /(formerror|fielderror|validationerror)/,
  quote_start: /(leadinit|quoteinit|devisinit|quotestart|startquote|beginquote|devis(start|debut)|simulation(start|debut)|startsimulation|consultationstart|startconsultation|funnelstart|tunnelstart)/,
  quote_step: /(leadparcours|quotestep|devisetape|etapedevis|stepdevis|simulationstep|quoteprogress)/,
  callback_request: /(callback|rappel|demanderappel|becalled|callmeback)/,
  appointment_request: /(appointment|rendezvous|priserdv|rdvconseiller|bookappointment)/,
  agency_search: /(agencysearch|agencylocator|storelocator|rechercheagence|trouveragence)/,
  claim_start: /(claimstart|startclaim|declarationsinistre|sinistrestart)/,
  quote_complete: /(quotecomplete|quoteresult|simulationresult|tarifaffich|pricedisplay|devisresult)/,
  select_plan: /(selectplan|planselect|chooseplan|offerselect|selectoffer|formule)/,
  subscription_complete: /(subscriptioncomplete|subscribesuccess|subscribed$|souscriptionvalid|adhesionvalid|consultationcomplete)/,
  cta_click: /(ctaclick|buttonclick|clickcta|clickbutton|ctaclic)/,
  article_view: /(articleview|contentview|blogview|postview|readarticle)/,
  scroll_depth: /(scroll)/,
  select_date: /(selectdate|dateselect|datepick|choosedate|slotselect)/,
  contact_click: /(contacttel|telephone|phone|clicktel|calltel|clictel|mailto|clickmail|contactclick|intentioncontact|clicktocall)/,
  outbound_click: /(outbound|sortant|exitlink|outlink|externallink|ouacheter|wheretobuy|buyonline|pharmacie)/,
};

// Noms proches mais qui ne mesurent qu'une partie du besoin : rapprochement « partiel », jamais « équivalent »
const PARTIAL = {
  search: [/(result|resultat|suggest|autocomplete)/, 'clic sur un résultat ou une suggestion, pas la recherche lancée'],
  video_start: [/(progress|complete|pause|percent)/, 'avancement ou fin de lecture, pas le lancement'],
  purchase: [/(paymentpage|checkoutstep)/, 'étape du tunnel, pas la commande confirmée'],
  generate_lead: [/(formstart|formview|formopen)/, 'formulaire ouvert, pas le lead envoyé'],
};

// dataLayer au format Universal Analytics (Enhanced Ecommerce) : ça fonctionne, mais à migrer
const UA_KEYS = {
  view_item: 'ecommerce.detail',
  view_item_list: 'ecommerce.impressions',
  select_item: 'ecommerce.click',
  add_to_cart: 'ecommerce.add',
  remove_from_cart: 'ecommerce.remove',
  begin_checkout: 'ecommerce.checkout',
  purchase: 'ecommerce.purchase',
  view_promotion: 'ecommerce.promoView',
};

/**
 * @param {string[]} recommended  noms canoniques proposés
 * @param {Set<string>} existing  noms trouvés sur le site (dataLayer, GTM, Launch, Commander Act, ACDL)
 * @param {object} ctx { aliasesFor(name) → noms outils, dlKeys: string[], allCanonical: string[] }
 * @returns {Map<string, {match, name?, foundAs, rule?}>}
 */
function matchExisting(recommended, existing, { aliasesFor = () => [], dlKeys = [], allCanonical = recommended } = {}) {
  const list = [...existing];
  const canonNorm = new Set(allCanonical.map(norm));
  const used = new Set(); // un nom du site ne justifie qu'un seul event recommandé
  const out = new Map();

  // Passe 1 : correspondances sûres (exact, variante de nommage, standard d'un autre outil)
  for (const ev of recommended) {
    const aliases = aliasesFor(ev);
    const exact = existing.has(ev) ? ev : null;
    const variant = !exact && list.find((n) => norm(n) === norm(ev));
    const alias = !exact && !variant && list.find((n) => aliases.includes(n));
    const name = exact || variant || alias;
    const foundAs = list.filter((n) => n === ev || norm(n) === norm(ev) || aliases.includes(n));
    foundAs.forEach((n) => used.add(n));
    if (name) out.set(ev, { match: exact ? 'exact' : variant ? 'variant' : 'tool_alias', name, foundAs });
  }

  // Passe 2 : équivalents métier (synonymes), en excluant les noms qui sont eux-mêmes un event recommandé
  for (const ev of recommended) {
    if (out.has(ev)) continue;
    const rx = SYNONYMS[ev];
    const cands = rx ? list.filter((n) => !used.has(n) && !canonNorm.has(norm(n)) && rx.test(norm(n))) : [];
    if (cands.length) {
      cands.forEach((n) => used.add(n));
      const part = PARTIAL[ev] && cands.every((n) => PARTIAL[ev][0].test(norm(n)));
      out.set(ev, part
        ? { match: 'partial', name: cands[0], foundAs: cands, rule: PARTIAL[ev][1] }
        : { match: 'equivalent', name: cands[0], foundAs: cands, rule: `nom proche de « ${ev} »` });
      continue;
    }
    // Passe 3 : objet ecommerce au format UA
    if (UA_KEYS[ev] && dlKeys.includes(UA_KEYS[ev])) {
      out.set(ev, { match: 'legacy_ua', name: UA_KEYS[ev], foundAs: [UA_KEYS[ev]], rule: 'format Universal Analytics' });
      continue;
    }
    out.set(ev, { match: 'none', foundAs: [] });
  }
  // Passe 4 : noms restants qui ressemblent à un event déjà couvert → ajoutés à ses formes (ex. cart_add_click)
  for (const n of list) {
    if (used.has(n) || canonNorm.has(norm(n))) continue;
    const ev = recommended.find((k) => out.get(k).match !== 'none' && SYNONYMS[k] && SYNONYMS[k].test(norm(n)));
    if (ev) { out.get(ev).foundAs.push(n); used.add(n); }
  }
  return { matches: out, used };
}

module.exports = { matchExisting, SYNONYMS, UA_KEYS, PARTIAL, norm };
