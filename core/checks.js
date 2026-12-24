// checks.js — Contrôles de cohérence du plan avant export (règles déterministes, expliquées)
// Entrée : events du plan cible (tels qu'exportés) + outil + grille Adobe éventuelle.
// Sortie : [{ level: 'bloquant' | 'à corriger' | 'info', subject, message }] — repris dans l'Avant-propos.

const { propInfo, PII } = require('./properties');

const SNAKE = /^[a-z][a-z0-9_]*$/;
const PIANO_EVENT = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;
const NEEDS_ID = new Set(['purchase', 'subscription_complete']);
const CONVERSIONS = new Set(['purchase', 'subscription_complete', 'generate_lead', 'callback_request', 'sign_up']);

function run(evs, { tool = 'ga4', grid = null } = {}) {
  const out = [];
  const add = (level, subject, message) => out.push({ level, subject, message });
  const adobe = tool === 'adobe_appmeasurement' || tool === 'adobe_websdk';
  const unknown = new Set();
  const noGrid = new Set();
  const noGridEvents = [];
  const notSnake = [];
  const names = [];

  for (const e of evs) {
    const params = e.params || [];
    const name = e.existing && ['variant', 'equivalent'].includes(e.existing.match) && e.existing.keepName ? e.existing.name : e.event;
    names.push(name);
    // Piano : la notation pointée (click.action, av.play) est le format natif de l'outil, pas une erreur
    if (!SNAKE.test(name) && !(tool === 'piano' && PIANO_EVENT.test(name))) notSnake.push(name);
    if (NEEDS_ID.has(e.event) && !params.includes('transaction_id')) add('bloquant', e.event, 'Conversion sans transaction_id : dédoublonnage impossible.');
    if (CONVERSIONS.has(e.event) && !params.some((p) => ['value', 'transaction_id', 'lead_type', 'form_name', 'method'].includes(p))) add('à corriger', e.event, 'Conversion sans variable qui la qualifie (value, lead_type, form_name…).');
    for (const p of params) {
      if (PII.test(p)) add('bloquant', `${e.event} · ${p}`, 'Donnée personnelle dans la couche de données : interdit (email, téléphone, nom, adresse…).');
      const info = propInfo(p);
      if (!info.known) unknown.add(p);
      if (info.sensitive === 'hash') add('info', p, 'Identifiant à hacher SHA-256 côté serveur avant le push.');
      if (adobe && info.type !== 'array' && !/^items\[\]\./.test(p) && !(grid && grid.vars && grid.vars[p])) noGrid.add(p);
    }
    if (adobe && grid && grid.events && !['view_item', 'add_to_cart', 'remove_from_cart', 'view_cart', 'begin_checkout', 'purchase', 'page_view'].includes(e.event) && !grid.events[e.event]) {
      noGridEvents.push(e.existing && e.existing.keepName ? e.existing.name : e.event);
    }
  }

  // v0.37.45 : GA4 rapproche les achats de plusieurs sources par transaction_id (bêta, 11/12/2026). Ne vaut pas pour Google Ads.
  if (tool === 'ga4') {
    if (evs.some((e) => e.event === 'purchase')) add('info', 'purchase', 'transaction_id : même valeur dans le navigateur, le serveur et le CRM, jamais vide ni générique. GA4 s\'en sert pour ne compter qu\'un achat envoyé par plusieurs sources ; cette règle ne s\'applique pas à Google Ads.');
    const refunds = [...new Set(names.filter((n) => n !== 'refund' && /refund|rembours/i.test(n)))];
    if (refunds.length) add('à corriger', refunds.join(', '), 'Événement de remboursement : le nommer exactement « refund », sinon GA4 ne le reconnaît pas.');
  }

  if (notSnake.length) add('à corriger', notSnake.join(', '), 'Events hors snake_case : à harmoniser, ou à conserver volontairement et mapper dans le TMS.');
  if (noGridEvents.length) add('à corriger', noGridEvents.join(', '), 'Events Adobe sans numéro dans la grille client : eventN à attribuer, sans renuméroter l\'existant.');
  if (unknown.size) add('à corriger', [...unknown].join(', '), 'Variables absentes du dictionnaire : type et exemple déduits du nom, à compléter dans core/properties.js.');
  if (adobe && !grid) add('info', 'Grille Adobe', 'Aucune grille client chargée : eVar / prop / events custom indiqués « À ATTRIBUER ».');
  else if (adobe && noGrid.size) add('à corriger', [...noGrid].join(', '), 'Variables sans eVar / prop dans la grille client.');

  // Doublons dans la grille : une même variable Adobe affectée deux fois
  if (grid) {
    const seen = {};
    Object.entries(grid.vars || {}).forEach(([k, v]) => String(v).split(/[,;\s]+/).filter(Boolean).forEach((x) => { (seen[x] = seen[x] || []).push(k); }));
    Object.entries(grid.events || {}).forEach(([k, v]) => { (seen[v] = seen[v] || []).push(k); });
    Object.entries(seen).filter(([, ks]) => ks.length > 1).forEach(([x, ks]) => add('bloquant', x, `Variable Adobe affectée plusieurs fois dans la grille : ${ks.join(', ')}.`));
  }

  if (tool === 'piano') {
    const custom = [...new Set(evs.flatMap((e) => (e.params || []).map((p) => propInfo(p)).filter((i) => !i.names.pianoStandard && !/^items\[\]/.test(i.key)).map((i) => i.names.piano)))];
    if (custom.length) add('info', 'Data Model Piano', `Propriétés absentes de la liste standard connue de TrackMap (liste partielle) : ${custom.join(', ')}. À vérifier dans le Data Model Piano du client, à déclarer en personnalisé si elles n'y sont pas.`);
  }

  const order = { bloquant: 0, 'à corriger': 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

module.exports = { run };
