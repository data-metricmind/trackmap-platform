// report/consent-mode.js — Étape 2, Consent Mode : verdict par balise, signaux, séquence observée, conséquences.
// Extrait de buildReport (core/report.js, v0.37.29) sans changement de comportement : reçoit ce qui a été calculé avant, rend ce qui sert après.
const { list, join, adSignalsUnset } = require('./util');

function consentMode(ctx) {
  const { s, m, lossTxt, checks, ga4Relay, relayOnly, ccmBefore } = ctx;
  // ---------- Axe 2 : Consent Mode v2 ----------
  const SIG = { ad_storage: 'Stockage publicitaire', analytics_storage: 'Stockage mesure d\'audience', ad_user_data: 'Envoi de données utilisateur à Google', ad_personalization: 'Personnalisation publicitaire' };
  const DEF = { denied: ['Refusé', 'Conforme'], granted: ['Accordé par défaut', 'Non conforme'], absent: ['Absent', 'Manquant'], 'non défini': ['Non défini', 'Manquant'] };
  const cd = m.consentDefault || null;
  // v0.37.17 : sans aucune balise Google avant le choix (Basic), un signal sans état par défaut mais mis à jour à l'acceptation est transmis à Google, pas « manquant » ;
  // analytics_storage est sans objet quand aucune balise Google Analytics n'est observée
  const basicOnly = m.consentByDestination ? !Object.values(m.consentByDestination.destinations || {}).some((d) => d.pre > 0) : /Basic/.test(String(s.consentMode || ''));
  const noGa4 = !Object.keys((m.consentByDestination || {}).destinations || {}).includes('GA4') && !list(m.ga4Properties).length;
  const sigRows = cd ? Object.entries(SIG).map(([k, label]) => { const d = (cd[k] || {}).default || 'absent'; const [v, st] = k === 'analytics_storage' && noGa4 && !['denied', 'granted'].includes(d) ? ['Non défini', 'Sans objet'] : d === 'absent' && basicOnly ? ['Absent, mis à jour à l\'acceptation', 'Transmis à l\'acceptation'] : DEF[d] || [d, 'À qualifier']; return { signal: k, label, def: v, status: st }; }) : [];
  const missing = sigRows.filter((r) => !['Conforme', 'Transmis à l\'acceptation', 'Sans objet'].includes(r.status));
  const updOnly = sigRows.some((r) => r.status === 'Transmis à l\'acceptation');
  const unsetDest = adSignalsUnset(s);
  const cm = String(s.consentMode || '');
  const mode = /Advanced/.test(cm) ? 'Advanced' : /Basic/.test(cm) ? 'Basic' : /non conditionnés/.test(cm) ? 'non appliqué' : /SANS paramètre gcs/.test(cm) ? 'absent' : /pas de tag Google/.test(cm) ? 'sans objet' : null;
  // Consent Mode en place, sauf une balise Floodlight qui part sans état de consentement
  const floodlightOut = /sauf balise Floodlight/.test(cm);
  const floodlightIds = (cm.match(/sans état de consentement \(([^)]+)\)/) || [])[1] || '';
  const incoh = list((m.consentSequence || {}).incoherent);
  // Consent Mode par balise (GA4, Google Ads, Floodlight) — captures analysées à partir de la v0.32
  const cbd = m.consentByDestination || null;
  const cbdList = cbd ? Object.values(cbd.destinations || {}).filter((d) => d.verdict !== 'not_seen') : [];
  const advDest = cbd ? list(cbd.advanced) : [];
  const basicDest = cbd ? list(cbd.basic) : [];
  const anyAdv = mode === 'Advanced' || advDest.length > 0;
  const mixed = !!(cbd && cbd.mixed && cbdList.length > 1);
  const advName = advDest.length ? join(advDest) : 'Les balises Google';
  const DEST_SEQ = {
    advanced: (d) => `${d} envoie des signaux sans cookie (mode Advanced)`,
    basic: (d) => (d === 'Google Ads' && ccmBefore ? `${d} : la balise de conversion et de remarketing attend le choix, mais la balise Google envoie des envois sans cookie de page vue vers Google (/ccm/collect)` : `${d} n'envoie rien (mode Basic)`),
    advancedRelay: (d) => `${d} envoie des signaux sans cookie au relais server-side du site (mode Advanced)`,
    not_conditioned: (d) => `${d} part sans état de consentement`,
    granted_before: (d) => `${d} part avec un consentement accordé par défaut`,
    none: (d) => `${d} ne transmet aucun état de consentement`,
  };
  const seqTxt = [
    mixed ? `Avant tout choix : ${cbdList.map((d) => { const v = d.verdict === 'advanced' && d.dest === 'GA4' && relayOnly ? 'advancedRelay' : d.verdict; return DEST_SEQ[v] ? DEST_SEQ[v](d.dest) : null; }).filter(Boolean).join(' ; ')}.`
      : mode === 'Advanced' ? 'Avant tout choix, les balises Google envoient des signaux sans cookie (mode Advanced).' : mode === 'Basic' ? 'Avant tout choix, aucune balise Google ne part (mode Basic).' : mode === 'non appliqué' ? 'Des balises Google partent avant tout choix, sans paramètre de consentement.' : mode === 'absent' ? 'Les balises Google ne transmettent aucun état de consentement.' : null,
    floodlightOut ? `Exception : une balise Floodlight (Campaign Manager)${floodlightIds ? ` ${floodlightIds}` : ''} part avant tout choix sans état de consentement défini.` : null,
    incoh.length ? `Après acceptation, ${incoh.length} hit(s) repassent à un état moins permissif (${join(incoh.slice(0, 3).map((x) => `${x.gcs}${x.en ? ` sur ${x.en}` : ''}`))}) : la mise à jour du consentement n'est pas appliquée à toutes les balises.` : null,
  ].filter(Boolean);
  // v0.37.17 : « aucun état par défaut » sans effet en mode Basic quand les signaux sont transmis à l'acceptation
  const cmCheck = checks.consent_mode || {}; const cdCheck = (checks.consent_default || {}).status === 'ko' && basicOnly && updOnly && !missing.length ? { ...checks.consent_default, status: 'partiel' } : checks.consent_default || {};
  const level2 = anyAdv && !(['ko'].includes(cmCheck.status) || ['ko'].includes(cdCheck.status)) ? 'Moyen' : mode === 'sans objet' ? 'Faible' : ['ko'].includes(cmCheck.status) || ['ko'].includes(cdCheck.status) || mode === 'non appliqué' || mode === 'absent' ? 'Élevé' : missing.length || incoh.length || cmCheck.status === 'partiel' ? 'Moyen' : 'Faible';
  const conseq2 = [
    missing.some((r) => /ad_user_data|ad_personalization/.test(r.signal)) ? 'Les signaux ad_user_data et ad_personalization ne sont pas déclarés par défaut : depuis mars 2024, Google Ads limite alors les audiences et la mesure des conversions des visiteurs de l\'Espace économique européen.' : null,
    missing.some((r) => /storage/.test(r.signal)) ? 'Un état de stockage non déclaré par défaut laisse les balises Google décider seules avant le choix du visiteur.' : null,
    incoh.length ? 'Des conversions envoyées sans consentement complet sont perdues ou modélisées, alors que le visiteur a accepté.' : null,
    unsetDest && unsetDest.length ? `Après acceptation, ${join(unsetDest)} ${unsetDest.length > 1 ? 'partent' : 'part'} sans état de consentement (ni ad_user_data ni ad_personalization) : Google ne peut pas utiliser pleinement ces conversions et audiences pour les visiteurs de l'Espace économique européen, alors qu'ils ont accepté.` : null,
    updOnly && basicOnly && !missing.length ? 'Aucun état de consentement n\'est déclaré par défaut : les signaux sont transmis à Google au moment de l\'acceptation. Sans effet tant que les balises Google attendent le choix du visiteur (mode Basic) ; à déclarer si le mode évolue (à étudier avec votre DPO).' : null,
    // Consent Mode absent (v0.33.2) : balises bloquées par la CMP mais aucun état de consentement transmis à Google
    mode === 'absent' ? 'Les balises Google sont bloquées jusqu\'au choix du visiteur, mais ne transmettent aucun état de consentement : depuis mars 2024, Google Ads limite alors les audiences et la mesure des conversions des visiteurs de l\'Espace économique européen, et les refus ne sont pas modélisés. Le point concerne la performance publicitaire, pas la conformité.' : null,
    mode === 'Basic' && !anyAdv ? `Mode Basic : aucune donnée n'est envoyée à Google avant consentement ni après refus, conformément à la règle attendue. Les refus ne sont donc pas modélisés par Google${lossTxt ? ` (${lossTxt})` : ''}.` : null,
    mixed && basicDest.filter((d) => !(d === 'Google Ads' && ccmBefore)).length ? `${join(basicDest.filter((d) => !(d === 'Google Ads' && ccmBefore)))} : aucun envoi sans consentement (mode Basic), conforme à la règle attendue.` : null,
    basicDest.includes('Google Ads') && ccmBefore ? 'Google Ads : conversions et remarketing attendent le choix du visiteur, mais la balise Google envoie dès l\'arrivée des envois sans cookie de page vue vers le domaine publicitaire de Google (/ccm/collect, gcs=G100) : même arbitrage à faire valider par le DPO que le mode Advanced.' : null,
    anyAdv ? `${advName} : mode Advanced, des envois sans cookie partent ${relayOnly && advDest.every((d) => d === 'GA4') ? `vers le relais server-side du site (${ga4Relay.join(', ')}), qui peut les transmettre à Google,` : 'vers Google'} avant consentement et après refus ; Google les utilise pour modéliser les visites refusantes. Est-ce la configuration attendue ? La CNIL ne s'est pas prononcée sur ces envois : le choix doit être validé et documenté par le DPO. À défaut, le mode Basic n'envoie rien avant consentement.` : null,
  ].filter(Boolean);

  return { cd, basicOnly, sigRows, missing, updOnly, unsetDest, mode, floodlightOut, floodlightIds, incoh, cbd, cbdList, advDest, anyAdv, mixed, advName, seqTxt, level2, conseq2 };
}

module.exports = { consentMode };
