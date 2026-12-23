// compare.js — Évolution d'un site entre deux audits (v0.37.12) : écarts calculés entre deux summary.json, sans IA ni score ajouté.
// a = audit le plus ancien, b = le plus récent. Les constats viennent de buildReport (mêmes règles que le rapport).
const { buildReport } = require('./report');

const list = (x) => (Array.isArray(x) ? x : []);
const toolsOf = (s, k) => [...new Set(list(((s.measurement || {}).trackers || {})[k]).map((t) => t.tool))].sort();
const cmByDest = (s) => Object.fromEntries(Object.values(((s.measurement || {}).consentByDestination || {}).destinations || {}).filter((d) => d.verdict !== 'not_seen').map((d) => [d.dest, { label: d.label || d.verdict, ok: ['basic', 'advanced'].includes(d.verdict) }]));
const reliable = (s) => s.valid !== false && Object.values(s.scenarioChecks || {}).every((c) => c.status === 'ok');

function setRow(label, A, B, fewerIsBetter = true) {
  const gone = A.filter((x) => !B.includes(x)); const neu = B.filter((x) => !A.includes(x));
  const change = !gone.length && !neu.length ? 'same' : fewerIsBetter ? (B.length < A.length || (!neu.length && gone.length) ? 'better' : B.length > A.length || neu.length ? 'worse' : 'changed') : 'changed';
  const txt = (X) => (!X.length ? 'Rien' : X.length > 4 ? `${X.length} (${X.slice(0, 3).join(', ')}…)` : X.join(', '));
  return { label, before: txt(A), after: txt(B), change, detail: [gone.length ? `en moins : ${gone.join(', ')}` : null, neu.length ? `en plus : ${neu.join(', ')}` : null].filter(Boolean).join(' · ') };
}

function compareScans(a, b, profile) {
  const ra = buildReport(a, profile); const rb = buildReport(b, profile);
  const fa = new Map(ra.findings.map((f) => [f.id, f])); const fb = new Map(rb.findings.map((f) => [f.id, f]));
  const pick = (f) => ({ id: f.id, label: f.label, level: f.level, detail: f.detail || null });
  const rows = [
    setRow('Outils actifs sans choix du visiteur', toolsOf(a, 'preConsent'), toolsOf(b, 'preConsent')),
    setRow('Outils actifs après « Tout refuser »', toolsOf(a, 'afterRefuse'), toolsOf(b, 'afterRefuse')),
    setRow('Partenaires publicitaires après acceptation', list(ra.adsTools), list(rb.adsTools), false),
  ];
  const ca = cmByDest(a); const cb = cmByDest(b); const dests = [...new Set([...Object.keys(ca), ...Object.keys(cb)])];
  dests.forEach((d) => { const x = ca[d]; const y = cb[d]; rows.push({ label: `Consent Mode · ${d}`, before: x ? x.label : 'Non vu', after: y ? y.label : 'Non vu', change: x && y && x.label === y.label ? 'same' : x && y && !x.ok && y.ok ? 'better' : x && y && x.ok && !y.ok ? 'worse' : 'changed', detail: '' }); });
  const sa = ((a.measurement || {}).combo || {}).score; const sb = ((b.measurement || {}).combo || {}).score;
  if (sa || sb) rows.push({ label: 'Combo cible', before: sa || '—', after: sb || '—', change: sa === sb ? 'same' : 'changed', detail: '' });
  return {
    a: { date: a.capturedAt, reliable: reliable(a) }, b: { date: b.capturedAt, reliable: reliable(b) },
    rows,
    resolved: [...fa.values()].filter((f) => !fb.has(f.id)).map(pick),
    added: [...fb.values()].filter((f) => !fa.has(f.id)).map(pick),
    kept: [...fb.values()].filter((f) => fa.has(f.id)).map((f) => ({ ...pick(f), before: fa.get(f.id).level })),
  };
}

// v0.37.46 : même site scanné à deux endroits (local et serveur), à peu près au même moment. Identique = mêmes statuts d'étapes et mêmes constats élevés ou moyens.
// Un scan local bloqué ou à vérifier ne permet pas de juger le serveur : non comparable.
function comparePlaces(local, server, profile) {
  const bad = (s) => Object.entries(s.scenarioChecks || {}).filter(([, c]) => c.status !== 'ok').map(([k, c]) => `${{ preconsent: 'sans choix', refuse: 'refus', accept: 'acceptation' }[k] || k} : ${(c.reasons || [])[0] || c.status}`);
  if (!reliable(local)) return { result: 'skip', why: ['scan local à refaire', ...bad(local)] };
  if (server.valid === false) return { result: 'blocked', why: [].concat(server.invalidReason || 'site bloqué ou inaccessible') };
  const why = bad(server).map((x) => `serveur, ${x}`);
  const ra = buildReport(local, profile); const rb = buildReport(server, profile);
  ra.target.steps.forEach((x, i) => { const y = rb.target.steps[i]; if (x.status !== y.status) why.push(`${x.title} : ${x.status} en local, ${y.status} sur le serveur`); });
  const strong = (r) => new Map(r.findings.filter((f) => f.level !== 'Faible').map((f) => [f.id, f.label])); const fa = strong(ra); const fb = strong(rb);
  fa.forEach((l, id) => { if (!fb.has(id)) why.push(`absent du serveur : ${l}`); }); fb.forEach((l, id) => { if (!fa.has(id)) why.push(`seulement sur le serveur : ${l}`); });
  const result = why.length ? 'diff' : 'same';
  if (local.trackmapVersion !== server.trackmapVersion) why.push(`versions différentes (${local.trackmapVersion || '?'} en local, ${server.trackmapVersion || '?'} sur le serveur) : ré-analyser le scan local`);
  return { result, why };
}

module.exports = { compareScans, comparePlaces, reliable };
