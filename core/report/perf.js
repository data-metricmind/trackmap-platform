// report/perf.js — Axe Performances et tests : outils de test, Core Web Vitals, poids des balises (constats, recommandations, section du rapport).
// Extrait de core/report.js (v0.37.29) sans changement de comportement.
const { esc, AXN } = require('./util');

// ---------- Outils d'optimisation de la conversion (v0.34, module CRO) ----------
// v0.37 : axe « Performances et capacité à tester » (constats déterministes, recommandations, offre), affiché si le scan apporte des mesures.
// Un outil cité dans la configuration d'un autre n'est jamais présenté comme en place.
// v0.37 : axe « Performances et capacité à tester » du rapport. Uniquement des constats déterministes (mesures du scan,
// Core Web Vitals de visiteurs réels, seuils publiés par Google), jamais de jugement sur le design ou les textes.
const PERF_AXIS = AXN.perf;
const CWV_GOOD = { lcpMs: 2500, inpMs: 200, cls: 0.1 }; // seuils « bon » publiés par Google (web.dev/vitals)
function perfFindings(s, cro, measure, perf, psi) {
  const F = []; const recos = []; const add = (id, level, detail) => F.push({ id, level, detail: detail || null });
  const fmt = (k, v) => (k === 'lcpMs' ? `${(v / 1000).toFixed(1).replace('.', ',')} s` : k === 'inpMs' ? `${v} ms` : String(v).replace('.', ','));
  const LBL = { lcpMs: 'affichage du contenu principal (LCP)', inpMs: 'réactivité (INP)', cls: 'stabilité (CLS)' };
  // Core Web Vitals : page d'arrivée sur mobile, données de visiteurs réels (page, sinon site entier)
  const mob = psi ? (psi.results || []).find((x) => !x.error && x.strategy === 'mobile' && (x.page || x.origin)) : null;
  if (mob) {
    const fd = mob.page || mob.origin;
    const bad = Object.keys(CWV_GOOD).filter((k) => fd[k] && fd[k].p75 > CWV_GOOD[k]);
    if (bad.length) {
      add('perf_cwv_poor', bad.some((k) => fd[k].category === 'mauvais') ? 'Élevé' : 'Moyen', bad.map((k) => `${LBL[k]} ${fmt(k, fd[k].p75)}`).join(', '));
      recos.push({ axis: PERF_AXIS, p: 'P2', action: `Améliorer sur mobile ${bad.map((k) => `${LBL[k]} : ${fmt(k, fd[k].p75)} pour vos visiteurs (75e percentile), seuil « bon » de Google ${fmt(k, CWV_GOOD[k])}`).join(' ; ')}.`, owner: 'Équipe web' });
    }
  }
  // Outils tiers chargés avant l'affichage de la page d'arrivée (poids transféré mesuré)
  const acc = perf && perf.scenarios ? perf.scenarios.accept : null;
  // v0.37.4 : gestionnaire de balises et CMP exclus (nécessaires au site et au consentement) ; seules les balises marketing, de test ou d'analyse comptent
  const NEEDED = ['Gestion des balises', 'Gestion du consentement'];
  const before = acc && acc.beforeDisplay ? acc.beforeDisplay.filter((x) => !NEEDED.includes(x.category)) : [];
  const beforeBytes = before.reduce((t, x) => t + (x.bytes || 0), 0);
  if (beforeBytes >= 300 * 1024) {
    const ko = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.round(b / 1024)} Ko`);
    add('perf_heavy_third_party', beforeBytes >= 1048576 ? 'Moyen' : 'Faible', `${ko(beforeBytes)} avant l'affichage (${before.slice(0, 3).map((x) => x.tool).join(', ')})`);
    recos.push({ axis: PERF_AXIS, p: 'P3', action: `Décaler dans le gestionnaire de balises le déclenchement des balises chargées avant l'affichage de la page d'arrivée (${before.slice(0, 4).map((x) => `${x.tool} ${ko(x.bytes)}`).join(', ')}) : après l'affichage de la page ou après le choix du visiteur, et retirer celles qui ne servent plus.`, owner: 'Équipe tag management' });
  }
  // Capacité à tester et échantillon d'analyse (points de mesurabilité de core/cro.js)
  const has = (id) => (measure || []).find((x) => x.id === id);
  const tools = (re) => { const x = has(re); return x ? (x.label.match(/\(([^)]+)\)/) || [])[1] || null : null; };
  if (has('tests_without_consent')) { add('tests_without_consent', 'Moyen', tools('tests_without_consent')); recos.push({ axis: PERF_AXIS, p: 'P2', action: `Conditionner l'outil de test (${tools('tests_without_consent')}) au choix du visiteur, ou faire valider son fonctionnement sans consentement par votre DPO.`, owner: 'DPO + équipe CRO' }); }
  if (has('tests_consent_only')) add('tests_consent_only', 'Faible', tools('tests_consent_only'));
  if (has('safari_reassign')) { add('test_safari_reassign', 'Faible', tools('safari_reassign')); recos.push({ axis: PERF_AXIS, p: 'P2', action: 'Faire poser l\'identifiant d\'affectation des tests par le serveur du site, pour qu\'un visiteur Safari garde la même variante au-delà de 7 jours.', owner: 'Équipe CRO + équipe data' }); }
  if (has('flicker_risk')) { add('test_flicker_risk', 'Faible', tools('flicker_risk')); recos.push({ axis: PERF_AXIS, p: 'P2', action: 'Vérifier en navigation que la page d\'origine ne s\'affiche pas avant la variante ; si c\'est le cas, charger l\'outil de test directement dans la page plutôt que par le gestionnaire de balises.', owner: 'Équipe CRO' }); }
  if (has('replay_consent_only')) add('replay_sample_partial', 'Faible', tools('replay_consent_only'));
  // v0.37.4 : l'absence d'outil de test n'est pas un constat (beaucoup de sites n'en ont pas, à juste titre) : rien n'est recommandé
  return { F, recos };
}
// Conversion attendue (contexte saisi au lancement du scan) : observée ou non dans les envois de mesure. Jamais conclue absente :
// le scan ne remplit aucun formulaire, une conversion qui part à la soumission ne peut pas être vue.
function conversionCheck(s) {
  const c = s.context || {}; const conv = String(c.conversion || '').trim();
  if (!conv) return null;
  if (/[\/.]/.test(conv) && !/^[a-z0-9_]+$/i.test(conv)) return { conv, text: `Page de confirmation indiquée (${conv}) : non visitée par le diagnostic, qui ne soumet aucun formulaire. Le déclenchement de la conversion reste à vérifier sur un parcours complet.` };
  const names = new Set();
  Object.values(s.scenarios || {}).forEach((x) => (x.googleHits || []).forEach((h) => (h.events || []).concat(h.en || []).forEach((e) => e && names.add(String(e)))));
  ((s.measurement || {}).collection || []).forEach((x) => (x.events || []).forEach((e) => names.add(String(e).replace(/×\d+$/, ''))));
  const seen = names.has(conv);
  return { conv, seen, text: seen ? `Conversion « ${conv} » observée dans les envois de mesure pendant le diagnostic.` : `Conversion « ${conv} » non observée sur les pages visitées : elle part sans doute à la validation d'un formulaire, que le diagnostic ne soumet pas. À vérifier sur un parcours complet.` };
}

