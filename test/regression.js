#!/usr/bin/env node
// regression.js — Non-régression des verdicts TrackMap sur de vrais scans (test/fixtures/*.summary.json)
// Usage : npm run test:regression   (ou node test/regression.js)
//         node test/regression.js --show <fixture>   : affiche ce que TrackMap conclut aujourd'hui pour ce scan
//
// Pour chaque scan de test, on recalcule avec le code actuel :
//   1. le verdict Consent Mode et le contrôle des scénarios (fonctions de cli/capture.js),
//   2. le rapport client (core/report.js) : constats, points d'attention, texte rendu,
// puis on compare aux attentes écrites dans test/expected.json (ce qu'un consultant a validé à la main).
// Le rapport utilise le profil par défaut (config/profile.default.json), jamais le profil personnalisé.
// Règles métier contrôlées sur chaque rapport : aucun emoji, aucune mention de l'outil ni de la méthode.
// Limite : les HAR ne sont pas dans les scans de test, donc core/measurement.js n'est pas recalculé.

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const ROOT = path.resolve(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');
const EXPECTED = JSON.parse(fs.readFileSync(path.join(__dirname, 'expected.json'), 'utf8'));

// ---------- Fonctions de cli/capture.js (script autonome : extraites entre leurs repères) ----------
function fromCapture() {
  const file = path.join(ROOT, 'cli', 'capture.js');
  const src = fs.readFileSync(file, 'utf8');
  const cut = (start, end) => {
    const i = src.indexOf(start); const j = src.indexOf(end, i);
    if (i < 0 || j < 0) throw new Error(`cli/capture.js : repère introuvable (${start})`);
    return src.slice(i, j);
  };
  const body = cut('function consentModeVerdict', '// ---------- Contrôle de chaque scénario') + cut('const CHOICE_COOKIE', '// ---------- Main');
  const fns = ['consentModeVerdict', 'checkScenarios', 'siteCmp'].filter((f) => body.includes(`function ${f}(`));
  // eslint-disable-next-line no-new-func
  return new Function('require', `${body}\nreturn { ${fns.join(', ')} };`)(createRequire(file));
}

// ---------- Rapport sur le profil par défaut ----------
function defaultProfile() {
  const PR = require(path.join(ROOT, 'core', 'profile'));
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'profile.default.json'), 'utf8'));
  return { ...PR.load(), name: p.name, signature: p.signature, angle: p.angle || 'media', email: p.email || {}, offers: p.offers || [], custom: false };
}

function analyse(file, exp = {}) {
  const C = fromCapture();
  const R = require(path.join(ROOT, 'core', 'report'));
  const s = JSON.parse(fs.readFileSync(path.join(FIX, file), 'utf8'));
  let cro = null; try { cro = require(path.join(ROOT, 'core', 'cro')).analyzeCro(s); } catch (_) { /* module CRO absent (avant v0.34) */ }
  // Scan partiel (une page relevée à la main, sans les 3 situations) : seuls les outils CRO sont contrôlés
  if (exp.croOnly) return { cro, croOnly: true, summary: s };
  const sc = s.scenarios || {};
  const verdict = C.consentModeVerdict(sc.preconsent, sc.accept);
  const checks = C.checkScenarios(sc);
  const cmp = C.siteCmp ? C.siteCmp(sc) : undefined;
  const s2 = { ...s, consentMode: verdict, scenarioChecks: checks, scanComplete: Object.values(checks).every((c) => c.status === 'ok') };
  // Le rapport reçoit le summary tel qu'enregistré (summary.cro éventuellement dépassé) : il doit recalculer lui-même
  const r = R.buildReport(s2, defaultProfile());
  const html = R.renderReport(r);
  return { verdict, checks, cmp, cro: r.cro !== undefined ? (r.cro || { experimentation: [], stack: [], integrationsConfigured: [] }) : cro, r, html, summary: s };
}

// ---------- Contrôles ----------
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2705}\u{274C}\u{26A0}]/u;
const METHOD = /trackmap|\bhar\b|playwright|localhost|summary\.json/i;
function textOf(html) {
  return html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<div class="bar">[\s\S]*?<\/div>/, '').replace(/<[^>]+>/g, ' ');
}

