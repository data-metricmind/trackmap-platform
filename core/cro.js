// cro.js — Outils d'optimisation de la conversion (module CRO focus, v0.34)
// Deux parties :
//   1. scanBody(url, type, text) : appelé PENDANT le scan sur chaque script / réponse JSON. Ne garde que des signaux
//      (mots-clés, expériences actives, réglages d'enregistrement de session), jamais le contenu. Le HAR n'a pas de corps
//      par défaut : c'est cette lecture ciblée qui rend visibles les outils pilotés par un module maison (ex. Statsig chez Amex).
//   2. analyzeCro(summary) : à partir du summary seul (hôtes tiers par scénario, signaux lus, erreurs de page) :
//      outils d'expérimentation (affectation, consentement, expériences, enregistrement de session),
//      stack CRO (analyse comportementale, voix du client, chat, performance réelle),
//      intégrations configurées chez un autre outil mais jamais chargées (ex. VWO cité dans la config ContentSquare).
// Règle : un outil n'est « présent » que si son script est chargé ou s'il envoie un appel. Une mention dans la
// configuration d'un autre outil est une « intégration configurée, non chargée », listée à part.

const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (_) { return ''; } };
const onHost = (h, list) => list.some((d) => h === d || h.endsWith(`.${d}`));

// ---------- Outils d'expérimentation ----------
// hosts : appels ou scripts chargés depuis l'éditeur ; keys : mots-clés trouvés dans un script (module maison inclus) ;
// cookies : cookie propre à l'outil (affectation du visiteur), relevé sans choix et après refus
// urlHint : un mot-clé ne vaut « outil présent » que dans un script dont l'adresse désigne l'outil ou un module d'expérimentation.
// Ailleurs (ex. window.ABTasty dans le conteneur Commander Act, adobe.target dans le s_code Adobe), c'est une simple mention.
// scriptHosts : domaines qui ne servent que le script (chargement sans envoi)
const EXPERIMENTATION = [
  { tool: 'Statsig', hosts: ['statsig.com', 'statsigapi.net', 'featuregates.org', 'prodregistryv2.org', 'statsigcdn.com'], keys: [/statsig-js-client/i, /statsig-server-core/i, /@statsig\//i, /\bstatsig\b/i], urlHint: /statsig|experiment/i },
  { tool: 'Adobe Target', hosts: ['tt.omtrdc.net'], keys: [/\badobe\.target\b/i, /\bmboxCreate\b/], urlHint: /(^|\/)at(\.min)?\.js|adobe-?target|\/target\/|experiment/i },
  { tool: 'Optimizely', hosts: ['optimizely.com'], keys: [/window\.optimizely\b/], cookies: /^optimizely/i, urlHint: /optimizely|experiment/i, scriptHosts: ['cdn.optimizely.com'] },
  { tool: 'VWO', hosts: ['visualwebsiteoptimizer.com', 'wingify.com', 'vwo.com'], keys: [/_vwo_code\b/, /window\._vwo_/], cookies: /^_vwo|^_vis_opt/, urlHint: /vwo|visualwebsiteoptimizer|experiment/i, scriptHosts: ['dev.visualwebsiteoptimizer.com'] },
  { tool: 'AB Tasty', hosts: ['abtasty.com'], keys: [/window\.ABTasty\b/], cookies: /^ABTasty/, urlHint: /abtasty|experiment/i, scriptHosts: ['try.abtasty.com', 'dcinfos-cache.abtasty.com'] },
  { tool: 'Kameleoon', hosts: ['kameleoon.eu', 'kameleoon.io', 'kameleoon.com'], scriptRe: /^[a-z0-9]{8,12}\.kameleoon\.(eu|io|com)$/, keys: [/window\.kameleoon\b/i], cookies: /^kameleoon/i, urlHint: /kameleoon|experiment/i }, // v0.37.24 : <siteCode>.kameleoon.eu ne sert que engine.js (script), les envois partent vers *-data.kameleoon.*
  { tool: 'Dynamic Yield', hosts: ['dynamicyield.com', 'dy-api.com', 'dy-api.eu'], keys: [/window\.DY\b/], cookies: /^_dy(id|s|_)/, urlHint: /dynamicyield|dy-api|experiment/i },
  { tool: 'Convert', hosts: ['convertexperiments.com', 'convert.com'], keys: [] },
  { tool: 'LaunchDarkly', hosts: ['launchdarkly.com'], keys: [/launchdarkly-js-client-sdk/i], urlHint: /launchdarkly|experiment|feature-?flag/i },
  { tool: 'Split', hosts: ['split.io'], keys: [/@splitsoftware\//i], urlHint: /split|experiment/i },
];

// ---------- Stack CRO (hors expérimentation) ----------
// [outil, domaines, domaines qui ne servent que le script (chargement sans collecte)]
const STACK = [
  { cat: 'Analyse comportementale / replay', tools: [
    ['ContentSquare', ['contentsquare.net', 'contentsquare.com'], ['ct.contentsquare.net', 't.contentsquare.net']], ['Hotjar', ['hotjar.com', 'hotjar.io'], ['static.hotjar.com', 'script.hotjar.com']], ['Microsoft Clarity', ['clarity.ms'], ['www.clarity.ms', 'scripts.clarity.ms']],
    ['Quantum Metric', ['quantummetric.com']], ['FullStory', ['fullstory.com']], ['Glassbox', ['glassboxdigital.io', 'glassbox.com']], ['Mouseflow', ['mouseflow.com']],
    ['Kleio', ['kleio.ai'], ['assets.kleio.ai']] ] },
  { cat: 'Voix du client', tools: [['Qualtrics', ['qualtrics.com']], ['Medallia', ['medallia.com', 'medallia.eu', 'kampyle.com']], ['Usabilla', ['usabilla.com']]] },
  { cat: 'Chat / assistance', tools: [['LivePerson', ['liveperson.net', 'lpsnmedia.net'], ['lptag.liveperson.net', 'accdn.lpsnmedia.net']], ['iAdvize', ['iadvize.com']], ['Zendesk', ['zendesk.com', 'zdassets.com']], ['Intercom', ['intercom.io', 'intercomcdn.com']]] },
  { cat: 'Performance réelle (RUM)', tools: [['Dynatrace', ['dynatrace.com'], ['js-cdn.dynatrace.com']], ['New Relic', ['nr-data.net', 'newrelic.com']], ['Datadog RUM', ['browser-intake-datadoghq.com', 'browser-intake-datadoghq.eu']], ['SpeedCurve', ['speedcurve.com']]] },
];

// Noms d'outils tels qu'ils apparaissent comme clés dans la configuration d'intégrations d'un autre outil
const INTEGRATION_KEY = { vwo: 'VWO', abtasty: 'AB Tasty', kameleoon: 'Kameleoon', optimizely: 'Optimizely', dynamicyield: 'Dynamic Yield', adobetarget: 'Adobe Target', target: 'Adobe Target', statsig: 'Statsig', qualtrics: 'Qualtrics', medallia: 'Medallia', hotjar: 'Hotjar', dynatrace: 'Dynatrace', liveperson: 'LivePerson', clarity: 'Microsoft Clarity', fullstory: 'FullStory', quantummetric: 'Quantum Metric' };

// ---------- 1. Lecture ciblée pendant le scan ----------
const MAX_TEXT = 3e6;
function scanBody(url, type, text) {
  if (!text || text.length > MAX_TEXT) return null;
  const out = { url: String(url).replace(/[?#].*$/, '').slice(0, 160) };
  // Mots-clés d'outils d'expérimentation dans un script (outil chargé par un module maison)
  if (/script|javascript/i.test(type || '')) {
    const keys = EXPERIMENTATION.filter((t) => t.keys.some((re) => re.test(text))).map((t) => t.tool);
    if (keys.length) out.keys = keys;
    // Configuration d'intégrations d'un autre outil : clés d'outils listées (ex. ContentSquare CS_INTEGRATIONS_CONF)
    const conf = text.match(/INTEGRATIONS?_CONF\w*\s*[=:]\s*\{[\s\S]{0,4000}?\}\s*;/);
    if (conf) {
      const names = [...conf[0].matchAll(/["']?([a-z][a-zA-Z]{2,20})["']?\s*:\s*\{/g)].map((m) => INTEGRATION_KEY[m[1].toLowerCase()]).filter(Boolean);
      if (names.length) out.integrations = [...new Set(names)];
    }
    if (/experiment/i.test(url) && !out.keys) out.experimentHint = true;
  }
  // Réponse d'initialisation d'un outil d'expérimentation (forme Statsig : feature_gates + dynamic_configs)
  if (/json|javascript|text/i.test(type || '') && /"dynamic_configs"\s*:/.test(text) && /"feature_gates"\s*:/.test(text)) {
    try {
      const j = JSON.parse(text);
      const init = (j && j.dynamic_configs ? j : Object.values(j || {}).find((v) => v && v.dynamic_configs)) || null;
      if (init) {
        const experiments = Object.values(init.dynamic_configs || {}).filter((c) => c && c.is_experiment_active)
          .map((c) => ({ name: Object.keys(c.value || {})[0] || c.rule_id || 'sans nom', group: c.group_name || null, inExperiment: !!c.is_user_in_experiment }));
        const sdk = JSON.stringify(init.sdkInfo || init.sdkParams || init.evaluated_keys || '').match(/statsig-server-core[\w-]*|statsig-[\w-]*sdk[\w-]*/i);
        out.init = {
          tool: 'Statsig',
          sdk: (init.sdkInfo && init.sdkInfo.sdkType) || (sdk ? sdk[0] : null),
          serverSide: /server/i.test(JSON.stringify(init.sdkInfo || init.sdkType || '')) || /server-core/i.test(text),
          gates: Object.keys(init.feature_gates || {}).length,
          experiments,
          recording: init.can_record_session !== undefined || init.session_recording_rate !== undefined ? {
            allowed: !!init.can_record_session && !init.recording_blocked,
            rate: init.session_recording_rate != null ? Number(init.session_recording_rate) : null,
            privacy: (init.session_recording_privacy_settings || {}).privacy_mode || null,
          } : null,
        };
      }
    } catch (_) { /* réponse non JSON : ignorée */ }
  }
  return out.keys || out.integrations || out.init || out.experimentHint ? out : null;
}

// ---------- 2. Analyse à partir du summary ----------
const SCEN = ['preconsent', 'refuse', 'accept'];
// Qui charge l'outil : le gestionnaire de balises ou le code de la page (initiateurs réseau relevés au scan, measurement.tags.tools)
const toolKey = (t) => String(t || '').replace(/\s*\(.*\)\s*/g, '').replace(/^(microsoft|ms)\s+/i, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function loadedByOf(s, tool) {
  const t = (((s.measurement || {}).tags || {}).tools || []).find((x) => toolKey(x.tool) === toolKey(tool));
  return t && t.loadedBy && !/non résolu/.test(t.loadedBy) ? t.loadedBy : null;
}
function analyzeCro(s) {
  const sc = s.scenarios || {};
  const hostsOf = (k) => (sc[k] ? (sc[k].thirdPartyHosts || []).map((h) => String(h).toLowerCase()) : []);
  const sigOf = (k) => (sc[k] && sc[k].cro ? sc[k].cro : []);
  const errsOf = (k) => (sc[k] ? sc[k].errors || [] : []);
  const where = (test) => Object.fromEntries(SCEN.filter((k) => sc[k]).map((k) => [k, test(k)]));
  const allSig = SCEN.flatMap(sigOf);

  // Outils d'expérimentation
  const experimentation = [];
  EXPERIMENTATION.forEach((t) => {
    const own = (x) => (x.init && x.init.tool === t.tool) || ((x.keys || []).includes(t.tool) && (!t.urlHint || t.urlHint.test(x.url)));
    const byHost = where((k) => hostsOf(k).some((h) => onHost(h, t.hosts)));
    const byKey = where((k) => sigOf(k).some(own));
    const seen = where((k) => byHost[k] || byKey[k]);
    if (!Object.values(seen).some(Boolean)) return;
    // Nature de la présence par situation : envoi vers l'éditeur (collecte) ou script seul (domaine de script, module maison)
    const kind = where((k) => { const hs = hostsOf(k).filter((h) => onHost(h, t.hosts)); return hs.some((h) => !(t.scriptHosts || []).includes(h) && !(t.scriptRe && t.scriptRe.test(h))) ? 'collecte' : seen[k] ? 'script' : false; });
    const init = allSig.map((x) => x.init).find((x) => x && x.tool === t.tool) || null;
    // Message « Missing consent to fetch experiments » : rattaché à l'outil chargé par un module d'expérimentation ou dont la réponse d'initialisation a été lue
    const fromExpModule = allSig.some((x) => x.init ? x.init.tool === t.tool : (x.keys || []).includes(t.tool) && /experiment/i.test(x.url));
    const consentErr = fromExpModule && SCEN.some((k) => errsOf(k).some((e) => /missing consent.*experiment|experiment.*consent/i.test(e)));
    // Cookie de l'outil déposé sans choix ou après refus (ex. kameleoonVisitorCode) : le script attend peut-être le consentement, pas l'affectation
    const ck = t.cookies ? [...new Set(['preconsent', 'refuse'].flatMap((k) => (sc[k] ? sc[k].cookies || [] : []).map((c) => c.name).filter((n) => t.cookies.test(n))))] : [];
    const beforeChoice = ['preconsent', 'refuse'].filter((k) => sc[k]);
    const onlyAfter = sc.accept && seen.accept && beforeChoice.length && beforeChoice.every((k) => !seen[k]);
    // Script chargé avant le choix, mais aucun envoi ni cookie avant acceptation : l'outil attend le consentement pour agir
    const scriptOnlyBefore = sc.accept && kind.accept === 'collecte' && beforeChoice.length && beforeChoice.every((k) => kind[k] !== 'collecte') && beforeChoice.some((k) => kind[k] === 'script');
    const waitsConsent = !ck.length && (consentErr || onlyAfter || scriptOnlyBefore);
    const viaHouse = !Object.values(byHost).some(Boolean);
    experimentation.push({
      tool: t.tool,
      seen,
      kind,
      loadedBy: loadedByOf(s, t.tool),
      loading: viaHouse ? 'module maison (script du site)' : 'script de l\'éditeur',
      assignment: init ? (init.serverSide ? 'serveur' : 'navigateur') : viaHouse ? 'à confirmer (module maison)' : 'navigateur',
      waitsConsent: waitsConsent ? true : seen.preconsent || ck.length ? false : null,
      consentEvidence: ck.length ? `cookie ${ck.join(', ')} déposé sans choix du visiteur${seen.preconsent ? '' : ', scripts chargés après acceptation'}` : consentErr ? 'message de la page « Missing consent to fetch experiments »' : scriptOnlyBefore ? 'script chargé sans choix du visiteur, aucun envoi ni cookie avant acceptation' : waitsConsent ? 'chargé seulement après acceptation' : kind.preconsent === 'collecte' || kind.refuse === 'collecte' ? 'envois sans choix du visiteur' : seen.preconsent ? 'chargé sans choix du visiteur' : null,
      experiments: init ? init.experiments : [],
      recording: init ? init.recording : null,
      sdk: init ? init.sdk : null,
    });
  });
  // Chargement par le gestionnaire de balises : la variante peut s'afficher après la page d'origine (clignotement), à confirmer en navigation
  experimentation.forEach((x) => {
    if (!x.loadedBy) return;
    if (x.loadedBy === 'code de la page') { x.loading = `${x.loading}, chargé en direct par la page`; return; }
    x.loading = `${x.loading}, chargé par ${x.loadedBy}`;
    x.flickerRisk = true;
  });
  // Signal de secours : module « experiment » sans outil identifié
  if (!experimentation.length && (allSig.some((x) => x.experimentHint) || SCEN.some((k) => errsOf(k).some((e) => /experiment/i.test(e))))) {
    const fseen = where((k) => sigOf(k).some((x) => x.experimentHint) || errsOf(k).some((e) => /experiment/i.test(e)));
    const fAfter = sc.accept && fseen.accept && ['preconsent', 'refuse'].filter((k) => sc[k]).every((k) => !fseen[k]);
    experimentation.push({ tool: 'Outil d\'expérimentation probable, non identifié', seen: fseen, loading: 'module maison (script du site)', assignment: 'à confirmer', waitsConsent: SCEN.some((k) => errsOf(k).some((e) => /consent/i.test(e) && /experiment/i.test(e))) || fAfter || null, scripts: [...new Set(allSig.filter((x) => x.experimentHint).map((x) => x.url.split('/').pop()))].slice(0, 3), consentEvidence: SCEN.some((k) => errsOf(k).some((e) => /missing consent.*experiment/i.test(e))) ? 'message de la page « Missing consent to fetch experiments »' : fAfter ? 'chargé seulement après acceptation' : null, experiments: [], recording: null });
  }

  // Stack CRO
  const stack = [];
  // seen[scénario] = 'collecte' (appel vers un domaine de collecte) | 'script' (script chargé seulement) | false
  STACK.forEach(({ cat, tools }) => tools.forEach(([tool, hosts, scriptHosts = []]) => {
    const seen = where((k) => { const hs = hostsOf(k).filter((h) => onHost(h, hosts)); return !hs.length ? false : hs.some((h) => !scriptHosts.includes(h)) ? 'collecte' : 'script'; });
    if (Object.values(seen).some(Boolean)) stack.push({ category: cat, tool, seen, loadedBy: loadedByOf(s, tool), beforeChoice: seen.preconsent === 'collecte' || seen.refuse === 'collecte', loadedOnlyBeforeChoice: [seen.preconsent, seen.refuse].includes('script') && seen.preconsent !== 'collecte' && seen.refuse !== 'collecte' });
  }));

  // Intégrations configurées chez un autre outil mais jamais chargées
  const present = new Set([...experimentation.map((x) => x.tool), ...stack.map((x) => x.tool)]);
  const configured = {};
  allSig.forEach((x) => (x.integrations || []).forEach((tool) => {
    if (present.has(tool)) return;
    const via = (STACK.flatMap((g) => g.tools).find(([, hs]) => onHost(host(`https://${x.url.replace(/^https?:\/\//, '')}`), hs)) || [])[0] || host(`https://${x.url.replace(/^https?:\/\//, '')}`);
    (configured[tool] = configured[tool] || new Set()).add(via);
  }));
  EXPERIMENTATION.forEach((t) => allSig.forEach((x) => {
    if (present.has(t.tool) || !(x.keys || []).includes(t.tool) || (t.urlHint && t.urlHint.test(x.url))) return;
    (configured[t.tool] = configured[t.tool] || new Set()).add(`code de ${x.url.split('/').pop() || host(x.url)}`);
  }));
  const integrationsConfigured = Object.entries(configured).map(([tool, via]) => ({ tool, via: [...via].join(', '), status: 'intégration configurée, non chargée' }));

  return { experimentation, stack, integrationsConfigured };
}

// ---------- 3. Mesurabilité des tests (lot 3) ----------
// À partir des outils détectés et des hypothèses de perte déjà calculées (core/loss.js) : quelle part du trafic est testable,
// l'affectation tient-elle dans le temps sur Safari, les résultats peuvent-ils être lus dans les autres outils.
// Chaque point dit d'où vient le chiffre ; rien n'est affirmé sur ce qui ne se voit pas depuis le navigateur.
function measurability(s, cro) {
  const c = cro || analyzeCro(s);
  const m = s.measurement || {}; const L = m.loss || {};
  const tools = c.experimentation.filter((x) => !/non identifié/.test(x.tool));
  const exp = c.experimentation;
  const items = [];
  // Part du trafic testable
  let refus = null; let src = null;
  if (L.calibrated && L.inputs && L.inputs.refusPct != null) { refus = Number(L.inputs.refusPct) / 100; src = 'taux de refus du site'; }
  else { try { const B = require('./benchmarks').consentRefusal; if (B && B.value) { refus = B.value; src = `taux de refus moyen en France (${String(B.source || '').split(' (')[0]}), à recaler`; } } catch (_) { /* pas de référence */ } }
  if (!exp.length) { items.push({ id: 'no_test_tool', level: 'Faible', label: 'Aucun outil de test observé sur les pages analysées', detail: 'Les tests peuvent tourner sur d\'autres pages, côté serveur sans trace dans le navigateur, ou être absents : à confirmer en atelier.' }); }
  const waits = exp.filter((x) => x.waitsConsent === true); const free = exp.filter((x) => x.waitsConsent === false);
  if (waits.length) items.push({ id: 'tests_consent_only', level: 'Moyen', label: `Tests limités aux visiteurs qui acceptent les cookies (${waits.map((x) => x.tool).join(', ')})`, detail: `${refus != null ? `Environ ${Math.round(refus * 100)} % du trafic n'entre jamais dans les tests (${src}). ` : ''}Les résultats décrivent les visiteurs qui acceptent, qui ne se comportent pas forcément comme les autres : à garder en tête avant de généraliser un gain.`, value: refus });
  if (free.length) items.push({ id: 'tests_without_consent', level: 'Moyen', label: `Outil de test actif sans choix du visiteur (${free.map((x) => x.tool).join(', ')})`, detail: 'Tous les visiteurs peuvent être testés, mais le dépôt de cookies ou les envois avant le choix exposent à un risque de conformité.' });
  // Durée de l'affectation sur Safari
  const share = L.visitorId && L.visitorId.share > 0 ? L.visitorId.share : null;
  const browserSide = tools.filter((x) => x.assignment === 'navigateur'); const serverSide = tools.filter((x) => x.assignment === 'serveur'); const unknown = exp.filter((x) => !['navigateur', 'serveur'].includes(x.assignment));
  if (browserSide.length) items.push({ id: 'safari_reassign', level: 'Moyen', label: `Affectation des variantes dans le navigateur (${browserSide.map((x) => x.tool).join(', ')}) : limitée à 7 jours sur Safari`, detail: `Le cookie d'affectation posé en JavaScript expire au bout de 7 jours sans visite sur Safari${share ? ` (≈ ${Math.round(share * 100)} % du trafic, ${L.calibrated ? 'part Safari du site' : 'part moyenne en France'})` : ''} : un visiteur qui revient après 7 jours peut changer de variante, ce qui brouille les tests longs et les parcours de décision lents.` });
  if (serverSide.length) items.push({ id: 'server_assign', level: 'Faible', label: `Affectation des variantes par le serveur (${serverSide.map((x) => x.tool).join(', ')})`, detail: 'Non concernée par la limite de 7 jours de Safari si l\'identifiant du visiteur est posé par le serveur du site : à confirmer.' });
  if (unknown.length) items.push({ id: 'assign_unknown', level: 'Faible', label: `Mode d'affectation à confirmer (${unknown.map((x) => x.tool).join(', ')})`, detail: 'Module maison : impossible de dire depuis le navigateur si l\'affectation résiste à la limite de 7 jours de Safari.' });
  const flick = tools.filter((x) => x.flickerRisk);
  if (flick.length) items.push({ id: 'flicker_risk', level: 'Moyen', label: `Outil de test chargé par le gestionnaire de balises (${flick.map((x) => `${x.tool} via ${x.loadedBy}`).join(', ')})`, detail: 'La page d\'origine peut s\'afficher un instant avant la variante (clignotement), ce qui fausse les résultats : à vérifier en navigation, et à comparer avec un chargement direct dans la page.' });
  // Lecture des résultats dans les autres outils
  const replay = c.stack.filter((x) => /comportementale/.test(x.category));
  // Cartes de chaleur et enregistrements : sur quels visiteurs ?
  const replayAfter = replay.filter((x) => x.seen.accept === 'collecte' && !x.beforeChoice); const replayBefore = replay.filter((x) => x.beforeChoice);
  if (replayAfter.length) items.push({ id: 'replay_consent_only', level: 'Faible', label: `Cartes de chaleur et enregistrements limités aux visiteurs qui acceptent (${replayAfter.map((x) => x.tool).join(', ')})`, detail: `${refus != null ? `Environ ${Math.round(refus * 100)} % des visiteurs n'y figurent pas (${src}). ` : ''}Biais d'échantillon à garder en tête pour lire les zones cliquées et la profondeur de lecture.` });
  if (replayBefore.length) items.push({ id: 'replay_without_consent', level: 'Moyen', label: `Analyse comportementale active sans choix du visiteur (${replayBefore.map((x) => x.tool).join(', ')})`, detail: 'Échantillon complet, mais la recommandation de la CNIL sur le rejeu de session demande un consentement préalable : point de conformité traité dans l\'axe consentement.' });
  if (exp.length && replay.length) items.push({ id: 'analysis_tools', level: 'Faible', label: `Analyse comportementale disponible pour lire les tests (${replay.map((x) => x.tool).join(', ')})`, detail: `Les variantes peuvent être comparées dans ${replay.map((x) => x.tool).join(', ')} si l'intégration avec l'outil de test est activée : à vérifier dans les deux outils.${c.integrationsConfigured.length ? ` Intégrations citées sans chargement observé : ${c.integrationsConfigured.map((x) => x.tool).join(', ')}.` : ''}` });
  return items;
}

// ---------- 4. Pré-score de maturité (lot 4) : usage interne, jamais dans le rapport client ----------
// Axes « Outils » et « Mesure » de la grille de maturité CRO, de 0 à 5, avec la règle appliquée. Les autres axes se notent en atelier.
function maturity(s, cro) {
  const c = cro || analyzeCro(s); const m = s.measurement || {};
  const named = c.experimentation.filter((x) => !/non identifié/.test(x.tool)); const anyTest = c.experimentation.length > 0;
  const has = (re) => c.stack.some((x) => re.test(x.category));
  const replay = has(/comportementale/); const voc = has(/Voix/); const rum = has(/RUM/); const chat = has(/Chat/);
  const serverTest = named.some((x) => x.assignment === 'serveur');
  const integ = c.integrationsConfigured.length > 0 || (anyTest && replay);
  const T = [
    [5, serverTest && replay && voc && rum && integ, 'test côté serveur + analyse comportementale + voix du client + performance réelle + intégrations visibles'],
    [4, serverTest && replay && voc, 'test côté serveur + analyse comportementale + voix du client'],
    [3, anyTest && replay, 'outil de test (navigateur ou non identifié) + analyse comportementale'],
    [2, anyTest || replay, 'outil de test seul ou analyse comportementale seule'],
    [1, voc || rum || chat, 'outils d\'écoute ou de suivi (voix du client, chat, performance réelle) sans test ni analyse comportementale'],
    [0, true, 'aucun outil CRO observé'],
  ].find(([, ok]) => ok);
  const seen = [...c.experimentation.map((x) => x.tool), ...c.stack.map((x) => x.tool)];
  // Mesure : fiabilité de la collecte de la mesure d'audience principale
  const coll = (m.collection || []).filter((x) => x.kind === 'analytics');
  const sc = coll.map((x) => x.scenario); const checks = Object.fromEntries(((m.combo || {}).checks || []).map((x) => [x.id, x.status]));
  const firstParty = sc.some((x) => /^(D|E|S3)$/.test(x)); const cname = sc.some((x) => /^(B|C|S1|S2)$/.test(x));
  const errors = coll.some((x) => x.errors > 0); const conv = !((m.gaEvents || {}).sequence || []).length ? null : ((m.gaEvents.sequence || []).some((x) => !/^(page_view|user_engagement|scroll|session_start|first_visit)$/.test(x.en || '')));
  const vid = checks.visitor_id === 'ok';
  const M = [
    [5, firstParty && !errors && vid && conv !== false, 'collecte sur le domaine et l\'infrastructure du site, sans erreur, identifiant visiteur serveur conservé 13 mois'],
    [4, firstParty && !errors, 'collecte sur le domaine et l\'infrastructure du site, sans erreur'],
    [3, (firstParty || cname) && !errors, 'collecte via un sous-domaine du site (CNAME ou relais), sans erreur'],
    [2, coll.length && !errors, 'collecte directe vers l\'éditeur (domaine tiers), sans erreur'],
    [1, coll.length > 0, 'mesure d\'audience présente, avec des envois rejetés'],
    [0, true, 'aucune mesure d\'audience observée'],
  ].find(([, ok]) => ok);
  return {
    tools: { score: T[0], rule: T[2], seen },
    measure: { score: M[0], rule: M[2], seen: coll.map((x) => `${x.tool} (${x.scenario})`) },
    scale: 'Outils : 0 aucun · 1 écoute ou suivi seul · 2 test ou analyse comportementale seul · 3 test + analyse · 4 test serveur + analyse + voix du client · 5 idem + performance réelle et intégrations. Mesure : 0 aucune · 1 envois rejetés · 2 domaine tiers · 3 sous-domaine · 4 infrastructure du site · 5 idem + identifiant serveur 13 mois.',
    note: 'Pré-score externe, à confirmer en atelier. Axes non notés ici : stratégie, organisation, process de test, culture.',
  };
}

// ---------- 5. Questions de cadrage déduites (lot 4) ----------
// Liste standard de cadrage CRO : chaque question est soit couverte par le scan (à retirer), soit reformulée à partir d'un constat,
// soit à poser telle quelle. La liste est à aligner sur le questionnaire de cadrage de l'agence.
const QUESTIONS = [
  { id: 'objective', q: 'Quel est l\'objectif principal du site, et quelle conversion suivez-vous ?' },
  { id: 'tools', q: 'Quels outils utilisez-vous pour tester et analyser vos pages ?' },
  { id: 'test_tool', q: 'Avez-vous un outil d\'A/B test, et qui l\'utilise ?' },
  { id: 'test_volume', q: 'Combien de tests lancez-vous par trimestre, et quelle part est gagnante ?' },
  { id: 'test_consent', q: 'Vos tests portent-ils sur tous les visiteurs ?' },
  { id: 'test_reading', q: 'Comment lisez-vous les résultats d\'un test (outil de test, analytics, analyse comportementale) ?' },
  { id: 'heatmaps', q: 'Utilisez-vous des cartes de chaleur ou des enregistrements de session ?' },
  { id: 'voc', q: 'Recueillez-vous l\'avis des visiteurs sur le site (enquêtes, avis) ?' },
  { id: 'perf', q: 'Suivez-vous la vitesse de vos pages ?' },
  { id: 'measure', q: 'Faites-vous confiance aux chiffres de votre outil de mesure d\'audience ?' },
  { id: 'roadmap', q: 'Qui décide des priorités d\'optimisation, et sur quels critères ?' },
];
function questions(s, cro, measure) {
  const c = cro || analyzeCro(s); const items = measure || measurability(s, c);
  const names = (arr) => arr.map((x) => x.tool).join(', ');
  const tests = c.experimentation.filter((x) => !/non identifié/.test(x.tool)); const anyTest = c.experimentation.length > 0;
  const replay = c.stack.filter((x) => /comportementale/.test(x.category)); const voc = c.stack.filter((x) => /Voix/.test(x.category)); const rum = c.stack.filter((x) => /RUM/.test(x.category));
  const id = (k) => items.some((x) => x.id === k);
  const out = { covered: [], reformulated: [], ask: [] };
  const cover = (k, why) => out.covered.push({ id: k, q: QUESTIONS.find((x) => x.id === k).q, why });
  const reform = (k, q) => out.reformulated.push({ id: k, q });
  const ask = (k) => out.ask.push({ id: k, q: QUESTIONS.find((x) => x.id === k).q });
  const ctx = s.context || {};
  if (ctx.objective) cover('objective', `objectif indiqué au lancement : ${ctx.objective}${ctx.conversion ? `, conversion ${ctx.conversion}` : ''}`); else ask('objective');
  if (c.experimentation.length || c.stack.length) cover('tools', `outils observés : ${[...names(c.experimentation) ? [names(c.experimentation)] : [], names(c.stack)].filter(Boolean).join(', ')}`); else ask('tools');
  if (tests.length) reform('test_tool', `Nous avons noté que ${names(tests)} est en place : qui lance les tests aujourd'hui, et vos équipes peuvent-elles en lancer elles-mêmes ?`);
  else if (anyTest) reform('test_tool', 'Une plateforme d\'expérimentation maison semble en place : laquelle, et qui peut y lancer des tests ?');
  else ask('test_tool');
  ask('test_volume');
  if (id('tests_consent_only')) reform('test_consent', 'Vos tests ne portent que sur les visiteurs qui acceptent les cookies : avez-vous mesuré si ces visiteurs se comportent comme les autres ?');
  else if (id('tests_without_consent')) reform('test_consent', 'Votre outil de test agit avant le choix du visiteur : ce point a-t-il été validé avec votre DPO ?');
  else if (anyTest) ask('test_consent');
  if (anyTest && replay.length) reform('test_reading', `Lisez-vous les résultats de vos tests dans ${names(replay)} ? L'intégration avec l'outil de test est-elle activée ?`);
  else if (anyTest) ask('test_reading');
  if (replay.length) cover('heatmaps', `${names(replay)} observé${replay.length > 1 ? 's' : ''}`); else ask('heatmaps');
  if (voc.length) reform('voc', `${names(voc)} est en place : comment les retours des visiteurs alimentent-ils vos priorités d'optimisation ?`); else ask('voc');
  if (rum.length) reform('perf', `${names(rum)} mesure la performance réelle : qui suit ces chiffres, et avec quels seuils d'alerte ?`);
  else if (s.psi && (s.psi.results || []).some((x) => x.page || x.origin)) reform('perf', 'Les Core Web Vitals de vos visiteurs sont disponibles publiquement : les suivez-vous, et qui s\'en charge ?');
  else ask('perf');
  const mat = maturity(s, c);
  if (mat.measure.score >= 1) reform('measure', mat.measure.score <= 2 ? 'Votre mesure d\'audience passe par le domaine de l\'éditeur : avez-vous comparé ses chiffres à ceux de votre back-office ?' : 'Avez-vous comparé les chiffres de votre mesure d\'audience à ceux de votre back-office (leads, ventes) ?');
  else ask('measure');
  ask('roadmap');
  return out;
}

module.exports = { scanBody, analyzeCro, measurability, maturity, questions, QUESTIONS, EXPERIMENTATION, STACK };
