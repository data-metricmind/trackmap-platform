// xlsx.js — Export du plan au format PDM Metricmind (structure du plan Malick, enrichie TrackMap)
// Onglets : Sommaire & consignes · 1. Container · 2. DataLayer (blocs Page & User / Interactions / Ecommerce)
//           · Page mapping · Listes de valeurs (listes métier client) · Recette <outil> · Synthèse recette
// Le dictionnaire (core/properties.js) alimente type, règle et exemple de l'onglet DataLayer : pas d'onglet dédié.
// Zones COMMUN / DEV / CONSULTANT / RECETTE ; recette du dataLayer par gabarit de page (une colonne par gabarit).
// Variables : définies une fois dans core/properties.js (type, règle de valeur, exemple, valeurs, noms par outil).
// Adobe : numéros eVar / prop / events custom lus dans plan.adobeGrid (grille client), jamais inventés.
// Aucun emoji dans le classeur.

const ExcelJS = require('exceljs');
const { dlPush, varInfo, ECOM } = require('./snippets');
const { translate } = require('./tools');
const { propInfo, ruleOf, CLIENT_LISTS } = require('./properties');
const CHECKS = require('./checks');

// Palette TrackMap : navy / menthe / blanc, neutre pour une remise client
const C = {
  BLACK: '1C1C2E', NAVY: '1C1C2E', MINT: '00A882', MINT_DK: '00775C', MINT_FILL: 'EAF7F2', MINT_FILL2: 'D6F0E6',
  WHITE: 'FFFFFF', LIGHT: 'FAFBFC', GREY_LT: 'EEF0F4', GREY: 'D5D8E0', CODE_BG: 'F4F5F7',
  COM_HEAD: '1C1C2E', COM_FILL: 'F2F3F6', COM_FILL2: 'E8EAF0', DEV_HEAD: '33334F', DEV_FILL: 'FAFBFC', DEV_FILL2: 'F0F1F5',
  CON_HEAD: '00775C', CON_FILL: 'EAF7F2', CON_FILL2: 'D6F0E6', REC_HEAD: '5B5F73', REC_FILL: 'FFFFFF',
  TODO: 'FFF3DF', TODO_FG: '8A5A00', KO: 'FBE3E1', KO_FG: 'A12B1E',
};
const fill = (c) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${c}` } });
const font = (o = {}) => ({ name: 'Arial', size: 9, color: { argb: `FF${o.color || C.BLACK}` }, bold: !!o.bold, italic: !!o.italic });
const mono = { name: 'Courier New', size: 8, color: { argb: `FF${C.BLACK}` } };
const thin = { style: 'thin', color: { argb: `FF${C.GREY}` } };
const sep = { style: 'medium', color: { argb: `FF${C.MINT}` } };
const box = (right = thin, left = thin) => ({ top: thin, bottom: thin, left, right });
const STATUS = ['"A tester,OK,KO,N/A"'];

const TMS = { gtm: 'Google Tag Manager', launch: 'Adobe Launch (Tags)', ca: 'Commander Act' };
const TOOL = { ga4: 'GA4', adobe_appmeasurement: 'Adobe Analytics (AppMeasurement)', adobe_websdk: 'Adobe Web SDK', piano: 'Piano Analytics' };
const TOOL_SHORT = { ga4: 'GA4', adobe_appmeasurement: 'Adobe', adobe_websdk: 'Web SDK', piano: 'Piano' };
const LAYER = { gtm: 'dataLayer', launch: 'Adobe Client Data Layer', ca: 'Commander Act (tC.event)' };
const TODO_AA = 'À ATTRIBUER (grille client)';
const PRIO = { '🔴': 'Critique', '🟡': 'Important', '🟢': 'Secondaire' };

// Couches du dataLayer, dans l'ordre d'envoi
const LAYERS = [
  { id: 'page', short: 'Page & User', title: 'Informations de page et utilisateur',
    note: 'À envoyer au chargement de chaque page (et à chaque changement de route SPA), EN PREMIER : avant tout autre push et avant l\'appel du container.' },
  { id: 'interactions', short: 'Interactions', title: 'Interactions (clics, formulaires, devis, compte, contenus)',
    note: 'À envoyer au moment de l\'interaction, toujours APRÈS le push page.' },
  { id: 'ecommerce', short: 'Ecommerce', title: 'Parcours e-commerce',
    note: 'À envoyer APRÈS le push page. Purger l\'objet ecommerce (ecommerce: null) avant chaque push ecommerce.' },
];
const DL_TAB = '2. DataLayer';
const layerOf = (e) => (e.event === 'page_view' ? 'page' : ECOM.has(e.event) ? 'ecommerce' : 'interactions');

const SECTIONS = [
  ['NAVIGATION', /^(page_view|cta_click|scroll_depth)$/],
  ['CATALOGUE', /^(view_item_list|select_item|view_item|view_promotion|select_promotion)$/],
  ['PANIER', /^(add_to_cart|remove_from_cart|view_cart)$/],
  ['CHECKOUT & ACHAT', /^(begin_checkout|add_shipping_info|add_payment_info|purchase)$/],
  ['DEVIS & SOUSCRIPTION', /^(quote_start|quote_step|quote_complete|select_plan|subscription_complete)$/],
  ['FORMULAIRES & LEADS', /^(form_start|form_step|form_error|generate_lead|callback_request|appointment_request)$/],
  ['RÉSERVATION', /^(select_date)$/],
  ['COMPTE & AUTHENTIFICATION', /^(login|sign_up|claim_start)$/],
  ['RECHERCHE', /^(search|agency_search)$/],
  ['ENGAGEMENT', /^(newsletter_signup|file_download|video_start|article_view|contact_click|outbound_click)$/],
];
const SECTION_ORDER = SECTIONS.map(([s]) => s).concat(['MÉTIER (BRIEF)', 'EVENTS DU SITE CONSERVÉS', 'AUTRES']);
const LABEL = {
  page_view: 'Affichage d\'une page', search: 'Recherche interne', login: 'Connexion', sign_up: 'Création de compte',
  newsletter_signup: 'Inscription newsletter', file_download: 'Téléchargement de fichier', video_start: 'Lecture vidéo',
  view_item_list: 'Vue d\'une liste de produits', select_item: 'Clic produit dans une liste', view_item: 'Vue fiche produit',
  add_to_cart: 'Ajout au panier', remove_from_cart: 'Retrait du panier', view_cart: 'Vue du panier', begin_checkout: 'Début du tunnel de commande',
  add_shipping_info: 'Validation livraison', add_payment_info: 'Validation paiement', purchase: 'Achat confirmé',
  select_date: 'Choix d\'une date', cta_click: 'Clic sur un CTA de conversion', form_start: 'Début de formulaire', form_step: 'Étape de formulaire',
  form_error: 'Erreur de formulaire', generate_lead: 'Envoi de formulaire (lead)', quote_start: 'Début de simulation / devis', quote_step: 'Étape du devis',
  quote_complete: 'Résultat de simulation / devis', select_plan: 'Choix d\'une formule', subscription_complete: 'Souscription confirmée',
  article_view: 'Lecture d\'un article', scroll_depth: 'Profondeur de scroll', view_promotion: 'Vue d\'une promotion', select_promotion: 'Clic sur une promotion',
  contact_click: 'Clic téléphone / e-mail', callback_request: 'Demande de rappel', appointment_request: 'Prise de rendez-vous',
  agency_search: 'Recherche d\'agence', claim_start: 'Début de déclaration de sinistre', outbound_click: 'Clic sortant',
};
const TPL_DESC = {
  home: 'Page d\'accueil', category: 'Pages liste / catégorie / collection', product: 'Fiches produit ou offre', cart: 'Panier',
  checkout: 'Tunnel de commande (adresse, livraison, paiement)', confirmation: 'Confirmation de commande / souscription',
  search_results: 'Résultats de recherche', lead_form: 'Formulaires, devis, simulations', account: 'Espace client (connexion et pages du compte)',
  article: 'Contenus éditoriaux (articles, actualités, guides)', subscription: 'Souscription', other: 'Toutes les autres pages',
};
const PARENT_DESC = { page: 'Objet : informations de la page', user: 'Objet : informations de l\'utilisateur', ecommerce: 'Objet : données e-commerce de l\'event' };
const labelOf = (e) => LABEL[e.event] || e.event.replace(/[_.]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const sectionOf = (e) => (e.siteKept ? 'EVENTS DU SITE CONSERVÉS' : e.custom ? 'MÉTIER (BRIEF)' : (SECTIONS.find(([, rx]) => rx.test(e.event)) || ['AUTRES'])[0]);
const pathOf = (u) => { try { return new URL(u).pathname; } catch (_) { return u; } };

// Event côté outil (zone consultant)
function toolEvent(e, tool, grid) {
  const t = e.tools;
  if (tool === 'ga4') return t.ga4.event;
  if (tool === 'adobe_appmeasurement') {
    const custom = grid && grid.events && grid.events[e.event];
    const evs = custom || (t.adobe_appmeasurement.events && /eventN/.test(t.adobe_appmeasurement.events) ? `eventN ${TODO_AA}` : t.adobe_appmeasurement.events) || 'page view';
    return `${evs} · ${t.adobe_appmeasurement.call}`;
  }
  if (tool === 'adobe_websdk') return t.adobe_websdk.eventType;
  return t.piano.event;
}
// Nom d'une variable dans l'outil, depuis le dictionnaire
function toolParam(key, tool, grid) {
  const i = propInfo(key);
  const item = /^items\[\]\./.test(key);
  if (tool === 'adobe_appmeasurement') return key === 'items[]' || item ? 's.products' : `contextData « ${key} » → ${(grid && grid.vars && grid.vars[key]) || TODO_AA}`;
  if (tool === 'adobe_websdk') { const aa = grid && grid.vars && grid.vars[key]; return `${i.names.xdm}${aa ? ` (${aa})` : ''}`; }
  if (tool === 'piano') return key === 'items[]' ? 'product_* (1 event par produit)' : `${i.names.piano}${i.names.pianoStandard ? '' : ' (custom)'}`;
  return key === 'items[]' ? 'items' : item ? `items[].${i.names.ga4}` : i.names.ga4;
}
// Paramètres attendus côté outil (onglet Recette outil) : items[].x regroupés sous items[]
const toolKeys = (e) => [...new Set((e.params || []).map((x) => (/^items\[\]\./.test(x) ? 'items[]' : x)))];
function tmsRule(e, tms, tool) {
  const trig = ['variant', 'equivalent'].includes(e.existing && e.existing.match) ? e.existing.name : e.event;
  const short = { ga4: 'GA4', adobe_appmeasurement: 'AA', adobe_websdk: 'AEP', piano: 'Piano' }[tool];
  const name = `${e.event} — ${short}`;
  if (tms === 'launch') return `Règle « ${name} »\nÉvénement : ACDL Data Pushed, event = ${trig}\nData elements : ACDL computed state`;
  if (tms === 'ca') return `Tag « ${name} »\nDéclencheur : tC.event.${trig}`;
  return `Tag « ${name} »\nDéclencheur : ${e.event === 'page_view' ? 'All Pages / History Change' : `Événement personnalisé = ${trig}`}\nVariables : DLV (version 2)`;
}

// Lignes d'un event dans l'onglet DL : event, objets parents, puis une ligne par variable (chemin réel dans le push)
function linesOf(e, tool, grid) {
  const isEcom = ECOM.has(e.event);
  const out = [{ path: 'event', key: null, type: 'string', def: '—', rule: `Est égal à '${e.event}'`, ex: e.event, param: '—' }];
  const parents = new Set();
  const parent = (p) => { if (parents.has(p)) return; parents.add(p); out.push({ path: p, key: null, type: 'object', def: 'undefined', rule: PARENT_DESC[p] || `Objet ${p}`, ex: '—', param: '—' }); };
  for (const k of e.params || []) {
    let path;
    if (isEcom) { parent('ecommerce'); path = k === 'items[]' ? 'ecommerce.items' : /^items\[\]\./.test(k) ? `ecommerce.${k}` : `ecommerce.${k}`; }
    else if (k.includes('.') && !/^items\[\]/.test(k)) { parent(k.split('.')[0]); path = k; }
    else path = k === 'items[]' ? 'items' : k;
    const i = varInfo(k);
    out.push({ path, key: k, type: i.type, def: 'undefined', rule: ruleOf(k), ex: i.example, param: toolParam(k, tool, grid), exempt: propInfo(k).exempt ? 'Oui' : 'Non' });
  }
  return out;
}

function header(ws, row, cols, zones) {
  for (const [label, from, to, color] of zones) {
    if (to > from) ws.mergeCells(row, from, row, to);
    const c = ws.getCell(row, from);
    c.value = label; c.fill = fill(color); c.font = font({ color: C.WHITE, bold: true }); c.alignment = { horizontal: 'center', vertical: 'middle' };
  }
  ws.getRow(row).height = 18;
  cols.forEach((label, i) => {
    const c = ws.getCell(row + 1, i + 1);
    const z = zones.find(([, f, t]) => i + 1 >= f && i + 1 <= t);
    c.value = label; c.fill = fill(z ? z[3] : C.NAVY); c.font = font({ color: C.WHITE, bold: true });
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = box();
  });
  ws.getRow(row + 1).height = 30;
}

// Tableau simple : en-tête + lignes alternées, colonne de statut en liste déroulante
function table(wb, name, cols, rows, head, o = {}) {
  const s = wb.addWorksheet(name, { views: [{ showGridLines: false, state: 'frozen', ySplit: 1 }] });
  s.columns = cols.map(([h, w]) => ({ header: h, width: w }));
  s.getRow(1).eachCell((c) => { c.fill = fill(head); c.font = font({ color: C.WHITE, bold: true }); c.alignment = { wrapText: true, vertical: 'middle' }; c.border = box(); });
  s.getRow(1).height = 24;
  rows.forEach((v, i) => {
    const rr = s.addRow(v);
    rr.eachCell({ includeEmpty: true }, (c) => { c.font = font(); c.alignment = { wrapText: true, vertical: 'top' }; c.border = box(); c.fill = fill(i % 2 ? C.LIGHT : C.WHITE); });
    if (o.bold) rr.getCell(o.bold).font = font({ bold: true, color: C.NAVY });
    if (o.status) {
      const st = rr.getCell(o.status); st.value = st.value || 'A tester'; st.fill = fill(C.TODO); st.font = font({ bold: true, color: C.TODO_FG });
      st.dataValidation = { type: 'list', allowBlank: false, formulae: STATUS };
    }
  });
  return s;
}

// Container : code d'appel selon le TMS (ID lu sur le site quand il est unique, sinon à confirmer)
function containerBlocks(plan, tms, pageEvent) {
  const gtmIds = Object.keys((plan.existing && plan.existing.gtm) || {});
  const id = gtmIds.length === 1 ? gtmIds[0] : 'GTM-XXXXXXX';
  const pagePush = pageEvent ? dlPush(pageEvent, tms) : (tms === 'launch' ? 'window.adobeDataLayer = window.adobeDataLayer || [];' : 'window.dataLayer = window.dataLayer || [];');
  const indent = (s, n) => s.split('\n').map((l) => ' '.repeat(n) + l).join('\n');
  if (tms === 'launch') {
    return {
      order: ['Consentement : la CMP se charge et applique le choix avant tout envoi de données analytics.', 'Initialisation de l\'Adobe Client Data Layer et push page & user (onglet 2. DataLayer, bloc Page & User).', 'Code d\'intégration Launch de l\'environnement (Production, Staging ou Development).', 'Pushes d\'interactions et ecommerce (blocs Interactions et Ecommerce de l\'onglet 2. DataLayer), toujours après.'],
      head: `<head>\n  <script>\n${indent(pagePush, 4)}\n  </script>\n  <!-- Adobe Launch : code d'intégration de l'environnement Production -->\n  <script src="https://assets.adobedtm.com/<org>/<property>/launch-<id>.min.js" async></script>\n</head>`,
      body: null,
      envs: [['Production', 'Code d\'intégration Production (Data Collection > Tags > Environnements).'], ['Staging / Recette', 'Code d\'intégration Staging du même écran (fichier distinct de la production).'], ['Development', 'Code d\'intégration Development, pour les environnements de développement.']],
      detected: plan.existing && plan.existing.launch ? 'Launch détecté sur le site' : null,
    };
  }
  if (tms === 'ca') {
    return {
      order: ['Consentement : la CMP se charge et applique le choix avant tout envoi de données analytics.', 'Déclaration des variables de page (tc_vars) avant le container (onglet 2. DataLayer, bloc Page & User).', 'Container Commander Act de l\'environnement.', 'Events d\'interactions et ecommerce via tC.event (blocs Interactions et Ecommerce de l\'onglet 2. DataLayer), toujours après.'],
      head: '<head>\n  <script>\n    var tc_vars = { /* variables de page et utilisateur : onglet 2. DataLayer, bloc Page & User */ };\n  </script>\n  <!-- Container Commander Act : URL fournie dans l\'interface Commander Act -->\n  <script src="<url du container>" async></script>\n</head>',
      body: null,
      envs: [['Production', 'Container de production (URL fournie par Commander Act).'], ['Recette', 'Container de recette ou version de test du même container, selon le paramétrage du compte.']],
      detected: null,
    };
  }
  return {
    order: ['Consentement : aucune balise avant le choix du visiteur (déclencheurs liés à la CMP). Si le Consent Mode est retenu avec le DPO : valeurs par défaut « denied » posées par la CMP (template GTM de la CMP ou gtag(\'consent\', \'default\', …)) avant tout tag.', 'Initialisation du dataLayer et push page & user (onglet 2. DataLayer, bloc Page & User), dans le <head>, au-dessus du container.', 'Snippet GTM le plus haut possible dans le <head>, puis noscript juste après l\'ouverture du <body>.', 'Pushes d\'interactions et ecommerce (blocs Interactions et Ecommerce de l\'onglet 2. DataLayer), toujours après.'],
    head: `<head>\n  <script>\n${indent(pagePush, 4)}\n  </script>\n  <!-- Google Tag Manager -->\n  <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':\n  new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],\n  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=\n  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);\n  })(window,document,'script','dataLayer','${id}');</script>\n  <!-- End Google Tag Manager -->\n</head>`,
    body: `<body>\n  <!-- Google Tag Manager (noscript) -->\n  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${id}"\n  height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>\n  <!-- End Google Tag Manager (noscript) -->`,
    envs: [['Production', `Snippet ci-dessus${id === 'GTM-XXXXXXX' ? ', ID du container à confirmer' : ''}.`], ['Staging / Recette', 'Snippet de l\'environnement de recette fourni par GTM (Admin > Environnements) : même container, avec les paramètres gtm_auth et gtm_preview.']],
    detected: gtmIds.length ? `${gtmIds.length} container(s) GTM vu(s) sur le site : ${gtmIds.join(', ')}${gtmIds.length > 1 ? ' (container principal à confirmer)' : ''}` : null,
  };
}

