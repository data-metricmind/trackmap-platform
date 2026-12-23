// croprep.js — Page interne « Préparer le rendez-vous » (v0.37.30, ex-fiche CRO), jamais envoyée au prospect.
// Où en est le site sur le parcours cible (mêmes étapes et statuts que la page d'audit et le rapport), questions de cadrage
// par étape à traiter, puis, si un outil de test est en place, questions CRO, mesurabilité des tests, Core Web Vitals et dossier UX.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } };

function renderPrep(s, id) {
  const C = require('./cro'); const R = require('./report');
  const cro = C.analyzeCro(s); const measure = C.measurability(s, cro); const qs = C.questions(s, cro, measure);
  const hasTests = !!(cro && cro.experimentation && cro.experimentation.length);
  // Parcours cible : mêmes constats et statuts que la page d'audit (relecture avant envoi appliquée si elle existe)
  let T = null; let F = [];
  try { const P = require('./profile').load(); const r = R.buildReport(s, P); T = r.target; F = r.findings || []; } catch (_) { /* page sans parcours */ }
  const { REGISTRY } = require('./findings');
  const ST = { prioritaire: ['#fde8e8', '#b42318', 'Prioritaire'], 'à traiter': ['#fff3df', '#9a5b00', 'À traiter'], 'à vérifier': ['#eef0f4', '#5d6273', 'À vérifier'], 'en place': ['#e3f6ef', '#00775C', 'En place'], 'sans objet': ['#f6f7f9', '#9aa0ad', 'Sans objet'] };
  const badge = (x) => { const c = ST[x] || ST['à vérifier']; return `<span class="tag" style="background:${c[0]};color:${c[1]}">${c[2]}</span>`; };
  // Questions de cadrage par étape (à poser seulement pour les étapes qui ne sont pas en place)
  const Q = {
    conformite: ['Qui valide le paramétrage du bandeau cookies et le déclenchement des balises, et à quelle fréquence est-il contrôlé ?', 'Les outils qui fonctionnent sans consentement (mesure d\'audience exemptée) ont-ils une configuration documentée ?'],
    consent_mode: ['Le mode du Consent Mode (Basic ou Advanced) a-t-il été choisi avec votre DPO ?', 'Qui paramètre les balises Google dans votre gestionnaire de balises ?'],
    signaux: ['Les conversions améliorées Google Ads sont-elles en place, et qui les suit ?', 'Comparez-vous les conversions des plateformes publicitaires à celles de votre back-office ?'],
    first_party: ['Avez-vous un relais de collecte server-side ? Qui l\'héberge et l\'administre ?', 'Constatez-vous une hausse du trafic direct ou non attribué, en particulier sur Safari ?', 'Qu\'attendez-vous du server-side ? (à cadrer : des visites mieux comptées et attribuées, pas un volume de visites en hausse ; les refus restent non mesurés)'],
  };
  const open = T ? T.steps.filter((x) => !['en place', 'sans objet'].includes(x.status)) : [];
  const perf = s.perf && s.perf.method === 'transfer-v2' && s.perf.scenarios && Object.keys(s.perf.scenarios).length ? s.perf : null;
    const li = (arr, f) => (arr.length ? `<ul>${arr.map(f).join('')}</ul>` : '<p class="muted">Aucune.</p>');
  const ux = s.ux && Array.isArray(s.ux.pages) ? s.ux : null;
  const file = (f) => `/api/captures/${encodeURIComponent(id)}/${f.split('/').map(encodeURIComponent).join('/')}`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Préparer le rendez-vous : ${esc(host(s.url))}</title>
<style>:root{--ink:#1C1C2E;--muted:#5d6273;--line:#e3e5ec;--mint:#00A882;--bg:#f6f7f9}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.55 -apple-system,Segoe UI,Roboto,Arial,sans-serif}
.doc{max-width:980px;margin:24px auto;background:#fff;padding:36px 44px;border-radius:10px}h1{font-size:24px;margin:0}h2{font-size:18px;margin:28px 0 10px;border-bottom:2px solid var(--mint);padding-bottom:5px}h3{font-size:15px}
.muted,.small{color:var(--muted)}.small{font-size:12.5px}table{width:100%;border-collapse:collapse;margin:8px 0 14px;font-size:13px}th,td{border:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:top}th{background:var(--bg);font-size:12px;color:var(--muted)}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.card{border:1px solid var(--line);border-radius:8px;padding:14px 16px}.sc{font-size:26px;color:var(--mint)}.sc b{font-size:34px}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.thumbs a{display:block;font-size:12px;color:var(--ink);text-decoration:none}.thumbs img{width:100%;height:180px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:6px}
.tag{display:inline-block;background:#fff3df;color:#9a5b00;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:600}@media(max-width:700px){.grid{grid-template-columns:1fr}.doc{padding:20px 16px}}</style></head><body><article class="doc">
<h1>Préparer le rendez-vous : ${esc(host(s.url))}</h1><p class="muted">Scan du ${esc(String(s.capturedAt || '').slice(0, 10))} · <span class="tag">usage interne</span> : questions et repères pour l'échange, à ne pas transmettre tels quels au prospect.</p>
${s.context ? `<h2>Contexte saisi</h2><p>${esc([s.context.siteType && `Type de site : ${s.context.siteType}`, s.context.objective && `Objectif principal : ${s.context.objective}`, s.context.conversion && `Conversion attendue : ${s.context.conversion}`].filter(Boolean).join(' · ') || 'Aucun')}</p>${s.context.notes ? `<p class="small">${esc(s.context.notes)}</p>` : ''}${(() => { const cv = R.conversionCheck ? R.conversionCheck(s) : null; return cv ? `<p>${esc(cv.text)}</p>` : ''; })()}` : ''}
${T ? `<h2>Où en est le site</h2><p class="small">Mêmes étapes et mêmes statuts que la page d'audit et le rapport client.${T.next ? ` Prochaine étape : <b>${esc((T.steps.find((x) => x.id === T.next) || {}).title || '')}</b>.` : ''}</p>
<table><thead><tr><th style="width:22%">Étape</th><th style="width:14%">Statut</th><th>Constats</th><th style="width:30%">Ce que nous proposons</th></tr></thead><tbody>${T.steps.map((x) => `<tr><td><b>${esc(x.title)}</b></td><td>${badge(x.status)}</td><td>${x.findings.length ? `<ul style="margin:0;padding-left:16px">${x.findings.map((id) => { const f = F.find((y) => y.id === id) || {}; return `<li>${esc(f.label || id)}${f.detail ? ` <span class="small">(${esc(f.detail)})</span>` : ''}</li>`; }).join('')}</ul>` : '<span class="small">Rien à signaler</span>'}</td><td class="small">${esc(x.action || '')}</td></tr>`).join('')}</tbody></table>
<h2>Questions pour le rendez-vous</h2>${open.length ? open.map((x) => `<h3>${esc(x.title)} ${badge(x.status)}</h3><ul>${(Q[x.id] || []).concat(x.findings.some((id) => /^meta_/.test(id)) ? ['Vos conversions Meta passent-elles par le navigateur, le serveur ou les deux ?'] : []).map((q) => `<li>${esc(q)}</li>`).join('')}${x.findings.map((id) => REGISTRY[id] && REGISTRY[id].proof === 'a_confirmer' ? `<li>${esc(REGISTRY[id].action)}</li>` : '').join('')}</ul>`).join('') : '<p class="muted">Toutes les étapes vérifiables de l\'extérieur sont en place : le rendez-vous peut porter sur les priorités du client.</p>'}` : ''}
${hasTests ? `<h2>Tests et optimisation de la conversion</h2>
<p class="small">Outil de test observé : ${esc(cro.experimentation.map((x) => x.tool).join(', '))}.</p>
<h3>Questions CRO, reformulées à partir d'un constat (${qs.reformulated.length})</h3>${li(qs.reformulated, (x) => `<li>${esc(x.q)}</li>`)}
<h3>Questions CRO à poser telles quelles (${qs.ask.length})</h3>${li(qs.ask, (x) => `<li>${esc(x.q)}</li>`)}
<h3>Déjà couvertes par le scan, à retirer (${qs.covered.length})</h3>${li(qs.covered, (x) => `<li>${esc(x.q)} <span class="small">(${esc(x.why)})</span></li>`)}
<p class="small">Liste standard de cadrage CRO : à aligner sur le questionnaire de l'agence (core/cro.js, QUESTIONS).</p>
${R.croHtml(cro, measure, perf).replace(/<h2>[^<]*<\/h2>/, '<h3>Outils, mesurabilité et poids</h3>') || ''}` : '<h2>Tests et optimisation de la conversion</h2><p class="muted">Aucun outil de test observé sur les pages visitées : pas de questions CRO à préparer.</p>'}
${s.psi && s.psi.quota ? `<p class="small"><b>Core Web Vitals :</b> ${esc(s.psi.quota)} Puis « Ré-analyser » n'appelle pas PageSpeed : relancer le scan avec la case.</p>` : ''}${R.psiHtml(s.psi) || (s.psi && s.psi.error ? `<p class="small">Core Web Vitals non disponibles : ${esc(s.psi.error)}</p>` : '<p class="small">Core Web Vitals : relancer le scan avec la case « Scan UX / CRO ».</p>')}
<h2>Dossier UX</h2>
${ux ? `<p class="small">${esc(ux.consent)} · ${ux.pages.length} page(s) · dossier ux/ de l'audit (LISEZMOI.txt). Pour un backlog de tests : ajouter la heatmap Clarity de la page.</p>
<div class="thumbs">${ux.pages.map((p) => [p.desktop && `<a href="${file(p.desktop)}" target="_blank"><img src="${file(p.desktop)}" alt="">${esc((() => { try { return new URL(p.url).pathname; } catch (_) { return p.url; } })())} · desktop</a>`, p.mobile && `<a href="${file(p.mobile)}" target="_blank"><img src="${file(p.mobile)}" alt="">mobile</a>`].filter(Boolean).join('')).join('')}</div>
${(ux.errors || []).length ? `<p class="small">Captures en échec : ${esc(ux.errors.join(' ; '))}</p>` : ''}` : '<p class="muted">Pas de captures : relancer le scan avec la case « Scan UX / CRO ».</p>'}
</article></body></html>`;
}

module.exports = { renderPrep };
