// report.js — Rapport client d'avant-vente « Audit signaux publicitaires & tracking — <domaine> »
// Ordre : synthèse → les 4 étapes du parcours cible (conformité, Consent Mode, signaux de conversion, collecte first-party)
// → performances et tests → recommandations → accompagnement → périmètre et limites → annexe (preuves).
// Les constats sont normalisés (r.findings, registre core/findings.js) pour relier offres, prospection et mail d'approche.
// Règles : uniquement l'observé ; le déduit est marqué « à confirmer » ; aucune mention de l'outil ni de la méthode
// (hors Périmètre et limites) ; langage client ; pas d'emoji.
// Consent Mode : par balise. Basic = conforme à la règle attendue (pas de renvoi au DPO) ;
// Advanced = « configuration attendue ? » à valider avec le DPO ; jamais de recommandation de passer en Advanced.
// Fichiers : core/report/util.js (outils partagés), conformite.js, consent-mode.js, signaux.js, collecte.js (les 4 étapes),
// perf.js, parcours.js, statuts.js, render.js, review.js. Vocabulaire et échelle : docs/VOCABULAIRE.md.

// v0.37.29 : outils partagés et étapes du rapport dans core/report/ (util, conformite, consent-mode, signaux, collecte)
const { esc, host, list, join, cleanTool, FAMILY, familyOf, COOKIE_CAT, WEIGHT, brand, adSignalsUnset, tmsFirstParty, AXN, STEP_ORDER, STATUS, ga4PropsTxt } = require('./report/util');

