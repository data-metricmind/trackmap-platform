// extract.js — Extraction des signaux de contexte d'une page (exécuté dans le navigateur)
// Règle : on ne remonte JAMAIS de valeurs saisies ni de PII — uniquement des structures,
// des types, des noms de champs et des libellés de boutons.

/* eslint-disable no-undef */
function extractSignals() {
  const txt = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };

  // --- JSON-LD (schema.org) : signal le plus fiable ---
  const jsonldTypes = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const t = node['@type'];
    if (t) (Array.isArray(t) ? t : [t]).forEach((x) => jsonldTypes.add(String(x)));
    if (node['@graph']) walk(node['@graph']);
    ['offers', 'itemListElement', 'mainEntity'].forEach((k) => node[k] && walk(node[k]));
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try { walk(JSON.parse(s.textContent)); } catch (_) { /* JSON-LD invalide */ }
  });

  // --- Microdata ---
  document.querySelectorAll('[itemtype]').forEach((el) => {
    const m = el.getAttribute('itemtype').match(/schema\.org\/(\w+)/);
    if (m) jsonldTypes.add(m[1]);
  });

  const meta = (sel) => (document.querySelector(sel) || {}).content || null;

  // --- Formulaires (structure uniquement) ---
  const forms = [...document.querySelectorAll('form')].filter(visible).slice(0, 10).map((f) => {
    const fields = [...f.querySelectorAll('input, select, textarea')]
      .filter((i) => !['hidden', 'submit', 'button'].includes(i.type))
      .map((i) => ({ type: i.type || i.tagName.toLowerCase(), name: (i.name || i.id || '').slice(0, 40), autocomplete: i.autocomplete || null }));
    const submit = f.querySelector('[type="submit"], button:not([type="button"])');
    const action = f.getAttribute('action') || '';
    const role = f.getAttribute('role') || '';
    const isSearch = role === 'search' || /search|recherche|[?&]q=/.test(action) || fields.some((x) => x.type === 'search' || /^(q|s|query|search)$/i.test(x.name));
    return { fields, fieldCount: fields.length, submitText: submit ? txt(submit) : null, isSearch };
  });

  // --- CTA (boutons / liens d'action) ---
  const ctaEls = [...document.querySelectorAll('button, a, [role="button"], input[type="submit"]')].filter(visible);
  const ctas = [...new Set(ctaEls.map(txt).filter((t) => t && t.length <= 60))].slice(0, 150);

  // --- Indices commerce ---
  const priceCount = document.querySelectorAll('[itemprop="price"], [class*="price" i], [data-price]').length;
  const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
  const hasCartLink = links.some((h) => /cart|panier|basket|bag/i.test(h || ''));
  const hasLoginLink = links.some((h) => /login|connexion|account|mon-compte|signin/i.test(h || ''));

  // --- Plateforme / CMS ---
  const html = document.documentElement.outerHTML.slice(0, 400000);
  const platform = [];
  if (window.Shopify) platform.push('Shopify');
  if (document.body.className.match(/woocommerce/)) platform.push('WooCommerce');
  if (/wp-content|wp-includes/.test(html)) platform.push('WordPress');
  if (window.Mage || /Magento_|mage\/cookies/.test(html)) platform.push('Magento');
  if (window.prestashop) platform.push('PrestaShop');
  if (/demandware|\/on\/demandware\.static/.test(html)) platform.push('Salesforce Commerce Cloud');
  if (window.__NEXT_DATA__) platform.push('Next.js');
  if (window.__NUXT__) platform.push('Nuxt');
  if (window.Drupal) platform.push('Drupal');
  if (/wix\.com|wixstatic/.test(html)) platform.push('Wix');
  if (/squarespace/.test(html)) platform.push('Squarespace');

  // --- TMS / dataLayer existant (noms d'events + clés, pas de valeurs) ---
  const tms = [];
  if (window.google_tag_manager) tms.push('GTM');
  if (window._satellite) tms.push('Adobe Launch');
  if (window.tC) tms.push('Commander Act');
  if (window.adobeDataLayer) tms.push('ACDL');
  const dl = Array.isArray(window.dataLayer) ? window.dataLayer : [];
  const keysOf = (o, prefix = '', depth = 0) => {
    if (!o || typeof o !== 'object' || Array.isArray(o) || depth > 2) return [];
    return Object.keys(o).flatMap((k) => {
      const p = prefix ? `${prefix}.${k}` : k;
      return [p, ...keysOf(o[k], p, depth + 1)];
    });
  };
  // gtag('event', 'nom', {…}) pousse un objet Arguments : [0] = 'event', [1] = nom
  const gtagName = (e) => (e && typeof e === 'object' && !Array.isArray(e) && e[0] === 'event' && typeof e[1] === 'string' ? e[1] : null);
  const dataLayer = {
    events: [...new Set(dl.map((e) => (e && e.event) || gtagName(e)).filter((e) => typeof e === 'string' && !/^gtm\./.test(e)))],
    keys: [...new Set(dl.flatMap((e) => keysOf(e)).filter((k) => k !== 'event' && !/^gtm\./.test(k)))].slice(0, 100),
  };

  return {
    url: location.href,
    path: location.pathname + (/^#\//.test(location.hash) ? location.hash : ''), // routes SPA en hash conservées
    title: document.title.slice(0, 120),
    lang: document.documentElement.lang || null,
    jsonldTypes: [...jsonldTypes],
    ogType: meta('meta[property="og:type"]'),
    forms,
    ctas,
    priceCount,
    hasCartLink,
    hasLoginLink,
    hasVideo: !!document.querySelector('video, iframe[src*="youtube"], iframe[src*="vimeo"]'),
    platform,
    tms,
    dataLayer,
  };
}

module.exports = { extractSignals };