// v0.37.29 : reçoit le rapport des 4 étapes et y ajoute l'axe Performances et tests
function addPerf(r, s, profile) {
  // Toujours recalculé depuis les signaux du scan : un summary.cro enregistré par une version précédente peut être dépassé
  let cro = null;
  try { cro = require('../cro').analyzeCro(s); } catch (_) { cro = s.cro && !s.cro.error ? s.cro : null; }
  r.cro = cro && (cro.experimentation.length || cro.stack.length || cro.integrationsConfigured.length) ? cro : null;
  try { r.croMeasure = cro ? require('../cro').measurability(s, cro) : null; } catch (_) { r.croMeasure = null; }
  // Poids calculés avant la v0.36.1 (taille décompressée, cache recompté) : ignorés, « Ré-analyser » les recalcule
  r.perf = s.perf && s.perf.method === 'transfer-v2' && s.perf.scenarios && Object.keys(s.perf.scenarios).length ? s.perf : null;
  r.perfStale = !!(s.perf && s.perf.scenarios && s.perf.method !== 'transfer-v2');
  r.psi = s.psi && Array.isArray(s.psi.results) && s.psi.results.length ? s.psi : null;
  r.context = s.context || null;
  r.conversion = conversionCheck(s);
  // Axe affiché seulement si le scan apporte de quoi le remplir (outils CRO, poids mesuré ou Core Web Vitals)
  if (!r.cro && !r.perf && !r.psi) return r;
  const { F, recos } = perfFindings(s, r.cro, r.croMeasure, r.perf, r.psi);
  // v0.37.4 : axe affiché seulement s'il a de la matière : Core Web Vitals mesurés, outil de test ou d'analyse comportementale chargé, ou constat
  const hasTools = !!(r.cro && (r.cro.experimentation.length || r.cro.stack.length));
  if (!r.psi && !hasTools && !F.length) return r;
  const P = profile || require('../profile').load();
  const { FINDINGS, matchOffers } = require('../profile');
  const W = { 'Élevé': 3, Moyen: 2, Faible: 1 };
  const known = new Set(r.findings.map((f) => f.id));
  r.findings = [...r.findings, ...F.filter((f) => !known.has(f.id)).map((f) => ({ ...f, ...(FINDINGS[f.id] || { label: f.id, axis: 'perf', media: false }) }))].sort((a, b) => (W[b.level] - W[a.level]) || ((b.media ? 1 : 0) - (a.media ? 1 : 0)));
  r.offers = matchOffers(r.findings, P);
  // Synthèse
  const lvl = F.some((f) => f.level === 'Élevé') ? 'Élevé' : F.some((f) => f.level === 'Moyen') ? 'Moyen' : 'Faible';
  const mob = r.psi ? (r.psi.results || []).find((x) => !x.error && x.strategy === 'mobile' && (x.page || x.origin)) : null;
  const fd = mob ? mob.page || mob.origin : null;
  const seen = [
    fd && fd.lcpMs ? `Affichage mobile ${(fd.lcpMs.p75 / 1000).toFixed(1).replace('.', ',')} s (${fd.lcpMs.category})` : null,
    r.cro && r.cro.experimentation.length ? `Test : ${r.cro.experimentation.map((x) => x.tool).join(', ')}` : null,
    F.find((f) => f.id === 'perf_heavy_third_party') ? F.find((f) => f.id === 'perf_heavy_third_party').detail : null,
  ].filter(Boolean).join(' · ') || 'Mesures de vitesse et outils de test relevés';
  const impact = [
    F.some((f) => f.id === 'perf_cwv_poor') ? 'Pages lentes pour une partie des visiteurs mobiles : conversion et coût des campagnes pénalisés' : null,
    F.some((f) => /^tests_|^test_/.test(f.id)) ? 'Résultats de tests en partie biaisés : décisions d\'optimisation moins sûres' : null,
    F.some((f) => f.id === 'perf_heavy_third_party' && f.level !== 'Faible') ? 'Balises marketing chargées avant l\'affichage : page d\'arrivée ralentie, conversion pénalisée' : null,
  ].filter(Boolean).join(' ; ') || 'Aucun frein relevé sur les pages analysées';
  r.synth.push({ axis: PERF_AXIS, seen, impact, level: lvl });
  r.order = [...r.order.filter((x) => x !== PERF_AXIS), PERF_AXIS];
  const PR = ['P1', 'P2', 'P3', 'À étudier'];
  r.recos = [...r.recos, ...recos].sort((a, b) => r.order.indexOf(a.axis) - r.order.indexOf(b.axis) || PR.indexOf(a.p) - PR.indexOf(b.p));
  r.perfAxis = true;
  return r;
}