// Les 4 étapes du parcours cible, synthèse, recommandations, limites, annexe, constats normalisés
function buildCore(s, profile) {
  const P = profile || require('./profile').load();
  const angle = P.angle === 'conformite' ? 'conformite' : 'media';
  const m = s.measurement || {};
  const tr = m.trackers || {};
  // ---------- Chiffrage (estimations sourcées, recalables) ----------
  const L = m.loss || {};
  const lossV = L.visits && L.visits.range ? L.visits.range : null;
  const pctR = (r) => (Math.round(r[0] * 100) === Math.round(r[1] * 100) ? `${Math.round(r[1] * 100)} %` : `${Math.round(r[0] * 100)} à ${Math.round(r[1] * 100)} %`);
  const lossTxt = lossV && lossV[1] > 0 ? `≈ ${pctR(lossV)} des visites absentes de la mesure, ${L.calibrated ? 'selon le taux de refus du site' : 'selon le taux de refus moyen publié en France, à recaler'}` : null;
  const safariShareTxt = L.visitorId && L.visitorId.share > 0 ? `≈ ${Math.round(L.visitorId.share * 100)} % du trafic, ${L.calibrated && L.inputs && L.inputs.safariPct != null ? 'part Safari / iOS du site' : 'part moyenne de Safari / iOS en France'}` : null;
  const safariTxt = safariShareTxt ? `sur Safari / iOS (${safariShareTxt}), un visiteur qui revient après 7 jours compte comme nouveau` : null;

  const checks = Object.fromEntries(list((m.combo || {}).checks).map((c) => [c.id, c]));
  // v0.37.6 : bandeau maison reconnu à l'analyse (s.cmp) mais pas par son nom pendant le scan
  const cmp = Object.values(s.scenarios || {}).map((x) => x.cmp).find(Boolean) || (s.cmp && s.cmp.name ? (s.cmp.identified === false ? 'maison' : s.cmp.name) : null);
  const domain = host(s.url);
  const refuseTested = Array.isArray(tr.afterRefuse);
  // Indices d'exemption propres à chaque outil (calculés à l'analyse : cookie _pprv Piano, mode /anonymize/ Wizaly…)
  const exemptHint = (t) => list((m.loss || {}).byTool).some((x) => brand(x.tool) === brand(t) && /exempté probable/.test(x.hint || ''));

  // ---------- Axe 1 : outils × situations de consentement ----------
  const { rows1, famRows, attention, loadedOnly, pingTools, ga4Relay, relayOnly, ccmBefore, msPing, nonConf, level1 } = require('./report/conformite').conformite({ s, m, tr, domain, refuseTested, exemptHint });
  // ---------- Axe 2 : Consent Mode v2 ----------
  const { cd, basicOnly, sigRows, missing, updOnly, unsetDest, mode, floodlightOut, floodlightIds, incoh, cbd, cbdList, advDest, anyAdv, mixed, advName, seqTxt, level2, conseq2 } = require('./report/consent-mode').consentMode({ s, m, lossTxt, checks, ga4Relay, relayOnly, ccmBefore });
  // ---------- Axe 3 : collecte server-side ----------
  const { rows3, containers, vid, arrival, tms1, level3 } = require('./report/collecte').collecte({ s, m, checks });
  // ---------- Axe 4 : signaux publicitaires (si des balises publicitaires sont actives) ----------
  const { adsAccepted, ids, rows4, level4 } = require('./report/signaux').signaux({ s, angle, m, L, safariTxt, checks, rows1, cd, mode, cbdList, rows3 });
  // ---------- Synthèse ----------
  const preNames = rows1.filter((r) => r.pre || r.cookiesPre.length).map((r) => r.tool);
  const refNames = rows1.filter((r) => r.refuse || (r.cookiesRefuse.length && !r.cookieCheck)).map((r) => r.tool);
  const ssOk = rows3.find((r) => r.status === 'En place' && /relais server-side|même/.test(r.finding));
  // v0.37.14 : relais server-side sur un sous-domaine du site, mais servi depuis une autre infrastructure (S2) : relais en place, pas « envois directs »
  const ssOther = ssOk ? null : list(m.collection).find((c) => c.serverSide && c.scenario === 'S2') || null;
  // v0.37.31 : synthèse en langage client (skill trackmap-marketing : compréhensible, orienté bénéfice)
  const cmClient = (t) => String(t || '').replace(/^Par balise : /, '').replace(/\bGA4\b/g, 'Google Analytics')
    .replace(/ : Advanced/g, ' : signaux sans cookie avant le choix (mode Advanced)').replace(/ : Basic/g, ' : attend le choix (mode Basic)')
    .replace(/signaux déclarés par défaut/g, 'consentement déclaré dès l\'arrivée');
  const adsItem = (t) => (/Meta/.test(t) ? 'API Conversions Meta' : /conversions améliorées/.test(t) ? 'conversions améliorées Google Ads' : /signaux de consentement/.test(t) ? 'signaux de consentement Google Ads' : t);
  // v0.37.39 : repères de sanctions CNIL sourcés (benchmarks.js), seulement si un outil est actif avant le choix ou après refus
  const SANC = require('./benchmarks').cnilSanctions;
  const cnilRef = preNames.length || refNames.length ? [...SANC.examples.map((e) => ({ text: `${e.who}, ${e.amount} (${e.date}) : ${e.what}`, url: e.url })), { text: SANC.smallSites.text, url: SANC.smallSites.url }] : null;
  const synth = [
    { axis: AXN.consent, seen: preNames.length ? `${preNames.length > 1 ? `${preNames.length} outils collectent` : 'Un outil collecte'} dès l'arrivée, avant tout choix du visiteur (${join(preNames.slice(0, 5))}${preNames.length > 5 ? '…' : ''})${refuseTested ? (refNames.length ? ` ; ${refNames.length > 1 ? `${refNames.length} continuent` : 'il continue'} après « Tout refuser »` : ' ; plus rien après « Tout refuser »') : ''}` : `Aucun outil ne dépose de cookie avant le choix du visiteur${refuseTested ? (refNames.length ? `, mais ${refNames.length > 1 ? `${refNames.length} outils restent actifs` : 'un outil reste actif'} après « Tout refuser »` : ', ni après un refus') : ''}${pingTools.length ? ` ; envois sans cookie vers Google (${join(pingTools)})` : ''}`, impact: nonConf.length ? `Données collectées sans base légale : risque de mise en demeure et d'amende CNIL (${SANC.examples[0].who}, ${SANC.examples[0].amount}, ${SANC.examples[0].date}, pour ce type de manquement)` : preNames.length ? `Conforme seulement si ${preNames.length > 1 ? 'ces outils sont configurés' : 'cet outil est configuré'} en mode exempté et que c'est documenté ; sinon, risque CNIL` : pingTools.length ? 'Envois sans cookie avant le choix : un choix à valider avec votre DPO' : 'Aucun risque relevé sur les pages analysées', level: level1 },
    { axis: AXN.cm, seen: [sigRows.length && !missing.length && !updOnly ? 'État par défaut constaté : consentement déclaré dès l\'arrivée' : null, mixed ? cmClient(cbd.text) : mode === 'Basic' ? 'Les balises Google attendent le choix du visiteur (mode Basic)' : mode === 'Advanced' ? 'Les balises Google envoient des signaux sans cookie avant le choix (mode Advanced)' : mode === 'absent' ? 'Les balises Google ne reçoivent aucun état de consentement' : mode ? `Mode ${mode}` : 'Non évalué', missing.length ? `${sigRows.filter((r) => r.status !== 'Sans objet').length - missing.length} signaux de consentement sur ${sigRows.filter((r) => r.status !== 'Sans objet').length} déclarés dès l'arrivée` : updOnly ? 'le consentement n\'est transmis qu\'à l\'acceptation (aucun état par défaut)' : null, unsetDest && unsetDest.length ? `${join(unsetDest)} ne reçoivent pas l'état de consentement après acceptation` : null, floodlightOut ? 'une balise Floodlight ne reçoit pas l\'état de consentement' : null, incoh.length ? 'mise à jour incohérente après acceptation' : null].filter(Boolean).join(' ; '), impact: [missing.length || incoh.length || (unsetDest && unsetDest.length) ? 'Google Ads perd une partie des audiences et des conversions : campagnes moins bien optimisées' : floodlightOut ? 'Consent Mode en place, balise Floodlight à conditionner' : mode === 'absent' ? 'Google Ads perd audiences et conversions en Europe : campagnes moins bien optimisées' : mode === 'non appliqué' ? 'Balises Google parties avant tout choix, sans état de consentement' : mode === 'sans objet' ? 'Aucune balise Google concernée' : !mode ? 'À confirmer' : 'Google reçoit correctement le choix du visiteur', anyAdv ? `le mode Advanced (${advName.toLowerCase() === 'les balises google' ? 'balises Google' : advName}) reste à valider avec votre DPO` : null, mode === 'Basic' && !anyAdv && lossTxt ? `sans modélisation des refus : ${lossTxt}` : null].filter(Boolean).join(' ; '), level: level2 },
    { axis: AXN.collect, seen: ssOk ? `Les données passent par un relais sur votre domaine (${ssOk.item})${rows3.some((r) => r.status === 'Anomalie à qualifier') ? ', avec des anomalies à qualifier' : ''}` : ssOther ? `Un relais existe sur votre domaine (${ssOther.endpoint}), mais il est servi par une autre infrastructure que le site` : 'Les données partent directement chez les éditeurs, sans relais sur votre domaine', impact: [ssOk ? (rows3.some((r) => r.status !== 'En place') ? 'Fiabilité à confirmer' : 'Identifiant visiteur conservé : visites et campagnes mieux attribuées') : ssOther ? 'Le servir depuis l\'infrastructure du site permet à Safari de conserver l\'identifiant visiteur au-delà de 7 jours' : 'Une partie des visites et des conversions échappe à la mesure (bloqueurs, navigateurs)', safariTxt, arrival && arrival.utm && arrival.utm.bad ? 'une partie des visites payantes arrive sans sa source' : null, arrival && arrival.landing && arrival.landing.bad ? 'un visiteur qui accepte puis repart sans changer de page n\'est pas compté' : null].filter(Boolean).join(' ; '), level: level3 },
    ...(rows4.length ? [{ axis: AXN.ads, seen: [adsAccepted.length ? `${adsAccepted.length > 1 ? `${adsAccepted.length} partenaires publicitaires actifs` : 'Un partenaire publicitaire actif'} après acceptation` : null, ...rows4.filter((r) => r.status === 'Manquant' || r.status === 'À confirmer').map((r) => `${adsItem(r.item)} ${r.status === 'Manquant' ? (/Meta/.test(r.item) ? 'sans identifiant de déduplication' : 'absents') : 'à confirmer'}`)].filter(Boolean).join(' · '), impact: [rows4.some((r) => /signaux de consentement/.test(r.item) && r.status === 'Manquant') ? 'Google Ads perd audiences et conversions en Europe' : null, rows4.some((r) => r.state === 'doublon') ? 'Conversions Meta possiblement comptées en double : performance surévaluée' : null].filter(Boolean).join(' ; ') || (rows4.some((r) => r.status === 'À confirmer') ? 'À vérifier dans vos comptes Google Ads et Meta : c\'est là que se récupèrent les conversions perdues' : 'Les plateformes reçoivent les signaux attendus'), level: level4 }] : []),
  ];
  const positives = [
    checks.cmp && checks.cmp.status === 'ok' ? `CMP ${cmp || ''} en place`.trim() : null,
    ssOk ? 'collecte via un sous-domaine du site' : ssOther ? `relais server-side en place (${ssOther.endpoint})` : null,
    checks.collect_reliable && checks.collect_reliable.status === 'ok' ? 'aucun envoi rejeté par le serveur de collecte' : null,
    tms1 ? (tms1.gtg ? `Google Tag Gateway en place (${join(tms1.hosts)})` : `gestionnaire de balises servi depuis ${join(tms1.hosts)}`) : null,
    mode === 'Advanced' || mode === 'Basic' ? `Consent Mode actif (${mixed ? cbd.text : mode})` : null,
  ].filter(Boolean);
  const blocking = [level1, level2, level3].filter((x) => x === 'Élevé').length;

  // ---------- Recommandations ----------
  const recos = [];
  if (nonConf.length) recos.push({ axis: AXN.consent, p: 'P1', action: `Conditionner au consentement ${join(nonConf.slice(0, 4).map((r) => r.tool + (r.origin ? ` (${r.origin})` : '')))}${nonConf.length > 4 ? ' et les autres balises non conformes' : ''} : déclencheurs liés à ${cmp || 'la CMP'}, aucun chargement avant choix.`, owner: 'Équipe tag management' });
  if (msPing.length) recos.push({ axis: AXN.consent, p: 'P2', action: `Faire valider par votre DPO les envois sans cookie vers ${join(msPing)} avant consentement et après refus ; à défaut, bloquer la balise jusqu'au choix du visiteur.`, owner: 'DPO + équipe tag management' });
  if (loadedOnly.length) recos.push({ axis: AXN.consent, p: 'P2', action: `Vérifier que ${join(loadedOnly.map((r) => r.tool))} ${loadedOnly.length > 1 ? 'n\'envoient rien et ne déposent rien' : 'n\'envoie rien et ne dépose rien'} avant le choix du visiteur (script chargé, aucun envoi observé).`, owner: 'Équipe tag management' });
  const ckCheck = rows1.filter((r) => r.cookieCheck);
  if (ckCheck.length) recos.push({ axis: AXN.consent, p: 'P2', action: `Vérifier pourquoi ${join(ckCheck.map((r) => `le cookie ${r.cookiesRefuse[0]} (${r.tool})`))} ${ckCheck.length > 1 ? 'sont présents' : 'est présent'} après « Tout refuser » : rejouer un refus et regarder à quel moment il apparaît.`, owner: 'Équipe tag management' });
  const exemptTools = rows1.filter((r) => r.bad && r.analytics).map((r) => r.tool);
  if (exemptTools.length) recos.push({ axis: AXN.consent, p: nonConf.length ? 'P2' : 'P1', action: `Documenter l'exemption de consentement de ${join(exemptTools)} (configuration, durée des cookies, absence de croisement) ou la conditionner au choix.`, owner: 'DPO + équipe data' });
  if (!refuseTested) recos.push({ axis: AXN.consent, p: 'P2', action: 'Contrôler le comportement des balises après « Tout refuser ».', owner: 'Équipe tag management' });
  // Consent Mode : non systématiquement recommandé (choix de l'annonceur et de son DPO) → « À étudier », jamais P1
  if (unsetDest && unsetDest.length) recos.push({ axis: AXN.cm, p: 'P2', action: `Appliquer l'état de consentement à ${join(unsetDest)} : ${unsetDest.length > 1 ? 'ces balises partent' : 'cette balise part'} après acceptation sans ad_user_data ni ad_personalization (vérifier le réglage de consentement de la balise dans le gestionnaire de balises).`, owner: 'Équipe tag management' });
  if (missing.length) recos.push({ axis: AXN.cm, p: 'À étudier', action: `Étudier avec votre DPO la déclaration des 4 signaux par défaut (manquants : ${missing.map((r) => r.signal).join(', ')}). Si le Consent Mode est retenu, l'état par défaut doit être posé avant tout chargement de balise :`, owner: 'DPO + équipe tag management', code: "gtag('consent', 'default', {\n  ad_storage: 'denied',\n  analytics_storage: 'denied',\n  ad_user_data: 'denied',\n  ad_personalization: 'denied',\n  wait_for_update: 500\n});" });
  if (floodlightOut) recos.push({ axis: AXN.cm, p: 'P2', action: `Le Consent Mode étant déjà en place : appliquer le contrôle du consentement à la balise Floodlight${floodlightIds ? ` ${floodlightIds}` : ''} dans le conteneur.`, owner: 'Équipe tag management' });
  if (incoh.length) recos.push({ axis: AXN.cm, p: 'P2', action: 'Le Consent Mode étant déjà en place : appliquer la mise à jour du consentement à toutes les balises Google (aucune balise ne doit repartir avec un état refusé après acceptation).', owner: 'Équipe tag management' });
  // Advanced : question à poser (configuration attendue ?), validation DPO. Basic : conforme, aucune reco.
  if (anyAdv) recos.push({ axis: AXN.cm, p: 'P2', action: `Vérifier que le mode Advanced ${advDest.length ? `de ${join(advDest)} ` : ''}est la configuration attendue (envois sans cookie à Google avant consentement et après refus), le faire valider par votre DPO et documenter la décision ; à défaut, passer en mode Basic, qui n'envoie rien avant consentement.`, owner: 'DPO + équipe data' });
  const r3bad = rows3.filter((r) => r.status === 'Anomalie à qualifier');
  if (r3bad.length) recos.push({ axis: AXN.collect, p: 'P1', action: `Qualifier les anomalies du relais de collecte : ${join(r3bad.map((r) => r.item.toLowerCase()))}.`, owner: 'Équipe data' });
  else if (ssOther) recos.push({ axis: AXN.collect, p: 'P1', action: `Servir le relais existant (${ssOther.endpoint}) depuis la même infrastructure que le site (même adresse IP, par exemple via son CDN ou un chemin du domaine principal), pour que les cookies qu'il pose soient conservés 13 mois sur Safari.`, owner: 'Équipe data + infrastructure' });
  else if (!ssOk) recos.push({ axis: AXN.collect, p: 'P1', action: 'Mettre en place un relais de collecte sur un sous-domaine du site, servi depuis la même infrastructure, pour préserver les cookies sur Safari.', owner: 'Équipe data + infrastructure' });
  if (arrival && arrival.utm && arrival.utm.bad) recos.push({ axis: AXN.collect, p: 'P1', action: arrival.utm.status === 'lost_redirect' ? 'Conserver les paramètres de campagne (utm_*, gclid, fbclid…) dans les redirections de la page d\'arrivée.' : 'Faire partir le premier envoi de mesure avant tout retrait des paramètres de campagne de l\'adresse, ou supprimer ce retrait.', owner: 'Équipe web + équipe data' });
  if (arrival && arrival.landing && arrival.landing.bad) recos.push({ axis: AXN.collect, p: 'P2', action: 'Déclencher la mesure de la page vue dès l\'acceptation (événement de mise à jour du consentement envoyé par la CMP), sans attendre la page suivante.', owner: 'Équipe tag management' });
  rows3.filter((r) => r.status === 'À confirmer' && r.confirm).forEach((r) => recos.push({ axis: AXN.collect, p: 'P2', action: r.confirm, owner: 'Équipe data' }));
  const optim = rows3.filter((r) => r.status === 'Optimisable' && !/Conteneurs/.test(r.item));
  if (ssOk && optim.length) recos.push({ axis: AXN.collect, p: 'P2', action: `Faire passer ${join(optim.map((r) => r.item))} par le même relais que la mesure principale (sous-domaine servi depuis l'infrastructure du site).`, owner: 'Équipe data + infrastructure' });
  if (containers.length > 2) recos.push({ axis: AXN.collect, p: 'P3', action: `Rationaliser les ${containers.length} conteneurs de balises (gouvernance, temps de chargement).`, owner: 'Équipe tag management' });

  if (vid && vid.status === 'ko') recos.push({ axis: AXN.collect, p: ssOk ? 'P1' : 'P2', action: `Faire poser l'identifiant visiteur par le serveur du site (cookie HttpOnly, sous-domaine sur la même infrastructure) pour le conserver 13 mois sur Safari${safariShareTxt ? ` (${safariShareTxt})` : ''}.`, owner: 'Équipe data + infrastructure' });
  rows4.forEach((r) => {
    if (r.kind === 'meta') recos.push({ axis: AXN.ads, p: r.state === 'doublon' ? 'P1' : 'P2', action: r.state === 'doublon' ? 'Ajouter un identifiant d\'événement (event_id) commun au pixel Meta et à la passerelle Conversions API, pour ne compter chaque conversion qu\'une fois.' : r.state === 'pixel_sans_id' ? 'Confirmer si l\'API Conversions Meta est en place ; si elle l\'est ou si elle est prévue, ajouter au pixel un identifiant d\'événement (event_id) commun.' : 'Vérifier que l\'API Conversions Meta est en place et qu\'elle reprend le même identifiant d\'événement (event_id) que le pixel, pour dédupliquer les conversions.', owner: 'Équipe tag management + équipe média' });
    if (/conversions améliorées/.test(r.item) && r.status !== 'En place') recos.push({ axis: AXN.ads, p: 'P2', action: 'Vérifier dans Google Ads que les conversions améliorées sont actives sur les conversions principales.', owner: 'Équipe média' });
    if (/Partenaires/.test(r.item) && r.status === 'Optimisable') recos.push({ axis: AXN.ads, p: 'P3', action: `Revoir l'utilité des ${adsAccepted.length} partenaires publicitaires actifs (contrats en cours, poids des pages, déclaration dans la CMP).`, owner: 'Équipe média + DPO' });
  });
  if (rows1.some((r) => r.category === 'Media' && r.bad)) recos.push({ axis: AXN.consent, p: 'P2', action: 'Passer les vidéos YouTube en mode sans cookie (youtube-nocookie.com) ou les bloquer jusqu\'au consentement.', owner: 'Équipe web' });
  if (list(m.legacyUa).length) recos.push({ axis: AXN.collect, p: 'P2', action: `Supprimer la balise Universal Analytics ${m.legacyUa.join(', ')} : elle ne collecte plus rien depuis juillet 2024 mais dépose encore des cookies.`, owner: 'Équipe tag management' });
  const AX = [AXN.consent, AXN.cm, AXN.ads, AXN.collect];
  const PR = ['P1', 'P2', 'P3', 'À étudier'];
  recos.sort((a, b) => AX.indexOf(a.axis) - AX.indexOf(b.axis) || PR.indexOf(a.p) - PR.indexOf(b.p));

  // ---------- Hors périmètre ----------
  const outside = [
    ...list((m.gaEvents || {}).invalid).slice(0, 3).map((x) => `Événement de mesure au nom invalide « ${x.en || 'vide'} »${x.prev ? ` envoyé après ${x.prev}` : ''}.`),
    ...list(m.collection).filter((c) => c.kind === 'ads' && c.errors).map((c) => `${cleanTool(c.tool)} : ${c.errors} envoi(s) rejeté(s) (HTTP ${list(c.errorCodes).join('/')}).`),
    (() => { const seq = list((m.gaEvents || {}).sequence).map((x) => x.en).filter(Boolean); const names = [...new Set(seq)]; return names.length && names.every((n) => /^(page_view|user_engagement|scroll|session_start|first_visit)$/.test(n)) ? `Seuls des événements de navigation ont été observés (${names.join(', ')}) : aucun événement de conversion sur les pages visitées. Le parcours d'achat ou de réservation reste à contrôler.` : null; })(),
    list(m.legacyUa).length ? `Balise Universal Analytics ${m.legacyUa.join(', ')} toujours active : Google ne traite plus ces données depuis le 1er juillet 2024.` : null,
    list(m.ga4Properties).length > 1 ? ga4PropsTxt(s, m.ga4Properties) : null,
  ].filter(Boolean);

  // ---------- Limites ----------
  const limits = [
    'Diagnostic externe, sans accès aux back-offices, à partir de captures réseau du site dans plusieurs situations de consentement.',
    `Situations observées : ${['sans choix du visiteur', refuseTested ? 'après « Tout refuser »' : null, 'après acceptation'].filter(Boolean).join(', ')}${refuseTested ? '' : ' (refus non testé)'}.`,
    ...list(s.importWarnings).map((w) => w.replace(/ :.*$/, '') + ' : constats partiels.'),
    // Scénarios non vérifiés à la capture (bouton introuvable, choix non enregistré, acceptation sans effet visible)
    ...Object.entries(s.scenarioChecks || {}).filter(([, c]) => c.status !== 'ok').map(([k]) => `La situation ${{ preconsent: 'sans choix du visiteur', refuse: 'après refus des cookies', accept: 'après acceptation des cookies' }[k] || k} n'a pas pu être reproduite de façon fiable : les constats correspondants sont à confirmer.`),
    m.acceptApplied === false && !list(s.importWarnings).length ? 'La situation « après acceptation » n\'a pas pu être reproduite : les constats sur le Consent Mode, la collecte et les signaux publicitaires sont à confirmer.' : null,
    m.harSanitized ? 'Les captures ne contenaient pas les cookies : les constats sur les cookies et la durée de l\'identifiant visiteur sont à confirmer.' : null,
    'Seul le navigateur est observé : les envois faits ensuite par les serveurs (API de conversion, relais server-side) ne sont pas visibles.',
    (() => { const pg = [...new Set(Object.values(s.scenarios || {}).flatMap((x) => list(x.pages)))]; return pg.length <= 1 ? 'Seule la page d\'accueil a été analysée : les constats sur le parcours de conversion (formulaires, réservation, achat) restent à compléter.' : `Pages analysées : ${pg.map((u) => { try { const x = new URL(u); const h = x.hostname.replace(/^www\./, ''); return h === host(s.url) ? x.pathname : h + x.pathname; } catch (_) { return u; } }).join(', ')}.`; })(),
    'Aucun formulaire n\'a été rempli et aucun achat effectué : l\'envoi des leads, des achats et des conversions améliorées n\'est pas vérifié.',
  ].filter(Boolean);

  // ---------- Annexe : preuves observées (requêtes, cookies, points de collecte), pour vérification par les équipes du prospect ----------
  // Chemin sans paramètres d'URL (identifiants possibles) ; horodatage en heure de Paris.
  const reqTxt = (r) => String(r || '').replace(/[?#].*$/, '').slice(0, 90);
  const timeTxt = (t) => { try { return new Date(t).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' }); } catch (_) { return ''; } };
  const sec = (ms) => (ms == null ? '' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
  const annexReq = [
    ...list(tr.preConsent).map((t) => ({ t, when: 'Sans choix du visiteur' })),
    ...list(tr.afterRefuse).map((t) => ({ t, when: 'Après « Tout refuser »' })),
  ].filter((x) => x.t.proof && x.t.proof.request).map(({ t, when }) => ({ tool: cleanTool(t.tool), when, request: reqTxt(t.proof.request), delay: sec(t.proof.afterPageStartMs) + (t.proof.page ? ` · ${t.proof.page}` : ''), status: t.proof.status != null ? String(t.proof.status) : '', time: timeTxt(t.proof.time), calls: (t.calls || 0) + (t.loads || 0) }));
  const annexCookies = [
    ...list(tr.cookiesPreConsent).map((c) => ({ c, when: 'Sans choix du visiteur' })),
    ...list(tr.cookiesAfterRefuse).map((c) => ({ c, when: 'Après « Tout refuser »' })),
  ].map(({ c, when }) => ({ tool: cleanTool(c.tool), when, names: list(c.names).join(', '), domains: join(list(c.domains)) }));
  const annexPings = [
    ...list(tr.preConsentCookielessPings).map((x) => ({ tool: cleanTool(x.tool), when: 'Sans choix du visiteur', n: x.pings })),
    ...list(tr.afterRefuseCookielessPings).map((x) => ({ tool: cleanTool(x.tool), when: 'Après « Tout refuser »', n: x.pings })),
  ];
  const annexIncoh = Object.values(incoh.reduce((acc, x) => { const k = `${x.gcs}|${x.en || ''}`; (acc[k] = acc[k] || { gcs: x.gcs, en: x.en || 'non précisé', n: 0 }).n++; return acc; }, {}));
  const annexCollect = list(m.collection).filter((c) => c.endpoint).map((c) => ({ tool: cleanTool(c.tool), endpoint: `${c.endpoint}${c.path || ''}`, hits: c.hits || 0, events: list(c.events).slice(0, 6).join(', '), errors: c.errors ? `${c.errors} (HTTP ${list(c.errorCodes).join('/')})` : '0', evidence: proofTxt(c.evidence) }));
  // Élément de preuve en langage client (aucune mention de méthode ni d'outil d'analyse)
  function proofTxt(e) {
    e = String(e || '');
    const ip = (e.match(/IP (\d+\.\d+\.\d+\.\d+)/) || [])[1];
    if (/même plage|même IP/i.test(e)) return `Sous-domaine du site, même adresse IP que le site${ip ? ` (${ip})` : ''}`;
    if (/≠|différent/i.test(e) && ip) return `Sous-domaine du site, adresse IP différente du site (${ip}) : infrastructure tierce probable, à confirmer`;
    if (/sous-domaine|1st-party|first-party/i.test(e)) return 'Sous-domaine du site, hébergement à confirmer';
    if (/domaine tiers/i.test(e)) return 'Domaine de l\'éditeur (tiers)';
    return '';
  }
  const annex = { req: annexReq, cookies: annexCookies, pings: annexPings, incoh: annexIncoh, collect: annexCollect };

  // ---------- Constats normalisés (offres, score de prospection, mail d'approche) ----------
  const F = [];
  const add = (id, level, detail) => F.push({ id, level, detail: detail || null });
  const nonConfAds = nonConf.filter((r) => r.category === 'Ads');
  const nonConfCrm = nonConf.filter((r) => r.category === 'CRM/Email');
  // v0.37.13 : Google Analytics actif sans consentement = constat à part (pas d'exemption possible), plus rangé dans « autres traceurs (CRO, vidéo…) »
  const ga4Bad = rows1.filter((r) => r.bad && r.category === 'Analytics' && !r.analytics);
  const nonConfOther = rows1.filter((r) => r.bad && !r.analytics && !['Ads', 'CRM/Email', 'Media', 'Analytics'].includes(r.category));
  if (ga4Bad.length) add('ga4_no_consent', 'Élevé', join(ga4Bad.map((r) => r.tool)));
  if (nonConfAds.length) add('ads_no_consent', 'Élevé', join(nonConfAds.map((r) => r.tool)));
  if (nonConfCrm.length) add('crm_no_consent', 'Élevé', join(nonConfCrm.map((r) => r.tool)));
  if (nonConfOther.length) add('other_no_consent', 'Moyen', join(nonConfOther.map((r) => r.tool)));
  if (exemptTools.length) add('analytics_exemption', 'Moyen', join(exemptTools));
  if (rows1.some((r) => r.category === 'Media' && r.bad)) add('youtube_cookies', 'Faible');
  // v0.37.5 : Consent Mode en place sur une partie des balises Google seulement (détail par balise) → seules les balises fautives sont citées
  const cmBad = cbdList.filter((d) => ['not_conditioned', 'granted_before', 'none'].includes(d.verdict));
  const cmOk = cbdList.filter((d) => ['basic', 'advanced'].includes(d.verdict));
  const cmPages = (dest) => { const t = list(tr.preConsent).concat(list(tr.afterRefuse)).find((x) => brand(x.tool) === brand(dest === 'GA4' ? 'GA4' : dest)); return t && list(t.pages).length ? ` sur ${list(t.pages).slice(0, 2).join(', ')}` : ''; };
  if ((mode === 'non appliqué' || mode === 'absent') && cmBad.length && cmOk.length) add('consent_mode_partial', cmBad.some((d) => d.refuseBad) ? 'Élevé' : 'Moyen', `${cmBad.map((d) => `${d.dest}${list(d.ids).length ? ` ${d.ids[0]}` : ''} : ${d.pre || 0} envoi(s) avant tout choix${d.refuseBad ? `, ${d.refuseBad} après refus` : ''}${cmPages(d.dest)}`).join(' ; ')} ; ${join(cmOk.map((d) => d.dest))} respecte${cmOk.length > 1 ? 'nt' : ''} le choix du visiteur`);
  else if (mode === 'non appliqué' || mode === 'absent') add('consent_mode_absent', 'Élevé', mode === 'absent' ? 'aucun état de consentement transmis' : 'balises Google parties avant tout choix');
  if (missing.some((r) => /ad_user_data|ad_personalization/.test(r.signal))) add('consent_signals_missing', 'Élevé', missing.filter((r) => /ad_/.test(r.signal) && !/storage/.test(r.signal)).map((r) => r.signal).join(', '));
  if (unsetDest && unsetDest.length) add('consent_tags_unset', 'Élevé', join(unsetDest));
  if (missing.some((r) => /storage/.test(r.signal)) || /n'est plus envoyée/.test(String((checks.consent_default || {}).evidence || ''))) add('consent_default_missing', basicOnly ? 'Faible' : 'Moyen');
  if (incoh.length) add('consent_update_incoherent', 'Moyen', `${incoh.length} envoi(s)`);
  if (anyAdv) add('advanced_to_validate', 'Faible', advDest.length ? join(advDest) : null);
  if (ssOther) add('sgtm_other_ip', 'Moyen', ssOther.endpoint);
  else if (!ssOk && list(m.collection).some((c) => c.kind === 'analytics')) add('no_first_party', 'Moyen');
  if (arrival && arrival.utm && arrival.utm.bad) add('utm_lost', 'Moyen');
  if (arrival && arrival.landing && arrival.landing.bad) add('landing_unmeasured', 'Moyen');
  if (vid && vid.status === 'ko') add('safari_id', 'Moyen', safariShareTxt);
  if (r3bad.length) add('collect_errors', 'Élevé', join(r3bad.map((r) => r.item)));
  rows4.forEach((r) => {
    if (r.kind === 'meta') { if (r.state === 'doublon') add('meta_no_dedup', 'Moyen', 'pixel et passerelle Conversions API observés'); else add('meta_capi_unverified', 'Faible', r.state === 'pixel_sans_id' ? 'pixel sans identifiant d\'événement, aucun envoi serveur visible' : null); }
    if (/conversions améliorées/.test(r.item) && r.status !== 'En place') add('ec_unverified', 'Faible');
    if (/Partenaires/.test(r.item) && r.status === 'Optimisable') add('ads_partners_many', 'Faible', `${adsAccepted.length} partenaires`);
  });
  if (outside.some((x) => /aucun événement de conversion/.test(x))) add('no_conversion_seen', 'Moyen');
  if (list((m.gaEvents || {}).invalid).length) add('invalid_events', 'Faible');
  if (list(m.legacyUa).length) add('legacy_ua', 'Faible', m.legacyUa.join(', '));
  if (containers.length > 2) add('many_containers', 'Faible', `${containers.length} conteneurs`);
  const { FINDINGS, matchOffers } = require('./profile');
  const findings = F.map((f) => ({ ...f, ...FINDINGS[f.id] })).sort((a, b) => (WEIGHT[b.level] - WEIGHT[a.level]) || (b.media - a.media));
  // v0.37.13 : gestionnaire de balises chargé depuis un domaine tiers (bloqué par les bloqueurs : plus aucune balise ne part)
  const tms1pIds = (tmsFirstParty(s) || { ids: [] }).ids;
  const tmsThird = list((m.tags || {}).containers).filter((c) => ['GTM', 'Adobe Launch', 'Commander Act'].includes(c.type) && c.host && !String(c.host).toLowerCase().endsWith(domain.toLowerCase()) && !tms1pIds.includes(c.id));
  if (tmsThird.length && !F.some((f) => f.id === 'tms_third_party')) findings.push({ id: 'tms_third_party', level: 'Faible', detail: [...new Set(tmsThird.map((c) => c.host))].join(', '), ...FINDINGS.tms_third_party });
  findings.sort((a, b) => (WEIGHT[b.level] - WEIGHT[a.level]) || (b.media - a.media));
  const offers = matchOffers(findings, P);
  // Angle média : offres qui traitent des constats « campagnes » d'abord
  if (angle === 'media') { const mw = (o) => o.because.filter((f) => f.media).reduce((t, f) => t + WEIGHT[f.level], 0); offers.sort((a, b) => (a.because.length ? 0 : 1) - (b.because.length ? 0 : 1) || mw(b) - mw(a)); }
  const adsTools = [...new Set(adsAccepted.map((r) => r.tool))];

  // Ordre des axes selon l'angle du profil (les numéros d'axe suivent cet ordre)
  // v0.37.28 : ordre fixe du parcours cible, quel que soit l'angle (l'angle joue sur le mail et le classement des offres)
  const ORDER = [AXN.consent, AXN.cm, AXN.ads, AXN.collect];
  synth.sort((a, b) => ORDER.indexOf(a.axis) - ORDER.indexOf(b.axis));
  if (angle === 'media') synth.forEach((x) => { if (x.axis === AXN.consent && /mise en demeure/.test(x.impact)) x.impact += ' ; risque de devoir couper des balises en urgence'; });
  recos.sort((a, b) => ORDER.indexOf(a.axis) - ORDER.indexOf(b.axis) || PR.indexOf(a.p) - PR.indexOf(b.p));

  const overview = require('./overview').buildOverview({ s, m, cmp, rows: rows1, refuseTested });
  return { domain, date: s.capturedAt, cmp, words: require('./sites').wordsFor(s), overview, synth, cnilRef, positives, blocking, famRows, attention, sigRows, seqTxt, conseq2, rows3, rows4, recos, outside, limits, annex, angle, order: ORDER, findings, offers, adsTools, profile: { name: P.name, signature: P.signature } };
}

// v0.37.29 : rapport = enchaînement explicite, dans l'ordre :
//   1. les 4 étapes du parcours cible (buildCore ci-dessus, étapes dans core/report/*.js)
//   2. l'axe Performances et tests (core/report/perf.js)
//   3. le parcours de conversion enregistré (core/report/parcours.js)
//   4. le statut des étapes dans la synthèse (core/report/statuts.js)
const { addPerf, addPerfHtml, croHtml, psiHtml, conversionCheck, PERF_AXIS } = require('./report/perf');
const { addParcours, addParcoursHtml } = require('./report/parcours');
const { withTarget } = require('./report/statuts');
const { renderReportFull, renderReportModes } = require('./report/render');
const { applyReview, reviewKey } = require('./report/review');

function buildReport(s, profile) {
  let r = buildCore(s, profile);
  r = addPerf(r, s, profile);
  r = addParcours(r, s, profile);
  r.deadlines = require('./deadlines').deadlinesFor(s); // v0.37.45 : échéances à venir (information, pas un constat)
  return withTarget(r, s);
}

function renderReport(r, opts) {
  let html = renderReportModes(r, opts);   // détaillé + bascule Court / Détaillé
  html = addPerfHtml(html, r);              // section Performances et tests
  return addParcoursHtml(html, r);          // tableau du parcours de conversion
}

module.exports = { buildReport, renderReport, renderReportFull, croHtml, psiHtml, conversionCheck, PERF_AXIS, applyReview, reviewKey };
