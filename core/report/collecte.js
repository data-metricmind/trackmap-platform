// report/collecte.js — Étape 4, Collecte first-party : relais server-side, identifiant visiteur, paramètres de campagne.
// Extrait de buildReport (core/report.js, v0.37.29) sans changement de comportement : reçoit ce qui a été calculé avant, rend ce qui sert après.
const { list, join, cleanTool, tmsFirstParty } = require('./util');

function collecte(ctx) {
  const { s, m, checks } = ctx;
  // ---------- Axe 3 : collecte server-side ----------
  const STATUS3 = { E: 'En place', D: 'En place', S3: 'En place', S2: 'Optimisable', C: 'Optimisable', B: 'Optimisable', S1: 'Optimisable', A: 'Optimisable' };
  const rows3 = [];
  list(m.collection).filter((c) => c.kind === 'analytics' || c.id === 'meta_capig').forEach((c) => {
    // v0.37.24 : identifiant fictif (G-12345678, G-XXXXXXXX) reconnu aussi sur les scans antérieurs
    const gen = [...new Set([...list(c.genericIds), ...list(c.ids).filter((x) => /^G-(X{4,}|0{6,}|1234567\d{0,3})$/i.test(x))])];
    const ids = list(c.ids).filter((x) => !gen.includes(x));
    rows3.push({ item: `${cleanTool(c.tool)}${ids.length ? ` (${ids.join(', ')})` : ''}`, finding: `Données envoyées à ${c.endpoint} · ${c.scenario === 'A' ? 'domaine tiers' : String(c.label || '').charAt(0).toLowerCase() + String(c.label || '').slice(1)}${c.serverSide === true ? ', relais server-side' : c.serverSide === 'partiel' ? ', relais server-side partiel' : ''}`, status: c.errors ? 'Anomalie à qualifier' : STATUS3[c.scenario] || 'À confirmer' });
    if (c.errors) rows3.push({ item: `Réponses du serveur de collecte ${c.endpoint}`, finding: `${c.errors} envoi(s) sur ${c.hits} rejeté(s) (HTTP ${list(c.errorCodes).join('/')})${list(c.errorEvents).length ? ` : ${list(c.errorEvents).slice(0, 4).join(', ')}` : ''}`, status: 'Anomalie à qualifier' });
    if (gen.length) rows3.push({ item: 'Identifiant de propriété', finding: `Identifiant générique ${gen.join(', ')} dans les envois${c.serverSide === true ? ` vers le relais ${c.endpoint} : la propriété réellement alimentée est renseignée dans le relais, non visible depuis le navigateur` : ' : identifiant masqué par le relais ou non renseigné'}`, status: 'À confirmer', confirm: `Confirmer l'identifiant de propriété réellement utilisé (${gen.join(', ')} dans les envois).` });
  });
  const containers = list((m.tags || {}).containers).filter((c) => c.type === 'GTM');
  if (containers.length) rows3.push({ item: 'Conteneurs de balises', finding: `${containers.length} conteneur(s) : ${containers.map((c) => c.id + (c.loadedBy && /^GTM-/.test(c.loadedBy) ? ` (chargé par ${c.loadedBy})` : '')).join(', ')}`, status: containers.length > 2 ? 'Optimisable' : 'En place' });
  const vid = checks.visitor_id;
  if (vid) rows3.push({ item: 'Durée de l\'identifiant visiteur sur Safari', finding: vid.status === 'ok' ? 'Cookie posé par le serveur depuis le domaine du site : conservé 13 mois' : vid.status === 'à vérifier' ? 'Non vérifiable sur ces captures (cookies absents)' : String(vid.evidence || '').replace(/^[^:]+:\s*/, ''), status: vid.status === 'ok' ? 'En place' : vid.status === 'à vérifier' ? 'À confirmer' : 'Optimisable', confirm: 'Vérifier la durée du cookie visiteur sur Safari (attendu : posé par le serveur du site, 13 mois).' });
  // (rempli plus bas, une fois l'estimation calculée)
  // v0.37.14 : taux d'arrivée (core/arrival.js) : paramètres de campagne à l'arrivée et mesure de la page d'arrivée après acceptation
  const arrival = (() => { try { return require('../arrival').analyzeArrival(s); } catch (_) { return null; } })();
  const tms1 = tmsFirstParty(s);
  if (tms1) rows3.push({ item: 'Chargement du gestionnaire de balises', finding: `${tms1.ids.length ? join(tms1.ids) : 'Conteneur GTM'} servi depuis ${join(tms1.hosts)}${tms1.gtg ? ' (Google Tag Gateway)' : ''} : chargement depuis le domaine du site, moins exposé aux bloqueurs`, status: 'En place' });
  if (arrival && arrival.utm) rows3.push({ item: 'Paramètres de campagne à l\'arrivée', finding: arrival.utm.text, status: arrival.utm.bad ? 'Manquant' : /^ok/.test(arrival.utm.status) ? 'En place' : 'À confirmer' });
  if (arrival && arrival.landing && arrival.landing.status !== 'none') rows3.push({ item: 'Mesure de la page d\'arrivée après acceptation', finding: arrival.landing.text, status: arrival.landing.bad ? 'Manquant' : arrival.landing.status === 'unknown' ? 'À confirmer' : 'En place' });
  const level3 = rows3.some((r) => r.status === 'Anomalie à qualifier') ? 'Élevé' : rows3.some((r) => r.status === 'Optimisable' || r.status === 'Manquant') ? 'Moyen' : rows3.some((r) => r.status === 'À confirmer') ? 'Moyen' : 'Faible';

  return { rows3, containers, vid, arrival, tms1, level3 };
}

module.exports = { collecte };