function croHtml(c, measure, perf) {
  if (!c && !perf) return '';
  c = c || { experimentation: [], stack: [], integrationsConfigured: [] };
  const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const SIT = { collecte: 'Collecte', script: 'Script chargé, sans envoi' };
  const sit = (v) => (v === undefined ? 'Non testé' : SIT[v] || (v ? 'Chargé' : 'Rien'));
  const parts = ['<h2>Outils d\'optimisation de la conversion</h2>'];
  if (c.experimentation.length) {
    parts.push(`<h3>Outils de test et d'expérimentation</h3>${table(['Outil', 'Chargement', 'Affectation des variantes', 'Consentement', 'Tests observés'], c.experimentation.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.loading)}</td><td>${esc(x.assignment === 'serveur' ? 'Par le serveur du site' : x.assignment === 'navigateur' ? 'Dans le navigateur' : x.assignment)}</td><td>${esc(x.waitsConsent === true ? `Attend le consentement${x.consentEvidence ? ` (${x.consentEvidence})` : ''}` : x.waitsConsent === false ? (/^cookie/.test(x.consentEvidence || '') ? `Partiel : ${x.consentEvidence}` : `Actif sans choix du visiteur${x.consentEvidence ? ` (${x.consentEvidence})` : ''}`) : 'À confirmer')}</td><td>${esc(x.experiments && x.experiments.length ? x.experiments.map((e) => `${e.name}${e.group ? ` (groupe ${e.group})` : ''}`).join(', ') : 'Non visibles depuis le navigateur')}</td></tr>`))}`);
    c.experimentation.filter((x) => x.recording && x.recording.allowed).forEach((x) => parts.push(`<p>La configuration de ${esc(x.tool)} autorise l'enregistrement des sessions${x.recording.rate != null ? ` (${Math.round(x.recording.rate * 100)} % des sessions)` : ''}${x.recording.privacy ? `, avec un masquage des saisies « ${esc(x.recording.privacy)} »` : ''}. La configuration montre que l'enregistrement est permis, pas qu'il est actif. La recommandation de la CNIL sur le rejeu de session demande un consentement préalable et le masquage des champs saisis : à vérifier avec vos équipes.</p>`));
  }
  if (c.stack.length) {
    parts.push(`<h3>Analyse, écoute client et performance</h3>${table(['Famille', 'Outil', 'Sans choix du visiteur', 'Après « Tout refuser »', 'Après acceptation'], c.stack.map((x) => `<tr><td>${esc(x.category)}</td><td><b>${esc(x.tool)}</b></td><td>${esc(sit(x.seen.preconsent))}</td><td>${esc(sit(x.seen.refuse))}</td><td>${esc(sit(x.seen.accept))}</td></tr>`))}`);
  }
  if (c.integrationsConfigured.length) {
    parts.push(`<p class="small">Cités dans la configuration ou le code d'un autre outil, sans aucun chargement observé : ${esc(c.integrationsConfigured.map((x) => `${x.tool} (${/^code de /.test(x.via) ? `cité dans le ${x.via}` : `configuration de ${x.via}`})`).join(', '))}. Ces outils ne sont pas comptés comme en place.</p>`);
  }
  measure = (measure || []).filter((x) => x.id !== 'no_test_tool');
  if (measure && measure.length) {
    parts.push(`<h3>Mesurabilité des tests</h3><ul>${measure.map((x) => `<li><b>${esc(x.label)}</b>. ${esc(x.detail)}</li>`).join('')}</ul>`);
  }
  if (perf) {
    const ko = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.round(b / 1024)} Ko`);
    const SIT = [['preconsent', 'Sans choix du visiteur'], ['refuse', 'Après « Tout refuser »'], ['accept', 'Après acceptation']].filter(([k]) => perf.scenarios[k]);
    parts.push(`<h3>Poids des outils tiers</h3>${table(['Situation', 'Requêtes (dont domaines tiers)', 'Scripts d\'outils tiers reconnus', 'Poids de ces scripts', 'Réponse du serveur du site'], SIT.map(([k, label]) => { const x = perf.scenarios[k]; return `<tr><td>${esc(label)}</td><td>${x.requests} (${x.requests3p})</td><td>${x.toolScripts}</td><td>${esc(ko(x.toolBytes))}</td><td>${x.ttfbMs != null ? `${x.ttfbMs} ms` : 'non mesuré'}</td></tr>`; }))}`);
    const acc = perf.scenarios.accept;
    const unk = acc ? acc.categories.find((x) => x.category === 'Domaines non identifiés') : null;
    if (unk && unk.scripts) parts.push(`<p class="small">Non comptés ci-dessus : ${unk.scripts} script(s), ${ko(unk.bytes)}, servis par des domaines non identifiés (${esc(unk.tools.slice(0, 3).join(', '))}) : ressources du site lui-même ou outils non reconnus.</p>`);
    const cats = acc ? acc.categories.filter((x) => x.category !== 'Domaines non identifiés') : [];
    if (cats.length) parts.push(`<p>Après acceptation, par famille : ${esc(cats.map((x) => `${x.category} ${ko(x.bytes)} (${x.tools.slice(0, 3).join(', ')})`).join(' ; '))}.</p>`);
    const top = acc && acc.tools ? acc.tools.slice(0, 8) : [];
    if (top.length) parts.push(`${table(['Outil (après acceptation)', 'Famille', 'Requêtes', 'Poids'], top.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.category)}</td><td>${x.requests}</td><td>${esc(ko(x.bytes))}</td></tr>`))}`);
    if (perf.acceptDelta && perf.acceptDelta.toolScripts > 0) parts.push(`<p>L'acceptation ajoute ${perf.acceptDelta.toolScripts} script(s) d'outils tiers, soit ${esc(ko(perf.acceptDelta.toolBytes))} de plus par parcours.</p>`);
    // v0.37.14 : mêmes balises et même total que le constat de synthèse (avant l'affichage, hors gestionnaire de balises et CMP, cités à part)
    const NEED = ['Gestion des balises', 'Gestion du consentement'];
    const before = acc ? (acc.beforeDisplay || []).filter((x) => !NEED.includes(x.category)) : [];
    const beforeNeed = acc ? (acc.beforeDisplay || []).filter((x) => NEED.includes(x.category)) : [];
    if (before.length) parts.push(`<p>Sur la page d'arrivée, balises chargées avant l'affichage de la page, donc susceptibles de la ralentir : ${esc(before.slice(0, 6).map((x) => `${x.tool} (${ko(x.bytes)})`).join(', '))}, soit ${esc(ko(before.reduce((t, x) => t + (x.bytes || 0), 0)))}${beforeNeed.length ? `. S'y ajoutent, nécessaires au site : ${esc(beforeNeed.map((x) => `${x.tool} (${ko(x.bytes)})`).join(', '))}` : ''}${perf.experimentationBeforeDisplay && perf.experimentationBeforeDisplay.length ? `. L'outil de test ${esc(perf.experimentationBeforeDisplay.join(', '))} en fait partie : un masquage de la page en attendant la variante est probable, à vérifier` : ''}.</p>`);
    parts.push(`<p class="small">${esc(perf.limits)}</p>`);
  }
  return parts.join('\n');
}

