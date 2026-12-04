// croprep.js — Fiche de préparation CRO (v0.36) : page interne pour le consultant, jamais envoyée au prospect
// Pré-score de maturité (axes Outils et Mesure), outils CRO et mesurabilité des tests, Core Web Vitals,
// questions de cadrage (couvertes par le scan, reformulées à partir d'un constat, à poser), dossier UX (captures et HTML).

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } };

function renderPrep(s, id) {
  const C = require('./cro'); const R = require('./report');
  const cro = C.analyzeCro(s); const measure = C.measurability(s, cro); const mat = C.maturity(s, cro); const qs = C.questions(s, cro, measure);
  const perf = s.perf && s.perf.method === 'transfer-v2' && s.perf.scenarios && Object.keys(s.perf.scenarios).length ? s.perf : null;
  const dot = (n) => `<span class="sc"><b>${n}</b>/5</span>`;
  const li = (arr, f) => (arr.length ? `<ul>${arr.map(f).join('')}</ul>` : '<p class="muted">Aucune.</p>');
  const ux = s.ux && Array.isArray(s.ux.pages) ? s.ux : null;
  const file = (f) => `/api/captures/${encodeURIComponent(id)}/${f.split('/').map(encodeURIComponent).join('/')}`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Préparation CRO — ${esc(host(s.url))}</title>
<style>:root{--ink:#1C1C2E;--muted:#5d6273;--line:#e3e5ec;--mint:#00A882;--bg:#f6f7f9}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.55 -apple-system,Segoe UI,Roboto,Arial,sans-serif}
.doc{max-width:980px;margin:24px auto;background:#fff;padding:36px 44px;border-radius:10px}h1{font-size:24px;margin:0}h2{font-size:18px;margin:28px 0 10px;border-bottom:2px solid var(--mint);padding-bottom:5px}h3{font-size:15px}
.muted,.small{color:var(--muted)}.small{font-size:12.5px}table{width:100%;border-collapse:collapse;margin:8px 0 14px;font-size:13px}th,td{border:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:top}th{background:var(--bg);font-size:12px;color:var(--muted)}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.card{border:1px solid var(--line);border-radius:8px;padding:14px 16px}.sc{font-size:26px;color:var(--mint)}.sc b{font-size:34px}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.thumbs a{display:block;font-size:12px;color:var(--ink);text-decoration:none}.thumbs img{width:100%;height:180px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:6px}
.tag{display:inline-block;background:#fff3df;color:#9a5b00;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:600}@media(max-width:700px){.grid{grid-template-columns:1fr}.doc{padding:20px 16px}}</style></head><body><article class="doc">
<h1>Préparation CRO — ${esc(host(s.url))}</h1><p class="muted">Scan du ${esc(String(s.capturedAt || '').slice(0, 10))} · <span class="tag">usage interne</span> : pré-score et questions à ne pas transmettre tels quels au prospect.</p>
${s.context ? `<h2>Contexte saisi</h2><p>${esc([s.context.siteType && `Type de site : ${s.context.siteType}`, s.context.objective && `Objectif principal : ${s.context.objective}`, s.context.conversion && `Conversion attendue : ${s.context.conversion}`].filter(Boolean).join(' · ') || 'Aucun')}</p>${s.context.notes ? `<p class="small">${esc(s.context.notes)}</p>` : ''}${(() => { const cv = R.conversionCheck ? R.conversionCheck(s) : null; return cv ? `<p>${esc(cv.text)}</p>` : ''; })()}` : ''}
<h2>Pré-score de maturité</h2>
<div class="grid"><div class="card"><h3 style="margin:0">Outils ${dot(mat.tools.score)}</h3><p>${esc(mat.tools.rule)}</p><p class="small">Observé : ${esc(mat.tools.seen.join(', ') || 'rien')}</p></div>
<div class="card"><h3 style="margin:0">Mesure ${dot(mat.measure.score)}</h3><p>${esc(mat.measure.rule)}</p><p class="small">Observé : ${esc(mat.measure.seen.join(', ') || 'rien')}</p></div></div>
<p class="small">${esc(mat.scale)} ${esc(mat.note)}</p>
<h2>Questions de cadrage</h2>
<h3>À poser, reformulées à partir d'un constat (${qs.reformulated.length})</h3>${li(qs.reformulated, (x) => `<li>${esc(x.q)}</li>`)}
<h3>À poser telles quelles (${qs.ask.length})</h3>${li(qs.ask, (x) => `<li>${esc(x.q)}</li>`)}
<h3>Déjà couvertes par le scan, à retirer (${qs.covered.length})</h3>${li(qs.covered, (x) => `<li>${esc(x.q)} <span class="small">(${esc(x.why)})</span></li>`)}
<p class="small">Liste standard de cadrage CRO : à aligner sur le questionnaire de l'agence (core/cro.js, QUESTIONS).</p>
${R.croHtml(cro, measure, perf).replace(/<h2>[^<]*<\/h2>/, '<h2>Outils, mesurabilité et poids</h2>') || ''}
${s.psi && s.psi.quota ? `<p class="small"><b>Core Web Vitals :</b> ${esc(s.psi.quota)} Puis « Ré-analyser » n'appelle pas PageSpeed : relancer le scan avec la case.</p>` : ''}${R.psiHtml(s.psi) || (s.psi && s.psi.error ? `<p class="small">Core Web Vitals non disponibles : ${esc(s.psi.error)}</p>` : '<p class="small">Core Web Vitals : relancer le scan avec la case « Scan UX / CRO ».</p>')}
<h2>Dossier UX</h2>
${ux ? `<p class="small">${esc(ux.consent)} · ${ux.pages.length} page(s) · dossier ux/ de l'audit (LISEZMOI.txt). Pour un backlog de tests : ajouter la heatmap Clarity de la page.</p>
<div class="thumbs">${ux.pages.map((p) => [p.desktop && `<a href="${file(p.desktop)}" target="_blank"><img src="${file(p.desktop)}" alt="">${esc((() => { try { return new URL(p.url).pathname; } catch (_) { return p.url; } })())} · desktop</a>`, p.mobile && `<a href="${file(p.mobile)}" target="_blank"><img src="${file(p.mobile)}" alt="">mobile</a>`].filter(Boolean).join('')).join('')}</div>
${(ux.errors || []).length ? `<p class="small">Captures en échec : ${esc(ux.errors.join(' ; '))}</p>` : ''}` : '<p class="muted">Pas de captures : relancer le scan avec la case « Scan UX / CRO ».</p>'}
</article></body></html>`;
}

module.exports = { renderPrep };
