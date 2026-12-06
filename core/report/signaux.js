// report/signaux.js — Étape 3, Signaux de conversion : partenaires publicitaires, Meta, conversions améliorées.
// Extrait de buildReport (core/report.js, v0.37.29) sans changement de comportement : reçoit ce qui a été calculé avant, rend ce qui sert après.
const { list, join } = require('./util');

function signaux(ctx) {
  const { s, angle, m, L, safariTxt, checks, rows1, cd, mode, cbdList, rows3 } = ctx;
  // ---------- Axe 4 : signaux publicitaires (si des balises publicitaires sont actives) ----------
  const adsAccepted = rows1.filter((r) => r.category === 'Ads' && r.accept);
  const ids = (id) => list((list(m.collection).find((c) => c.id === id) || {}).ids);
  const gTags = list((m.tags || {}).containers).filter((c) => c.type === 'Google tag').map((c) => c.id);
  const rows4 = [];
  const BENCH = require('../benchmarks');
  const refusal = BENCH.consentRefusal || null;
  if (!adsAccepted.length && angle === 'media') rows4.push({ item: 'Balises publicitaires', finding: 'Aucune balise publicitaire observée sur les pages visitées, même après acceptation', status: 'À confirmer' });
  if (adsAccepted.length) {
    rows4.push({ item: 'Partenaires publicitaires après acceptation', finding: `${adsAccepted.length} : ${join(adsAccepted.map((r) => r.tool))}`, status: adsAccepted.length > 6 ? 'Optimisable' : 'En place' });
    const meta = checks.meta_capi;
    if (meta && meta.status !== 'n/a') rows4.push({ item: 'Meta : déduplication navigateur / serveur', finding: meta.status === 'ok' ? 'Identifiant d\'événement présent ou relais first-party' : /Passerelle/.test(meta.evidence) && /event_id \(eid\) présent/.test(meta.evidence) ? 'Passerelle Conversions API détectée, identifiant d\'événement présent' : /Passerelle/.test(meta.evidence) ? 'Passerelle Conversions API détectée, sans identifiant d\'événement sur le pixel' : /event_id[^.]*présent/.test(meta.evidence) ? 'Identifiant d\'événement (event_id) présent sur le pixel : déduplication possible si l\'API Conversions est en place (non visible depuis le navigateur)' : 'Pixel sans identifiant d\'événement (event_id) : un envoi serveur éventuel ne peut pas être dédupliqué', status: meta.status === 'ok' ? 'En place' : meta.status === 'partiel' ? 'À confirmer' : 'Manquant' });
    const ec0 = checks.enhanced_conversions;
    // Ancien verdict (≤ v0.26) : « ok » sur la seule présence du paramètre em → non vérifié sur une conversion
    const ec = ec0 && ec0.status === 'ok' && /^Paramètre em détecté$/.test(ec0.evidence || '') ? { ...ec0, status: 'partiel' } : ec0;
    if (ec && ec.status !== 'n/a') rows4.push({ item: 'Google Ads : conversions améliorées', finding: ec.status === 'ok' ? 'Données de conversion hachées transmises' : ec.status === 'partiel' ? 'Collecte des données utilisateur activée sur les balises ; envoi sur une conversion non vérifié (aucun formulaire rempli ni achat)' : 'Non visible hors conversion : à vérifier dans le compte Google Ads', status: ec.status === 'ok' ? 'En place' : 'À confirmer' });
    // v0.37.14 : identifiants lus aussi dans les envois (Consent Mode par balise), pas seulement dans les conteneurs ; identifiants masqués écartés
    const cbdIds = cbdList.flatMap((d) => list(d.ids).map((x) => (d.dest === 'Google Ads' && /^\d{6,}$/.test(x) ? `AW-${x}` : x))).filter((x) => !/x{3,}/i.test(x)); // v0.37.24 : identifiant Google Ads lu dans le chemin (viewthroughconversion/<id>/)
    const dc = [...new Set([...gTags, ...cbdIds].filter((x) => /^DC-/.test(x)))]; const aw = [...new Set([...gTags, ...cbdIds].filter((x) => /^AW-\d/.test(x)))];
    const awMasked = !aw.length && cbdList.some((d) => d.dest === 'Google Ads');
    if (dc.length || aw.length || awMasked) rows4.push({ item: 'Balises Google publicitaires', finding: [aw.length ? `Google Ads ${aw.join(', ')}` : awMasked ? 'Google Ads (identifiant masqué)' : null, dc.length ? `Campaign Manager ${dc.join(', ')}` : null].filter(Boolean).join(' · '), status: dc.length + aw.length > 4 ? 'Optimisable' : 'En place' });
    // Angle média : l'effet du Consent Mode sur Google Ads est remonté dans cet axe (détail dans l'axe Consent Mode)
    const adSig = cd ? ['ad_user_data', 'ad_personalization'].filter((k) => ((cd[k] || {}).default || 'absent') !== 'denied') : [];
    if (angle === 'media' && adSig.length && aw.length + dc.length + adsAccepted.filter((r) => /google/i.test(r.tool)).length) rows4.push({ item: 'Google Ads : signaux de consentement', finding: `${adSig.join(' et ')} non déclaré(s) par défaut : Google Ads limite les audiences et la mesure des conversions des visiteurs de l'Espace économique européen (voir axe Consent Mode).`, status: 'Manquant' });
    const ownRefusal = L.calibrated && L.inputs && L.inputs.refusPct != null ? Number(L.inputs.refusPct) : null;
    if (ownRefusal != null || (refusal && refusal.value)) rows4.push({ item: 'Visiteurs qui refusent les cookies', finding: `Les plateformes publicitaires ne reçoivent pas les conversions des visiteurs qui refusent (${ownRefusal != null ? `${Math.round(ownRefusal)} % de refus sur le site, d'après ses statistiques` : `${Math.round(refusal.value * 100)} % de refus en moyenne en France, ${refusal.source.split(' (')[0]}, à recaler avec les statistiques de la CMP`}). Google Ads peut en modéliser une partie selon le mode de Consent Mode ; les autres plateformes ne les voient pas.`, status: ownRefusal != null ? 'Mesuré' : 'À recaler', src: ownRefusal != null ? null : refusal.url });
  }
  const level4 = rows4.some((r) => r.status === 'Manquant') ? 'Moyen' : rows4.some((r) => r.status !== 'En place') ? 'Faible' : 'Faible';

  const vidRow = rows3.find((r) => /Safari/.test(r.item));
  if (vidRow && safariTxt && vidRow.status !== 'En place') vidRow.finding += ` · impact : ${safariTxt}`;

  return { adsAccepted, ids, rows4, level4 };
}

module.exports = { signaux };