function check(name, exp, res) {
  const out = [];
  const ok = (cond, label) => out.push({ ok: !!cond, label });
  // Outils CRO (core/cro.js)
  if (exp.cro) {
    const c = res.cro || { experimentation: [], stack: [], integrationsConfigured: [] };
    const xp = (t) => c.experimentation.find((x) => x.tool === t);
    Object.entries(exp.cro.experimentation || {}).forEach(([tool, want]) => {
      const x = xp(tool);
      ok(x, `expérimentation : ${tool} détecté (obtenu : ${c.experimentation.map((y) => y.tool).join(', ') || 'aucun'})`);
      if (!x) return;
      if (want.assignment) ok(new RegExp(want.assignment, 'i').test(x.assignment), `${tool} : affectation ~ ${want.assignment} (obtenu : ${x.assignment})`);
      if (want.waitsConsent !== undefined) ok(x.waitsConsent === want.waitsConsent, `${tool} : attend le consentement = ${want.waitsConsent} (obtenu : ${x.waitsConsent} · ${x.consentEvidence || '-'})`);
      (want.experiments || []).forEach((n) => ok(x.experiments.some((e) => e.name === n), `${tool} : expérience ${n} listée`));
      if (want.recordingRate !== undefined) ok(x.recording && x.recording.rate === want.recordingRate, `${tool} : enregistrement de session, taux ${want.recordingRate} (obtenu : ${x.recording ? x.recording.rate : 'aucun'})`);
    });
    (exp.cro.notExperimentation || []).forEach((t) => ok(!xp(t), `expérimentation : ${t} absent`));
    (exp.cro.stack || []).forEach((t) => ok(c.stack.some((x) => x.tool === t), `stack CRO : ${t} présent`));
    (exp.cro.stackBeforeChoice || []).forEach((t) => ok(c.stack.some((x) => x.tool === t && x.beforeChoice), `stack CRO : ${t} collecte sans choix du visiteur`));
    (exp.cro.stackNotBeforeChoice || []).forEach((t) => ok(c.stack.some((x) => x.tool === t && !x.beforeChoice), `stack CRO : ${t} ne collecte pas sans choix`));
    (exp.cro.configured || []).forEach((t) => ok(c.integrationsConfigured.some((x) => x.tool === t), `intégration configurée non chargée : ${t}`));
    (exp.cro.notConfigured || []).forEach((t) => ok(!c.integrationsConfigured.some((x) => x.tool === t), `${t} pas listé en intégration non chargée (outil présent)`));
  }
  // Poids des outils tiers (core/perf.js) recalculé sur un HAR de test réduit (test/fixtures/<nom>.har.json)
  if (exp.perf) {
    let P = null; try { P = require(path.join(ROOT, 'core', 'perf')); } catch (_) { /* module absent */ }
    ok(P, 'module core/perf.js présent');
    if (P) {
      const hars = Object.fromEntries(Object.entries(exp.perf.har).map(([k, f]) => [k, JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'))]));
      const pf = P.analyzePerf({ hars, siteHost: exp.perf.siteHost });
      Object.entries(exp.perf.expect || {}).forEach(([k, w]) => {
        const x = pf.scenarios[k] || {};
        if (w.requests != null) ok(x.requests === w.requests, `perf ${k} : ${w.requests} requêtes (obtenu : ${x.requests})`);
        if (w.ttfbMs != null) ok(x.ttfbMs === w.ttfbMs, `perf ${k} : réponse du serveur ${w.ttfbMs} ms (obtenu : ${x.ttfbMs})`);
        if (w.toolBytes != null) ok(x.toolBytes === w.toolBytes, `perf ${k} : poids des outils ${w.toolBytes} octets (obtenu : ${x.toolBytes})`);
        if (w.toolScriptsAtLeast != null) ok(x.toolScripts >= w.toolScriptsAtLeast, `perf ${k} : au moins ${w.toolScriptsAtLeast} scripts d'outils reconnus (obtenu : ${x.toolScripts})`);
        (w.notTool || []).forEach((d) => ok(!(x.categories || []).some((c) => c.category !== P.UNKNOWN && c.tools.includes(d)) && !(x.beforeDisplay || []).some((b) => b.tool === d), `perf ${k} : ${d} jamais compté comme outil tiers`));
        Object.entries(w.toolRequests || {}).forEach(([t, n]) => { const y = (x.tools || []).find((z) => z.tool === t); ok(y && y.requests === n, `perf ${k} : ${t} = ${n} requêtes (obtenu : ${y ? y.requests : 'absent'})`); });
        (w.category || []).forEach((cname) => ok((x.categories || []).some((c) => c.category === cname), `perf ${k} : famille « ${cname} » présente`));
      });
    }
  }
  if (exp.measure) {
    const M = (() => { try { return require(path.join(ROOT, 'core', 'cro')).measurability; } catch (_) { return null; } })();
    const items = M ? M(res.summary || {}, res.cro) : [];
    (exp.measure.has || []).forEach((id) => ok(items.some((i) => i.id === id), `mesurabilité : ${id} (obtenu : ${items.map((i) => i.id).join(', ') || 'rien'})`));
    (exp.measure.hasNot || []).forEach((id) => ok(!items.some((i) => i.id === id), `mesurabilité : pas de ${id}`));
  }
  // Questions de cadrage de « Préparer le rendez-vous » (core/cro.js). v0.37.41 (B17) : plus de contrôle du pré-score de maturité, retiré de l'interface.
  if (exp.questions) {
    const C = (() => { try { return require(path.join(ROOT, 'core', 'cro')); } catch (_) { return {}; } })();
    if (exp.questions && C.questions) { const qs = C.questions(res.summary || {}); Object.entries(exp.questions).forEach(([kind, ids]) => ids.forEach((qid) => ok((qs[kind] || []).some((x) => x.id === qid), `question ${qid} : ${kind} (obtenu : ${(qs[kind] || []).map((x) => x.id).join(', ')})`))); }
  }
  if (res.croOnly) return out;
  const ids = res.r.findings.map((f) => f.id);
  const find = (id) => res.r.findings.find((f) => f.id === id);
  if (exp.verdict) ok(new RegExp(exp.verdict).test(res.verdict), `verdict Consent Mode ~ /${exp.verdict}/ (obtenu : ${res.verdict})`);
  Object.entries(exp.scenarios || {}).forEach(([k, st]) => {
    const c = res.checks[k] || {};
    ok(c.status === st, `scénario ${k} = ${st} (obtenu : ${c.status}${c.reasons && c.reasons.length ? ` · ${c.reasons[0]}` : ''})`);
  });
  if (exp.cmp !== undefined) ok(exp.cmp === null ? !res.cmp : res.cmp && new RegExp(exp.cmp, 'i').test(res.cmp.name), `CMP ~ ${exp.cmp === null ? 'aucune' : `/${exp.cmp}/`} (obtenu : ${res.cmp ? res.cmp.name : 'aucune'})`);
  Object.entries(exp.scenarioReason || {}).forEach(([k, rx]) => ok(((res.checks[k] || {}).reasons || []).some((x) => new RegExp(rx, 'i').test(x)), `scénario ${k} : raison ~ /${rx}/`));
  (exp.findings || []).forEach((id) => ok(ids.includes(id), `constat présent : ${id}`));
  (exp.notFindings || []).forEach((id) => ok(!ids.includes(id), `constat absent : ${id}`));
  Object.entries(exp.detailHas || {}).forEach(([id, words]) => [].concat(words).forEach((w) => ok(find(id) && new RegExp(w, 'i').test(find(id).detail || ''), `${id} cite « ${w} » (obtenu : ${find(id) ? find(id).detail : 'constat absent'})`)));
  Object.entries(exp.detailHasNot || {}).forEach(([id, words]) => [].concat(words).forEach((w) => ok(!find(id) || !new RegExp(w, 'i').test(find(id).detail || ''), `${id} ne cite pas « ${w} » (obtenu : ${find(id) ? find(id).detail : '-'})`)));
  Object.entries(exp.attention || {}).forEach(([tool, level]) => {
    const a = res.r.attention.find((x) => new RegExp(tool, 'i').test(x.tool));
    ok(level === null ? !a : a && a.level === level, level === null ? `aucun point d'attention pour ${tool}` : `point d'attention ${tool} = ${level} (obtenu : ${a ? a.level : 'absent'})`);
  });
  // Synthèse : mots attendus / interdits dans « Ce que ça implique » d'un axe
  const synthOf = (ax) => (res.r.synth.find((x) => new RegExp(ax, 'i').test(x.axis)) || {});
  Object.entries(exp.synthHas || {}).forEach(([ax, w]) => ok(new RegExp(w, 'i').test(`${synthOf(ax).seen || ''} ${synthOf(ax).impact || ''}`), `synthèse ${ax} cite « ${w} » (obtenu : ${synthOf(ax).impact || 'axe absent'})`));
  Object.entries(exp.synthHasNot || {}).forEach(([ax, w]) => ok(!new RegExp(w, 'i').test(synthOf(ax).impact || ''), `synthèse ${ax} ne dit pas « ${w} » (obtenu : ${synthOf(ax).impact || '-'})`));
  (exp.offers || []).forEach((id) => ok((res.r.offers || []).some((o) => o.id === id), `offre déclenchée : ${id} (obtenu : ${(res.r.offers || []).map((o) => o.id).join(', ')})`));
  (exp.recoHas || []).forEach((w) => ok((res.r.recos || []).some((x) => new RegExp(w, 'i').test(x.action)), `recommandation ~ /${w}/`));
  (exp.htmlHas || []).forEach((w) => ok(new RegExp(w).test(textOf(res.html)), `rapport contient ~ /${w}/`));
  (exp.htmlHasNot || []).forEach((w) => ok(!new RegExp(w).test(textOf(res.html)), `rapport ne contient pas ~ /${w}/`));
  const txt = textOf(res.html);
  ok(!EMOJI.test(txt), 'rapport sans emoji');
  ok(!METHOD.test(txt), `rapport sans mention de l'outil ni de la méthode${METHOD.test(txt) ? ` (trouvé : « ${txt.match(METHOD)[0]} »)` : ''}`);
  return out;
}

// ---------- Exécution ----------
const args = process.argv.slice(2);
if (args[0] === '--show') {
  const f = fs.readdirSync(FIX).find((x) => x.startsWith(args[1] || '')) || '';
  if (!f) { console.error('Scan de test introuvable'); process.exit(1); }
  const res = analyse(f);
  console.log(`${f}\n  CMP : ${res.cmp ? `${res.cmp.name} · ${res.cmp.evidence}` : 'aucune'}\n  verdict : ${res.verdict}\n  scénarios : ${Object.entries(res.checks).map(([k, c]) => `${k}=${c.status}${c.reasons.length ? ` (${c.reasons.join(' ; ')})` : ''}`).join(' · ')}`);
  console.log(`  constats : ${res.r.findings.map((x) => `${x.id}[${x.level}]${x.detail ? ` (${x.detail})` : ''}`).join(' · ')}`);
  console.log(`  points d'attention : ${res.r.attention.map((x) => `${x.tool} [${x.level}]`).join(' · ')}`);
  process.exit(0);
}

// v0.37.41 (B21) : contrôles critiques = ce qui part chez le prospect ou fonde un verdict : constats présents ou absents (faux positifs),
// détail d'un constat, verdict Consent Mode, scénarios, rapport sans mention de la méthode ni emoji, attente documentée.
const CRITICAL = /^(constat présent|constat absent|verdict Consent Mode|scénario |rapport sans mention|rapport sans emoji|raison de l'attente)|cite «|ne cite pas/;
const CAT = [['constats attendus présents', /^constat présent/], ['faux positifs évités', /^constat absent/], ['détail des constats', /cite «|ne cite pas/], ['verdicts Consent Mode', /^verdict Consent Mode/], ['scénarios sans choix / refus / acceptation', /^scénario /], ['rapports sans méthode ni emoji', /^rapport sans/], ['attentes documentées', /^raison de l'attente/]];
const BY = {};
let fail = 0; let pass = 0; let cPass = 0; let cFail = 0;
const files = fs.readdirSync(FIX).filter((f) => f.endsWith('.summary.json')).sort();
for (const f of files) {
  const key = f.replace(/\.summary\.json$/, '');
  const exp = EXPECTED[key];
  if (!exp) { console.log(`\n? ${key} : pas d'attentes dans test/expected.json (voir : node test/regression.js --show ${key})`); continue; }
  let res;
  try { res = analyse(f, exp); } catch (e) { console.log(`\n✗ ${key} : erreur ${e.message}`); fail++; continue; }
  const out = check(key, exp, res);
  out.unshift({ ok: typeof exp.note === 'string' && exp.note.trim().length > 10, label: 'raison de l\'attente documentée (champ note)' });
  const ko = out.filter((x) => !x.ok);
  console.log(`\n${ko.length ? '✗' : '✓'} ${key}${exp.note ? ` · ${exp.note}` : ''}`);
  out.forEach((x) => { if (!x.ok || args.includes('-v')) console.log(`   ${x.ok ? '✓' : '✗'} ${x.label}`); });
  pass += out.length - ko.length; fail += ko.length;
  out.forEach((x) => { if (CRITICAL.test(x.label)) { if (x.ok) cPass++; else cFail++; const g = CAT.find(([, re]) => re.test(x.label)); if (g) BY[g[0]] = (BY[g[0]] || 0) + 1; } });
}
console.log(`\n${cFail ? '✗' : '✓'} Contrôles critiques : ${cPass} / ${cPass + cFail} OK`);
console.log(`   ${CAT.map(([n]) => `${n} ${BY[n] || 0}`).join(' · ')}`);
console.log(`${fail ? '✗' : '✓'} ${pass} contrôle(s) OK au total, ${fail} en échec sur ${files.length} scan(s) de test`);
process.exit(fail ? 1 : 0);