async function buildXlsx(plan, { tms = 'gtm', tool = 'ga4' } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TrackMap · Metricmind';
  const _add = wb.addWorksheet.bind(wb);
  wb.addWorksheet = (name, o = {}) => {
    const w = _add(name, { ...o, pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
    w.headerFooter = { oddFooter: '&LMetricmind&R&P / &N' };
    return w;
  };
  const grid = plan.adobeGrid || null;
  const piano = tool === 'piano';
  const ctx = plan.context || {};
  const title = plan.project || (plan.url ? new URL(plan.url).hostname.replace(/^www\./, '') : 'Projet');
  // Plan cible = ce que le consultant a gardé ou ajouté (règle partagée avec l'interface : core/decisions.js)
  const D = require('./decisions');
  const its = D.items(plan);
  const inPlan = its.filter((it) => D.placeOf(it, plan) === 'plan');
  const kept = inPlan.filter((it) => it.kind === 'site').map((it) => {
    const x = it.x;
    const e = { event: x.name, priority: '🟢', status: (x.sentOn || []).length ? 'observed' : 'proposed', seenOn: x.sentOn || [], trigger: `Event existant « ${x.name} » (${x.categoryLabel || 'site'})`, params: [] };
    return { ...e, siteKept: true, existing: { match: 'exact', name: x.name }, tools: translate(e) };
  });
  const evs = [...inPlan.filter((it) => it.kind === 'rec').map((it) => D.effectiveEvent(it)), ...kept];
  const outItems = its.filter((it) => D.placeOf(it, plan) === 'out');
  const skipped = its.filter((it) => D.placeOf(it, plan) === 'opportunity');
  const date = new Date(plan.generatedAt || Date.now()).toLocaleDateString('fr-FR');
  const shopify = (plan.stack && plan.stack.platform || []).some((p) => /shopify/i.test(p));
  const checks = CHECKS.run(evs, { tool, grid });

  // Gabarits de page : types vus pendant l'analyse (ou fournis par le brief)
  const typeOfPath = {};
  (plan.pages || []).forEach((p) => { if (p.type) typeOfPath[pathOf(p.url || p.title || '')] = p.type; });
  const tpls = [...new Set((plan.pages || []).map((p) => p.type).filter(Boolean))];
  const noTpl = !tpls.length;
  if (noTpl) tpls.push('toutes pages');
  const tplsOf = (e) => {
    if (noTpl || e.event === 'page_view') return new Set(tpls);
    return new Set((e.seenOn || []).map((s) => typeOfPath[pathOf(s)]).filter(Boolean));
  };
  const usage = new Map();
  evs.forEach((e) => (e.params || []).forEach((v) => { if (!usage.has(v)) usage.set(v, []); usage.get(v).push(e.event); }));
  const RECETTE_TOOL = `Recette ${TOOL_SHORT[tool]}`;

  // ---------- Sommaire & consignes ----------
  const a = wb.addWorksheet('Sommaire & consignes', { views: [{ showGridLines: false }] });
  a.columns = [{ width: 32 }, { width: 110 }];
  let r = 1;
  const line = (k, v, o = {}) => {
    const ck = a.getCell(r, 1), cv = a.getCell(r, 2);
    ck.value = k; cv.value = v;
    ck.font = font({ bold: true, color: o.head ? C.WHITE : (o.color || C.BLACK) }); cv.font = font({ color: o.head ? C.WHITE : (o.todo ? C.TODO_FG : C.BLACK), bold: o.head, italic: o.todo });
    if (o.head) { ck.fill = fill(C.MINT); cv.fill = fill(C.MINT); } else { ck.fill = fill(o.bg || C.MINT_FILL); if (o.todo) cv.fill = fill(C.TODO); }
    cv.alignment = { wrapText: true, vertical: 'top' }; ck.alignment = { vertical: 'top', wrapText: true };
    r++;
  };
  const todo = (v) => (v ? [v, {}] : ['À compléter', { todo: true }]);
  a.mergeCells(r, 1, r, 2);
  Object.assign(a.getCell(r, 1), { value: `Plan de marquage — ${title}`, font: { name: 'Arial', size: 16, bold: true, color: { argb: `FF${C.NAVY}` } } });
  a.getRow(r).height = 28; r++;
  a.getCell(r, 1).value = `Version ${ctx.version || '0.1'} · ${date} · ${plan.source === 'brief' ? 'établi à partir du brief et des maquettes' : 'établi à partir de l\'analyse du site'} — à relire avant diffusion`;
  a.getCell(r, 1).font = font({ italic: true, color: C.MINT_DK }); r += 2;
  line('CONTEXTE', '', { head: true });
  line('Projet', ctx.project || `Plan de marquage ${title}`);
  line('Date', date);
  line('Outil de Tag Management', TMS[tms]);
  line('Couche de données', LAYER[tms]);
  line('Outil de mesure', TOOL[tool]);
  line('Consultant(s)', ...todo(ctx.consultants));
  line('Destinataire(s)', ...todo(ctx.recipients));
  r++;
  line('SCOPE D\'IMPLÉMENTATION', '', { head: true });
  line('Production', ...todo(plan.url));
  line('Recette (UAT)', ...todo(ctx.uat));
  line('Plateforme', (plan.stack && plan.stack.platform || []).join(', ') || 'À préciser');
  line('CMP', (plan.consent && plan.consent.cmp) || 'À préciser');
  const VERT = { ecommerce: 'E-commerce', insurance: 'Assurance / banque', lead_gen: 'Génération de leads', subscription: 'Abonnement / souscription', booking: 'Réservation', content: 'Contenu / marque / information' };
  const vt = plan.vertical || {};
  line('Secteur', `${VERT[vt.primary] || vt.primary || 'À préciser'}${(vt.secondary || []).length ? ` (aussi : ${vt.secondary.map((x) => VERT[x] || x).join(', ')})` : ''}`);
  if (tool === 'adobe_appmeasurement' || tool === 'adobe_websdk') line('Grille Adobe', grid ? `Grille client chargée${grid.source ? ` (${grid.source})` : ''} : ${Object.keys(grid.vars || {}).length} variable(s), ${Object.keys(grid.events || {}).length} event(s).` : `Aucune grille client : eVar / prop / events custom indiqués « ${TODO_AA} ».`);
  r++;
  const layerBlocks = LAYERS.filter((L) => evs.some((e) => layerOf(e) === L.id));
  line('SOMMAIRE', 'Les spécifications sont décrites dans les onglets suivants :', { head: true });
  line('1. Container', `Appel du ${TMS[tms]} et ordre d'initialisation de la couche de données.`);
  line(DL_TAB, `Spécifications de la couche de données, une ligne par variable, en ${layerBlocks.length} bloc(s) dans l'ordre d'envoi : ${layerBlocks.map((L, i) => `${i + 1}. ${L.short}`).join(' · ')}.`);
  line('Page mapping', 'Pour chaque page : page.type, page.name et events attendus, avec recette. Gabarits attendus non vus à compléter avec le client.');
  if ([...usage.keys()].some((k) => CLIENT_LISTS.has(k))) line('Listes de valeurs', 'Listes métier propres au client (nom de formulaire, produit, type de lead…) : à compléter avec lui, avec recette. Les listes techniques sont écrites dans la règle de valeur.');
  line(RECETTE_TOOL, `Recette côté ${TOOL[tool]} : event et paramètres reçus par l'outil.`);
  line('Synthèse recette', 'Calculée automatiquement à partir des statuts saisis dans l\'onglet 2. DataLayer et dans l\'onglet Recette outil.');
  r++;
  line('CONSIGNES', '', { head: true });
  line('Ordre des pushes', '1. Page & User au chargement, avant l\'appel du container. 2. Interactions. 3. Ecommerce (purge ecommerce: null avant chaque push).');
  line('Valeurs dynamiques', 'Les valeurs décrites dans « Règle de valeur » sont dynamiques : elles doivent être calculées par la page, jamais saisies en dur. La colonne Exemple sert d\'illustration.');
  line('Chaînes de caractères', 'En minuscules, sauf identifiants, codes ISO (EUR) et URLs.');
  line('Valeur par défaut', 'undefined sans guillemets quand la valeur n\'existe pas sur la page. Jamais "" ni "undefined" entre guillemets.');
  line('Nombres', 'Sans guillemets, séparateur décimal point (49.90).');
  line('Données personnelles', 'Aucune donnée personnelle dans la couche de données (e-mail, téléphone, nom, adresse). Identifiant client haché SHA-256 côté serveur uniquement.');
  line('Recette', 'Colonnes RECETTE de l\'onglet 2. DataLayer : un statut par gabarit (A tester / OK / KO / N/A). Case vide = event non attendu sur ce gabarit. Commentaire libre en fin de ligne.');
  r++;
  line('LECTURE DE L\'ONGLET 2. DATALAYER', '', { head: true });
  line('Zone COMMUN', 'Priorité, interaction et déclencheur : à valider avec le métier.');
  line('Zone DEV', `Event, code ${LAYER[tms]} et variables à implémenter (une ligne par variable, avec type, valeur par défaut et règle de valeur).`);
  line('Zone CONSULTANT', `Correspondance ${TOOL[tool]}, règle ${TMS[tms]} et arbitrage (ce qui existe déjà sur le site).`);
  line('Zone RECETTE', 'Un statut par gabarit de page et par variable.');
  if (shopify || tool === 'adobe_appmeasurement' || piano) {
    r++; line('CONVENTIONS OUTIL', '', { head: true });
    if (shopify) line('Shopify', 'Prix en centimes : diviser par 100.0. Checkout : Web Pixels API (Standard) ; cross-domain checkout.shopify.com.');
    if (tool === 'adobe_appmeasurement') line('Adobe', 'Numéros eVar / prop / event à caler sur la grille existante du client : ne jamais modifier une grille en production sans validation.');
    if (piano) line('Piano', 'Colonne « Exemption (candidat) » : variables qui pourraient être collectées en mode exempté. À confirmer avec la liste d\'exemption Piano et le DPO.');
  }
  r++;
  line('POINTS D\'ATTENTION', '', { head: true });
  line('Consentement', tool === 'ga4' ? 'Aucun envoi avant consentement (déclencheurs liés à la CMP). Si le Consent Mode v2 est retenu avec le DPO : 4 signaux (analytics_storage, ad_storage, ad_user_data, ad_personalization), valeurs par défaut « denied » avant tout tag.' : 'Aucun envoi avant consentement analytics (opt-in via la CMP), sauf exemption validée par le DPO.');
  line('Conversions', 'Achat / souscription : doubler côté serveur pour fiabiliser le chiffre d\'affaires.');
  r++; line('CONTRÔLES AVANT DIFFUSION', checks.length ? `${checks.filter((c) => c.level === 'bloquant').length} bloquant(s) · ${checks.filter((c) => c.level === 'à corriger').length} à corriger · ${checks.filter((c) => c.level === 'info').length} info(s)` : 'Aucun écart détecté', { head: true });
  checks.forEach((c) => line(`${c.level === 'bloquant' ? 'BLOQUANT' : c.level === 'à corriger' ? 'À CORRIGER' : 'INFO'} · ${c.subject}`, c.message, { bg: c.level === 'bloquant' ? C.KO : c.level === 'à corriger' ? C.TODO : C.MINT_FILL, color: c.level === 'bloquant' ? C.KO_FG : C.BLACK }));
  r++; line('PÉRIMÈTRE DU PLAN', '', { head: true });
  line('Dans le plan', `${evs.length} event(s) : déjà collectés à garder ou harmoniser, et events à créer.`);
  if (outItems.length) line('Écartés', `${outItems.length} event(s) écartés : ${outItems.map((it) => { const dd = D.decisionOf(it, plan); return `${it.kind === 'site' ? it.x.name : it.e.event}${dd.reason ? ` (${D.OUT_REASONS[dd.reason]})` : ''}`; }).slice(0, 20).join(', ')}`);
  const linked = its.filter((it) => it.kind === 'rec' && it.link && D.placeOf(it, plan) === 'plan');
  if (linked.length) line('Rapprochements', linked.map((it) => `${it.link.name} = ${it.e.event}${it.link.rename ? ' (à renommer)' : ' (nom conservé)'}`).join(' · '));
  if (skipped.length) line('Non retenus', `${skipped.length} event(s) recommandés non ajoutés : ${skipped.map((it) => it.e.event).join(', ')}`);
  if ((plan.kpis || []).length) {
    r++; line('KPIs DU BRIEF', '', { head: true });
    plan.kpis.forEach((k) => line(k.name, `${k.description ? `${k.description}\n` : ''}Events : ${(k.events || []).join(', ') || '—'}`));
  }
  if ((plan.openQuestions || []).length) {
    r++; line('QUESTIONS AU CLIENT', '', { head: true });
    plan.openQuestions.forEach((q, i) => line(`Q${i + 1}`, q));
  }
  if ((plan.limits || []).length) {
    r++; line('LIMITES', '', { head: true });
    plan.limits.forEach((l, i) => line(`L${i + 1}`, l));
  }

  // ---------- 1. Container ----------
  const cb = containerBlocks(plan, tms, evs.find((e) => e.event === 'page_view'));
  const ct = wb.addWorksheet('1. Container', { views: [{ showGridLines: false }] });
  ct.columns = [{ width: 30 }, { width: 110 }];
  let cr = 1;
  const cline = (k, v, o = {}) => {
    const ck = ct.getCell(cr, 1), cv = ct.getCell(cr, 2);
    ck.value = k; cv.value = v;
    ck.font = font({ bold: true, color: o.head ? C.WHITE : C.BLACK }); cv.font = o.code ? mono : font({ color: o.head ? C.WHITE : C.BLACK, bold: o.head });
    ck.fill = fill(o.head ? C.MINT : C.MINT_FILL); if (o.head) cv.fill = fill(C.MINT); if (o.code) cv.fill = fill(C.CODE_BG);
    ck.alignment = { vertical: 'top', wrapText: true }; cv.alignment = { vertical: 'top', wrapText: true };
    if (o.code) ct.getRow(cr).height = Math.max(15, String(v).split('\n').length * 11.5);
    cr++;
  };
  ct.mergeCells(cr, 1, cr, 2);
  Object.assign(ct.getCell(cr, 1), { value: `Implémentation du ${TMS[tms]} et de la couche de données`, font: { name: 'Arial', size: 14, bold: true, color: { argb: `FF${C.NAVY}` } } });
  ct.getRow(cr).height = 24; cr += 2;
  cline('COUCHE DE DONNÉES', '', { head: true });
  cline(LAYER[tms], tms === 'ca' ? 'Variables de page déclarées dans tc_vars, events envoyés par tC.event : le TMS les lit pour alimenter les tags.' : `Tableau d'objets JavaScript (${tms === 'launch' ? 'window.adobeDataLayer' : 'window.dataLayer'}) dans lequel la page pousse les informations de page, d'utilisateur et d'interaction. Le TMS les lit pour alimenter les tags. Il doit exister avant l'appel du container.`);
  cr++;
  cline('ORDRE D\'APPEL', '', { head: true });
  cb.order.forEach((o, i) => cline(`Étape ${i + 1}`, o));
  cr++;
  cline('CODE À PLACER', '', { head: true });
  cline('Dans le <head>', cb.head, { code: true });
  if (cb.body) cline('Juste après <body>', cb.body, { code: true });
  cr++;
  cline('ENVIRONNEMENTS', '', { head: true });
  cb.envs.forEach(([k, v]) => cline(k, v));
  if (cb.detected) cline('Vu sur le site', cb.detected);

  // ---------- 2. DataLayer (un seul onglet, un bloc par couche) ----------
  const COLS = ['#', 'Priorité', 'Interaction', 'Déclencheur', 'Event', 'Code à implémenter', 'Variable', 'Type', 'Valeur par défaut', 'Règle de valeur', 'Exemple',
    `Event ${TOOL[tool]}`, `Paramètre ${TOOL[tool]}`, `Règle ${TMS[tms]}`, 'Arbitrage'];
  const W = [5, 11, 24, 30, 20, 58, 26, 8, 10, 40, 18, 22, 28, 32, 32];
  if (piano) { COLS.push('Exemption (candidat)'); W.push(12); }
  const recStart = COLS.length + 1;
  tpls.forEach((t) => { COLS.push(t); W.push(11); });
  COLS.push('Commentaires recette'); W.push(32);
  const recEnd = recStart + tpls.length - 1;
  const MERGED = new Set([1, 2, 3, 4, 5, 6, 12, 14, 15]);
  const consEnd = recStart - 1;
  const zones = [['COMMUN', 1, 4, C.COM_HEAD], ['DEV', 5, 11, C.DEV_HEAD], ['CONSULTANT ANALYTICS', 12, consEnd, C.CON_HEAD], ['RECETTE PAR GABARIT', recStart, COLS.length, C.REC_HEAD]];
  const recap = []; let n = 0;
  const ws = wb.addWorksheet(DL_TAB, { views: [{ showGridLines: false, state: 'frozen', ySplit: 4, xSplit: 3 }] });
  ws.columns = W.map((w) => ({ width: w }));
  ws.mergeCells(1, 1, 1, 10);
  Object.assign(ws.getCell(1, 1), { value: `${LAYER[tms]} : spécifications`, font: { name: 'Arial', size: 13, bold: true, color: { argb: `FF${C.NAVY}` } } });
  ws.getRow(1).height = 22;
  ws.mergeCells(2, 1, 2, 10);
  Object.assign(ws.getCell(2, 1), { value: 'Ordre d\'envoi : 1. Page & User au chargement, avant le container · 2. Interactions · 3. Ecommerce (purge ecommerce: null avant chaque push).', font: font({ italic: true, color: C.MINT_DK }), alignment: { wrapText: true, vertical: 'top' } });
  ws.getRow(2).height = 26;
  header(ws, 3, COLS, zones);
  let row = 5; let li = 0;
  for (const L of LAYERS) {
    const list = evs.filter((e) => layerOf(e) === L.id);
    if (!list.length) continue;
    li++;
    ws.mergeCells(row, 1, row, COLS.length);
    Object.assign(ws.getCell(row, 1), { value: `${li}. ${L.title.toUpperCase()} — ${L.note}`, fill: fill(C.NAVY), font: font({ color: C.WHITE, bold: true }), alignment: { vertical: 'middle' } });
    ws.getRow(row).height = 22; row++;
    const secs = SECTION_ORDER.filter((s) => list.some((e) => sectionOf(e) === s));
    for (const sec of secs) {
      if (secs.length > 1) {
        ws.mergeCells(row, 1, row, COLS.length);
        Object.assign(ws.getCell(row, 1), { value: sec, fill: fill(C.MINT), font: font({ color: C.WHITE, bold: true }) });
        ws.getRow(row).height = 18; row++;
      }
      for (const e of list.filter((x) => sectionOf(x) === sec)) {
        n++;
        const lines = linesOf(e, tool, grid);
        const script = dlPush(e, tms);
        const on = tplsOf(e);
        const start = row; const end = row + lines.length - 1;
        const arb = e.siteKept ? e.trigger : D.arbitrage({ kind: 'rec', e });
        lines.forEach((ln, k) => {
          const alt = k % 2;
          const cells = [n, PRIO[e.priority] || '', labelOf(e), e.trigger, e.event, script, ln.path, ln.type, ln.def, ln.rule, ln.ex,
            toolEvent(e, tool, grid), ln.param, tmsRule(e, tms, tool), arb];
          if (piano) cells.push(ln.key ? ln.exempt : '');
          tpls.forEach((t) => cells.push(on.has(t) ? 'A tester' : null));
          cells.push(k === 0 && !on.size ? 'Page non vue pendant l\'analyse : gabarits à préciser' : null);
          cells.forEach((val, i) => {
            const ci = i + 1;
            const c = ws.getCell(row, ci);
            if (k === 0 || !MERGED.has(ci)) c.value = val;
            const zone = ci <= 4 ? 'com' : ci <= 11 ? 'dev' : ci <= consEnd ? 'con' : 'rec';
            c.fill = fill(zone === 'com' ? (alt ? C.COM_FILL2 : C.COM_FILL) : zone === 'dev' ? (ci === 5 ? C.GREY_LT : alt ? C.DEV_FILL2 : C.DEV_FILL) : zone === 'con' ? (alt ? C.CON_FILL2 : C.CON_FILL) : C.REC_FILL);
            if (ci === 6) c.fill = fill(C.CODE_BG);
            c.font = ci === 6 ? mono : ci === 8 ? font({ italic: true, color: C.MINT_DK }) : ci === 1 ? font({ bold: true, color: C.NAVY }) : font({ bold: ci === 5 || ci === 12 || (ci === 7 && !ln.key) });
            c.alignment = { wrapText: true, vertical: 'top', horizontal: zone === 'rec' && ci <= recEnd ? 'center' : undefined };
            c.border = box(ci === 4 || ci === 11 || ci === consEnd ? sep : thin, thin);
            if (ci >= recStart && ci <= recEnd) {
              c.dataValidation = { type: 'list', allowBlank: true, formulae: STATUS };
              if (val) { c.fill = fill(C.TODO); c.font = font({ bold: true, color: C.TODO_FG }); }
            }
          });
          row++;
        });
        if (end > start) MERGED.forEach((ci) => ws.mergeCells(start, ci, end, ci));
        // Hauteur : assez pour la règle de valeur de chaque ligne, et pour le code sur l'ensemble du bloc
        const wrap = (t, w) => String(t || '').split('\n').reduce((s0, l) => s0 + Math.max(1, Math.ceil(l.length / w)), 0);
        const hs = lines.map((ln) => Math.max(15, Math.max(wrap(ln.rule, 46), wrap(ln.param, 30), wrap(ln.path, 28)) * 11.5 + 3));
        const need = script.split('\n').length * 11.5 + 4;
        const sum = hs.reduce((x, y) => x + y, 0);
        if (sum < need) { const add = (need - sum) / hs.length; hs.forEach((h, k) => { hs[k] = h + add; }); }
        hs.forEach((h, k) => { ws.getRow(start + k).height = Math.ceil(h); });
        recap.push({ n, label: labelOf(e), event: e.event, tab: DL_TAB, block: L.short, start, end, e });
      }
    }
  }
  // Statuts de recette : couleur selon la valeur saisie
  ws.addConditionalFormatting({ ref: `${ws.getColumn(recStart).letter}5:${ws.getColumn(recEnd).letter}${row}`, rules: [
    { type: 'cellIs', operator: 'equal', formulae: ['"OK"'], style: { fill: fill(C.CON_FILL2), font: { color: { argb: `FF${C.MINT_DK}` }, bold: true } } },
    { type: 'cellIs', operator: 'equal', formulae: ['"KO"'], style: { fill: fill(C.KO), font: { color: { argb: `FF${C.KO_FG}` }, bold: true } } },
    { type: 'cellIs', operator: 'equal', formulae: ['"N/A"'], style: { fill: fill(C.GREY_LT), font: { color: { argb: 'FF8A8FA0' } } } },
  ] });

  // ---------- Page mapping : quelle valeur de page sur quelle page ----------
  const pmRows = [];
  const seenPaths = new Map();
  (plan.pages || []).forEach((p) => { const pa = pathOf(p.url || ''); if (pa && !seenPaths.has(pa)) seenPaths.set(pa, p); });
  const nameOf = (pa) => { const seg = pa.split('/').filter(Boolean); return seg.length ? seg.slice(-2).join('::').toLowerCase() : 'home'; };
  const evOnPath = (pa) => evs.filter((e) => e.event === 'page_view' || (e.seenOn || []).some((x) => pathOf(x) === pa)).map((e) => e.event);
  [...seenPaths.entries()].sort((x, y) => String(x[1].type).localeCompare(String(y[1].type)) || x[0].localeCompare(y[0])).forEach(([pa, p]) => {
    pmRows.push([pa, p.title || '', p.type || 'other', nameOf(pa), evOnPath(pa).join(', '), 'A tester', '']);
  });
  // Gabarits attendus pour le secteur mais pas vus pendant l'analyse
  const EXPECTED = {
    ecommerce: ['home', 'category', 'product', 'search_results', 'cart', 'checkout', 'confirmation', 'account'],
    insurance: ['home', 'product', 'lead_form', 'confirmation', 'account', 'article', 'search_results'],
    lead_gen: ['home', 'product', 'lead_form', 'confirmation', 'article'],
    subscription: ['home', 'product', 'lead_form', 'checkout', 'confirmation', 'account'],
    booking: ['home', 'category', 'product', 'checkout', 'confirmation', 'account'],
    content: ['home', 'category', 'article', 'search_results'],
  };
  const seenT = new Set([...seenPaths.values()].map((p) => p.type));
  const missingT = [...(EXPECTED[(plan.vertical || {}).primary] || EXPECTED.content), 'other'].filter((t) => !seenT.has(t));
  missingT.forEach((t) => pmRows.push(['À compléter avec le client', TPL_DESC[t] || '', t, '', t === 'other' ? 'page_view' : '', 'A tester', '']));
  const pm = table(wb, 'Page mapping', [['Page path (document.location.pathname)', 58], ['Titre de la page / gabarit', 40], ['page.type', 14], ['page.name (proposition à valider)', 36], ['Events attendus', 46], ['Recette', 11], ['Commentaires recette', 36]], pmRows, C.DEV_HEAD, { status: 6 });
  pmRows.forEach((v, k) => {
    pm.getCell(k + 2, 3).font = font({ bold: true, color: C.NAVY });
    if (/^À compléter/.test(v[0])) { const c = pm.getCell(k + 2, 1); c.fill = fill(C.TODO); c.font = font({ italic: true, color: C.TODO_FG }); }
  });
  pm.getCell(pmRows.length + 3, 1).value = 'page.name proposé à partir des deux derniers segments du chemin : convention à valider avec le client (ex. univers::rubrique::page). Gabarits « À compléter » : attendus pour le secteur, non vus pendant l\'analyse.';
  pm.getCell(pmRows.length + 3, 1).font = font({ italic: true, color: C.MINT_DK });

  // ---------- Listes de valeurs : listes métier propres au client ----------
  const valRows = [];
  [...usage.keys()].filter((k) => CLIENT_LISTS.has(k)).forEach((k) => {
    const i = propInfo(k);
    const desc = i.desc.replace(/ \(liste à valider avec le client\)/, '');
    if (k === 'item_list_name') valRows.push([k, 'À compléter avec le client', 'Format template.liste (ex. product_page.similar_products, product_list.collection)', '', 'A tester', '']);
    else if (i.values.length) i.values.forEach((v, n0) => valRows.push([k, v, n0 === 0 ? `${desc}. Valeurs proposées, à valider avec le client` : '', '', 'A tester', '']));
    else valRows.push([k, 'À compléter avec le client', desc, '', 'A tester', '']);
  });
  if (valRows.length) {
    const lv = table(wb, 'Listes de valeurs', [['Variable', 24], ['Valeur', 28], ['Description', 50], ['Exemple d\'URL / écran', 40], ['Recette', 11], ['Commentaires recette', 36]], valRows, C.DEV_HEAD, { bold: 1, status: 5 });
    valRows.forEach((v, k) => { if (/^À compléter/.test(v[1])) { const c = lv.getCell(k + 2, 2); c.fill = fill(C.TODO); c.font = font({ italic: true, color: C.TODO_FG }); } });
  }

  // ---------- Recette outil ----------
  const recTool = [];
  recap.forEach(({ n: num, label, e }) => {
    const ps = toolKeys(e).map((k) => toolParam(k, tool, grid));
    (ps.length ? ps : ['(event seul)']).forEach((p) => recTool.push([num, label, toolEvent(e, tool, grid), tmsRule(e, tms, tool).split('\n')[0], p]));
  });
  const s5 = table(wb, RECETTE_TOOL, [['#', 6], ['Interaction', 30], [`Event ${TOOL[tool]}`, 24], [`Règle / tag ${TMS[tms]}`, 30], ['Paramètre attendu', 34], ['Valeur reçue', 22], ['Statut', 11], ['Env', 10], ['Date test', 12], ['Commentaires recette', 34]],
    recTool.map((v) => [...v, '', 'A tester', 'Recette', '', '']), C.CON_HEAD, { status: 7 });
  const tool1 = { ga4: 'GA4 DebugView + Tag Assistant', adobe_appmeasurement: 'Adobe Experience Platform Debugger', adobe_websdk: 'Adobe Experience Platform Debugger / Assurance', piano: 'Piano Analytics Tag Inspector' }[tool];
  s5.getCell(`A${recTool.length + 3}`).value = `Outil de référence : ${tool1}`; s5.getCell(`A${recTool.length + 3}`).font = font({ italic: true, color: C.MINT_DK });

  // ---------- Synthèse recette (formules) ----------
  const sy = wb.addWorksheet('Synthèse recette', { views: [{ showGridLines: false, state: 'frozen', ySplit: 2, xSplit: 3 }] });
  sy.columns = [5, 30, 24, 18, 11, 7, 7, 7, 12, 11, 7, 7, 7, 12].map((w) => ({ width: w }));
  header(sy, 1, ['#', 'Interaction', 'Event', 'Bloc', 'Attendus', 'OK', 'KO', 'N/A', 'Couverture', 'Attendus', 'OK', 'KO', 'N/A', 'Couverture'],
    [['EVENT', 1, 4, C.COM_HEAD], [`RECETTE ${LAYER[tms].toUpperCase()} (PAR GABARIT)`, 5, 9, C.DEV_HEAD], [`RECETTE ${TOOL[tool].toUpperCase()}`, 10, 14, C.CON_HEAD]]);
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  const colL = (i) => sy.getColumn(i).letter;
  const recL0 = (ws0) => ws0; // lisibilité
  recap.forEach((x, i) => {
    const rr = i + 3;
    const wsRef = wb.getWorksheet(x.tab);
    const rng = `${q(x.tab)}!$${recL0(wsRef.getColumn(recStart).letter)}$${x.start}:$${wsRef.getColumn(recEnd).letter}$${x.end}`;
    [x.n, x.label, x.event, x.block].forEach((v, ci) => { sy.getCell(rr, ci + 1).value = v; });
    const dl = [`COUNTA(${rng})`, `COUNTIF(${rng},"OK")`, `COUNTIF(${rng},"KO")`, `COUNTIF(${rng},"N/A")`, `IFERROR(F${rr}/(E${rr}-H${rr}),0)`];
    const A = `${q(RECETTE_TOOL)}!$A:$A`; const St = `${q(RECETTE_TOOL)}!$G:$G`;
    const tl = [`COUNTIF(${A},$A${rr})`, `COUNTIFS(${A},$A${rr},${St},"OK")`, `COUNTIFS(${A},$A${rr},${St},"KO")`, `COUNTIFS(${A},$A${rr},${St},"N/A")`, `IFERROR(K${rr}/(J${rr}-M${rr}),0)`];
    [...dl, ...tl].forEach((f, k) => { const c = sy.getCell(rr, 5 + k); c.value = { formula: f }; if (k === 4 || k === 9) c.numFmt = '0%'; });
    for (let ci = 1; ci <= 14; ci++) { const c = sy.getCell(rr, ci); c.font = font({ bold: ci === 1 || ci === 9 || ci === 14 }); c.border = box(); c.fill = fill(i % 2 ? C.LIGHT : C.WHITE); c.alignment = { vertical: 'top', horizontal: ci > 4 ? 'center' : 'left', wrapText: true }; }
  });
  const tr = recap.length + 3;
  sy.getCell(tr, 2).value = 'TOTAL';
  ['E', 'F', 'G', 'H', 'J', 'K', 'L', 'M'].forEach((L) => { sy.getCell(`${L}${tr}`).value = { formula: `SUM(${L}3:${L}${tr - 1})` }; });
  sy.getCell(`I${tr}`).value = { formula: `IFERROR(F${tr}/(E${tr}-H${tr}),0)` }; sy.getCell(`I${tr}`).numFmt = '0%';
  sy.getCell(`N${tr}`).value = { formula: `IFERROR(K${tr}/(J${tr}-M${tr}),0)` }; sy.getCell(`N${tr}`).numFmt = '0%';
  for (let ci = 1; ci <= 14; ci++) { const c = sy.getCell(tr, ci); c.font = font({ bold: true, color: C.WHITE }); c.fill = fill(C.MINT); c.border = box(); c.alignment = { horizontal: ci > 4 ? 'center' : 'left' }; }
  [['I', 'F', 'G'], ['N', 'K', 'L']].forEach(([L, ok, ko]) => {
    sy.addConditionalFormatting({ ref: `${L}3:${L}${tr - 1}`, rules: [
      { type: 'expression', formulae: [`AND(${ok}3=0,${ko}3=0)`], stopIfTrue: true, style: { fill: fill(C.GREY_LT), font: { color: { argb: 'FF8A8FA0' } } } },
      { type: 'cellIs', operator: 'lessThan', formulae: ['0.5'], style: { fill: fill(C.KO), font: { color: { argb: `FF${C.KO_FG}` }, bold: true } } },
      { type: 'cellIs', operator: 'lessThan', formulae: ['1'], style: { fill: fill(C.TODO), font: { color: { argb: `FF${C.TODO_FG}` }, bold: true } } },
      { type: 'cellIs', operator: 'equal', formulae: ['1'], style: { fill: fill(C.CON_FILL2), font: { color: { argb: `FF${C.MINT_DK}` }, bold: true } } },
    ] });
  });
  sy.getCell(tr + 2, 2).value = 'Calculé depuis les statuts saisis dans l\'onglet 2. DataLayer (un statut par gabarit et par variable) et dans l\'onglet Recette outil. Couverture = OK / (attendus − N/A). Ne pas saisir ici.';
  sy.getCell(tr + 2, 2).font = font({ italic: true, color: C.MINT_DK });

  // Filet de sécurité : aucun emoji dans le classeur (textes venant du plan, de la bibliothèque, du brief)
  const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]️?/gu;
  wb.eachSheet((sh) => sh.eachRow({ includeEmpty: false }, (rw) => rw.eachCell({ includeEmpty: false }, (c) => {
    if (typeof c.value === 'string' && EMOJI.test(c.value)) { EMOJI.lastIndex = 0; c.value = c.value.replace(EMOJI, '').replace(/ {2,}/g, ' ').trim(); }
    EMOJI.lastIndex = 0;
  })));

  return wb.xlsx.writeBuffer();
}

module.exports = { buildXlsx };
