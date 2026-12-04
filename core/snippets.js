// snippets.js — Code cible d'un event (dataLayer W3C/GA4, Adobe Client Data Layer, Commander Act)
// Partagé par l'interface (servi tel quel au navigateur) et l'export XLSX : une seule source de vérité.
// Type et exemple viennent du dictionnaire core/properties.js quand il est chargé (serveur, ou
// /properties.js côté navigateur) ; sinon déduction par le nom, comme avant.
(function (root) {
  const ECOM = new Set(['view_item_list', 'select_item', 'view_item', 'add_to_cart', 'remove_from_cart', 'view_cart', 'begin_checkout', 'add_shipping_info', 'add_payment_info', 'purchase']);
  const NUM = /value|price|tax|shipping|quantity|count|_number|percent/;
  const DICT = (typeof module !== 'undefined' && module.exports) ? require('./properties') : root.TrackMapProperties;

  // Type et valeur d'exemple d'une variable (colonnes « Type » et « Valeur exemple » du PDM)
  function varInfo(p) {
    if (DICT && DICT.PROPERTIES[p]) { const d = DICT.propInfo(p); return { type: d.type, example: d.example }; }
    const leaf = p.replace(/^items\[\]\./, '').split('.').pop();
    if (p === 'items[]') return { type: 'array', example: '[{ item_id, item_name, price, quantity }]' };
    if (leaf === 'currency') return { type: 'string', example: 'EUR' };
    if (leaf === 'logged_in' || leaf === 'login') return { type: 'string', example: 'oui / non' };
    if (NUM.test(leaf)) return { type: 'number', example: /quantity|count|_number/.test(leaf) ? '1' : /percent/.test(leaf) ? '50' : '49.90' };
    return { type: 'string', example: `<${leaf}>` };
  }

  function payload(e) {
    const obj = { event: e.event };
    const set = (o, keys, v) => { let x = o; keys.slice(0, -1).forEach((k) => { x = x[k] = x[k] || {}; }); x[keys[keys.length - 1]] = v; };
    const ph = (k) => { const i = varInfo(k); return i.type === 'number' ? 0 : i.example; };
    const isEcom = ECOM.has(e.event);
    for (const p of e.params || []) {
      if (p === 'items[]') { set(obj, isEcom ? ['ecommerce', 'items'] : ['items'], [{ item_id: '<item_id>', item_name: '<item_name>', price: 0, quantity: 1 }]); continue; }
      const im = p.match(/^items\[\]\.(.+)$/);
      if (im) { const base = isEcom ? (obj.ecommerce = obj.ecommerce || {}) : obj; base.items = base.items || [{}]; base.items[0][im[1]] = ph(im[1]); continue; }
      if (p.includes('.')) { set(obj, p.split('.'), ph(p)); continue; }
      if (isEcom) set(obj, ['ecommerce', p], ph(p)); else obj[p] = ph(p);
    }
    return { obj, isEcom };
  }

  const fmt = (o) => JSON.stringify(o, null, 2).replace(/"([a-z_][a-z0-9_]*)":/gi, '$1:');

  function dlPush(e, tms = 'gtm') {
    const { obj, isEcom } = payload(e);
    if (tms === 'launch') {
      // ACDL : état fusionné → on vide l'objet ecommerce précédent (null = suppression de la clé)
      return `window.adobeDataLayer = window.adobeDataLayer || [];\n${isEcom ? 'adobeDataLayer.push({ ecommerce: null }); // vide l\'état ecommerce précédent\n' : ''}adobeDataLayer.push(${fmt(obj)});`;
    }
    if (tms === 'ca') {
      const { event, ...rest } = obj;
      return `// Commander Act : event déclaré dans le container\ntC.event.${event}(this, ${fmt(rest)});`;
    }
    return `window.dataLayer = window.dataLayer || [];\n${isEcom ? 'dataLayer.push({ ecommerce: null }); // purge de l\'objet ecommerce précédent\n' : ''}dataLayer.push(${fmt(obj)});`;
  }

  const api = { dlPush, varInfo, ECOM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TrackMapSnippets = api;
})(typeof window !== 'undefined' ? window : globalThis);
