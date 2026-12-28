// tools.js — Axe "outil" : un event canonique → sa traduction par outil analytics / TMS
// Principe (= pdm_data.py) : vertical axis (QUELS events) × tool axis (COMMENT les écrire)
//
// ⚠️ Adobe AppMeasurement : on ne propose JAMAIS de numéro d'eVar/prop/event custom —
//    ils dépendent de la grille client. Seuls les events standards Adobe (prodView, scAdd…) sont nommés.

const ADOBE_STD = {
  view_item: { am: 'prodView', xdm: 'commerce.productViews' },
  add_to_cart: { am: 'scAdd', xdm: 'commerce.productListAdds' },
  remove_from_cart: { am: 'scRemove', xdm: 'commerce.productListRemovals' },
  view_cart: { am: 'scView', xdm: 'commerce.productListViews' },
  begin_checkout: { am: 'scCheckout', xdm: 'commerce.checkouts' },
  purchase: { am: 'purchase', xdm: 'commerce.purchases' },
};

const PIANO_STD = {
  page_view: 'page.display',
  view_item: 'product.page_display',
  view_item_list: 'product.display',
  add_to_cart: 'product.add_to_cart',
  remove_from_cart: 'product.remove_from_cart',
  view_cart: 'cart.display',
  begin_checkout: 'cart.creation',
  purchase: 'transaction.confirmation',
  search: 'internal_search_result.display',
};

const TOOLS = {
  ga4: (e) => ({
    event: e.event,
    syntax: `gtag('event', '${e.event}', {…})  /  dataLayer.push({ event: '${e.event}', … })`,
    standard: !/^(form_|quote_|select_plan|subscription_complete|cta_click|article_view|scroll_depth|newsletter_signup|select_date|callback_request|appointment_request|agency_search|claim_start|contact_click|outbound_click)/.test(e.event),
  }),
  adobe_appmeasurement: (e) => {
    const std = ADOBE_STD[e.event];
    return std
      ? { events: std.am, call: e.event === 'page_view' ? 's.t()' : 's.tl()', note: 's.products obligatoire' }
      : { events: e.event === 'page_view' ? null : 'eventN (grille client à confirmer)', call: e.event === 'page_view' ? 's.t()' : 's.tl()', note: 'Mapping eVar/prop à définir avec la grille existante' };
  },
  adobe_websdk: (e) => {
    const std = ADOBE_STD[e.event];
    return {
      eventType: std ? std.xdm : e.event === 'page_view' ? 'web.webpagedetails.pageViews' : `_<tenant>.${e.event} (field group custom)`,
      syntax: 'alloy("sendEvent", { xdm: {…} })',
    };
  },
  commander_act: (e) => ({ syntax: `tC.event.${e.event}(this, {…})`, note: 'Event à déclarer dans le container Commander Act' }),
  piano: (e) => ({ event: PIANO_STD[e.event] || `${e.event.replace(/_/g, '.')} (custom)`, syntax: `pa.sendEvent('${PIANO_STD[e.event] || e.event}', {…})` }),
  gtm_rule: (e) => ({ trigger: `Custom Event = "${e.event}"`, name: `${e.event} — GA4` }),
  launch_rule: (e) => ({ trigger: `ACDL · Data Pushed, event = "${e.event}"`, name: `${e.event} — AA`, push: `adobeDataLayer.push({ event: '${e.event}', … })` }),
};

// Noms sous lesquels un event canonique peut déjà exister dans un autre outil (diff multi-outils)
function aliasesFor(eventName) {
  const a = [];
  if (ADOBE_STD[eventName]) a.push(ADOBE_STD[eventName].am, ADOBE_STD[eventName].xdm);
  if (PIANO_STD[eventName]) a.push(PIANO_STD[eventName]);
  return a;
}

function translate(event, tools = Object.keys(TOOLS)) {
  return Object.fromEntries(tools.map((t) => [t, TOOLS[t](event)]));
}

module.exports = { PIANO_STD, translate, aliasesFor, TOOLS };