// Core Web Vitals (scan UX, core/psi.js) : terrain d'abord (visiteurs réels), labo ensuite
function psiHtml(psi) {
  const rows = psi && Array.isArray(psi.results) ? psi.results : [];
  if (!rows.length) return '';
  const table = (head, rs) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rs.join('')}</tbody></table>`;
  const f = (x, unit) => (x ? `${unit === 's' ? (x.p75 / 1000).toFixed(1).replace('.', ',') + ' s' : unit === 'ms' ? `${x.p75} ms` : String(x.p75).replace('.', ',')} (${x.category})` : 'non disponible');
  const path = (u) => { try { return new URL(u).pathname; } catch (_) { return u; } };
  const ok = rows.filter((x) => !x.error);
  const body = ok.map((x) => { const fd = x.page || x.origin; const lvl = x.page ? 'page' : x.origin ? 'site entier' : '';
    return `<tr><td>${esc(path(x.url))}</td><td>${x.strategy === 'mobile' ? 'Mobile' : 'Ordinateur'}</td><td>${esc(fd ? f(fd.lcpMs, 's') : 'trafic insuffisant')}</td><td>${esc(fd ? f(fd.inpMs, 'ms') : '')}</td><td>${esc(fd ? f(fd.cls, '') : '')}</td><td>${esc(lvl)}</td><td>${x.lab && x.lab.performance != null ? x.lab.performance : ''}</td></tr>`; });
  const fails = rows.filter((x) => x.error);
  const tp = (ok.find((x) => x.strategy === 'mobile' && x.lab && x.lab.thirdParty && x.lab.thirdParty.length) || {}).lab;
  return [
    '<h3>Vitesse ressentie par vos visiteurs (Core Web Vitals)</h3>',
    ok.length ? table(['Page', 'Appareil', 'Affichage du contenu principal (LCP)', 'Réactivité (INP)', 'Stabilité (CLS)', 'Données de', 'Score labo /100'], body) : '',
    ok.length ? `<p class="small">Visiteurs réels sur 28 jours (75e percentile, rapport d'expérience utilisateur de Chrome) ; « site entier » quand la page seule n'a pas assez de trafic. Score labo : un test sur un téléphone simulé, indicatif. Mesure du ${esc(String(ok[0].fetchedAt || '').slice(0, 10))}.</p>` : '',
    tp ? `<p>Outils tiers qui ralentissent le plus la page d'arrivée sur mobile (test labo) : ${esc(tp.thirdParty.filter((x) => x.blockingTimeMs > 0).slice(0, 5).map((x) => `${x.entity} (${x.blockingTimeMs} ms de blocage)`).join(', ') || 'aucun blocage notable')}.</p>` : '',
    fails.length ? `<p class="small">Mesure non disponible pour ${fails.length} page(s).</p>` : '',
  ].join('\n');
}

// v0.37.29 : reçoit le HTML du rapport et y insère la section Performances et tests
function addPerfHtml(html, r) {
  if (!r.perfAxis) return html;
  const table = (head, rs) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rs.join('')}</tbody></table>`;
  const n = (html.match(/<h2>Axe \d+ : /g) || []).length + 1;
  const ctx = r.context && (r.context.objective || r.context.siteType) ? `<p>Objectif principal indiqué : <b>${esc(r.context.objective || 'non précisé')}</b>${r.context.siteType ? ` (${esc(r.context.siteType)})` : ''}.${r.conversion ? ` ${esc(r.conversion.text)}` : ''}</p>` : r.conversion ? `<p>${esc(r.conversion.text)}</p>` : '';
  // Vitesse d'abord (Core Web Vitals, poids), puis capacité à tester (outils, mesurabilité), puis outils d'analyse
  const p1 = psiHtml(r.psi);
  const c1 = croHtml(r.cro, r.croMeasure, r.perf).replace(/<h2>[^<]*<\/h2>\n?/, '');
  const sec = `<h2>Axe ${n} : ${PERF_AXIS}</h2>\n${ctx}\n${p1}\n${c1}`;
  const at = html.indexOf('<h2>Recommandations</h2>');
  if (at > -1) html = `${html.slice(0, at)}${sec}\n\n${html.slice(at)}`;
  return html.replace('les performances et capacité à tester', 'les performances et la capacité à tester');
}

// v0.37.23 : parcours de conversion (core/conversion.js) : constats, recommandations et bloc du rapport, quand un parcours est rattaché à l'audit

module.exports = { addPerf, addPerfHtml, perfFindings, conversionCheck, croHtml, psiHtml, PERF_AXIS, CWV_GOOD };
