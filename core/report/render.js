// report/render.js — Rendu HTML du rapport client : version détaillée, bascule Court / Détaillé, annexe des preuves.
// Extrait de core/report.js (v0.37.29) sans changement de comportement.
const { esc, list, AXN, STATUS } = require('./util');
const { shownOffers } = require('../profile');
const SOURCES = require('../../config/sources.json').sources;
const { priorities, situationTxt } = require('../overview');

// v0.37.47 : première page, à lire en 30 secondes : où en est le site, que corriger en premier, qui est là et ce que font les outils
function essentiel(r) {
  const steps = list((r.target || {}).steps); if (!steps.length || !r.overview) return '';
  const P = priorities(r.target, r.words); const st = (x) => STATUS[x] || STATUS['à vérifier'];
  const check = steps.filter((x) => x.status === 'à vérifier').map((x) => x.title);
  return `<section class="ess"><h2>L'essentiel</h2>
<ol class="lad">${steps.map((x, i) => `<li class="lad-${st(x.status)[0]}"><b>${i + 1}. ${esc(x.title)}</b><span class="lvl lvl-${st(x.status)[0]}">${st(x.status)[1]}</span></li>`).join('')}</ol>
<h3>${P.length > 1 ? `Les ${P.length} points à corriger en premier` : P.length ? 'Le point à corriger en premier' : 'Points à corriger'}</h3>
${P.length ? `<ol class="prio">${P.map((x) => `<li><b>${esc(x.label)}</b><span>${esc(x.impact || '')}${x.forYou ? ` <b>Pour vous :</b> ${esc(x.forYou)}` : ''}</span>${x.action ? `<span><b>À faire :</b> ${esc(x.action)}</span>` : ''}</li>`).join('')}</ol>` : '<p>Aucun point à corriger sur ce qui a pu être observé de l\'extérieur.</p>'}
${check.length ? `<p class="small">Reste à vérifier : ${esc(check.join(', '))}.</p>` : ''}
<div class="ess2"><div><h3>Les outils du site</h3><dl>${r.overview.families.map((f) => `<dt>${esc(f.name)}</dt><dd>${esc(f.tools.slice(0, 5).join(', '))}${f.tools.length > 5 ? ` et ${f.tools.length - 5} autre${f.tools.length > 6 ? 's' : ''}` : ''}</dd>`).join('') || '<dd>Aucun outil reconnu.</dd>'}</dl></div>
<div><h3>Ce qu'ils font</h3><dl>${r.overview.situations.map((x) => `<dt>${esc(x.label)}</dt><dd>${esc(situationTxt(x))}</dd>`).join('')}</dl></div></div></section>`;
}

const table7 = (table, head, rows) => table(head, rows).replace('<table>', '<table class="t7">');

function annexHtml(a, table) {
  if (!a) return '';
  const parts = [];
  if (a.req.length) parts.push(`<h3>Envois vers les outils sans consentement</h3>
<p class="small">Première requête relevée pour chaque outil ; délai mesuré depuis le début du chargement de la page. Paramètres d'URL retirés.</p>
${table(['Outil', 'Situation', 'Requête', 'Délai', 'Réponse', 'Heure (Paris)', 'Requêtes'], a.req.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.when)}</td><td class="mono">${esc(x.request)}</td><td>${esc(x.delay)}</td><td>${esc(x.status)}</td><td>${esc(x.time)}</td><td>${esc(x.calls)}</td></tr>`))}`);
  if (a.cookies.length) parts.push(`<h3>Cookies déposés sans consentement</h3>
${table(['Outil', 'Situation', 'Cookies', 'Domaines'], a.cookies.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.when)}</td><td class="mono">${esc(x.names)}</td><td class="mono">${esc(x.domains)}</td></tr>`))}`);
  if (a.pings.length) parts.push(`<h3>Envois sans cookie (consentement refusé ou non donné)</h3>
${table(['Balise', 'Situation', 'Envois'], a.pings.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.when)}</td><td>${esc(x.n)}</td></tr>`))}`);
  if (a.incoh.length) parts.push(`<h3>Envois Google après acceptation avec un consentement incomplet</h3>
${table(['État transmis (gcs)', 'Événement', 'Envois'], a.incoh.map((x) => `<tr><td class="mono">${esc(x.gcs)}</td><td>${esc(x.en)}</td><td>${esc(x.n)}</td></tr>`))}`);
  if (a.collect.length) parts.push(`<h3>Points de collecte observés</h3>
${table(['Outil', 'Destination', 'Envois', 'Événements', 'Rejets'], a.collect.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td><span class="mono">${esc(x.endpoint)}</span>${x.evidence ? `<div class="small">${esc(x.evidence)}</div>` : ''}</td><td>${esc(x.hits)}</td><td>${esc(x.events)}</td><td>${esc(x.errors)}</td></tr>`))}`);
  if (!parts.length) return '';
  return `<h2 class="annex">Annexe : preuves observées</h2>
<p>Éléments relevés dans le navigateur pendant le diagnostic, pour vérification par vos équipes techniques.</p>
<div class="annex-b">${parts.join('\n')}</div>`;
}

function renderReport(r, { author } = {}) {
  author = author || (r.profile && r.profile.signature) || 'Metricmind';
  const d = new Date(r.date || Date.now());
  const dateTxt = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const lvl = (x) => `<span class="lvl lvl-${x === 'Élevé' ? 'h' : x === 'Moyen' ? 'm' : 'l'}">${esc(x)}</span>`;
  const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const axesN = r.synth.length;
  const AXES = {
    [AXN.consent]: () => `<h2>${AXN.consent}</h2>
${r.famRows.length ? table7(table, ['Famille d\'outils', 'À quoi ça sert', 'Outils', 'Sans choix du visiteur', 'Après « Tout refuser »', 'Après acceptation', 'Verdict'], r.famRows.map((f) => `<tr><td><b>${esc(f.family)}</b></td><td>${esc(f.role)}</td><td>${esc(f.tools)}</td><td>${esc(f.pre)}</td><td>${esc(f.ref)}</td><td>${esc(f.acc)}</td><td>${esc(f.verdict)}</td></tr>`)) : '<p>Aucun outil de mesure ou publicitaire observé.</p>'}
${r.attention.length ? `<h3>Points d'attention</h3>${table(['Outil', 'Ce qui se passe', 'Pourquoi c\'est un problème', 'Criticité'], r.attention.map((a) => `<tr><td><b>${esc(a.tool)}</b></td><td>${esc(a.what)}</td><td>${esc(a.why)}</td><td>${lvl(a.level)}</td></tr>`))}` : ''}
${r.cnilRef ? `<p class="small"><b>Repères CNIL.</b> ${r.cnilRef.map((x) => `${esc(x.text)} (<a href="${esc(x.url)}" target="_blank" rel="noopener">source CNIL</a>)`).join(' ; ')}.</p>` : ''}`,
    [AXN.cm]: () => `<h2>${AXN.cm}</h2>
${r.sigRows.length ? table(['Signal', 'Rôle', 'État par défaut', 'Statut'], r.sigRows.map((x) => `<tr><td class="mono">${esc(x.signal)}</td><td>${esc(x.label)}</td><td>${esc(x.def)}</td><td>${esc(x.status)}</td></tr>`)) : '<p>Aucun état de consentement lisible dans les envois Google.</p>'}
${r.seqTxt.length ? `<h3>Séquence observée</h3><ul>${r.seqTxt.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
${r.conseq2.length ? `<h3>Conséquences</h3><ul>${r.conseq2.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`,
    [AXN.collect]: () => `<h2>${AXN.collect}</h2>
${r.rows3.length ? table(['Élément', 'Constat', 'Statut'], r.rows3.map((x) => `<tr><td><b>${esc(x.item)}</b></td><td>${esc(x.finding)}</td><td>${esc(x.status)}</td></tr>`)) : '<p>Aucun envoi de mesure d\'audience observé.</p>'}`,
    [AXN.ads]: () => (r.rows4.length ? `<h2>${AXN.ads}</h2>
${table(['Élément', 'Constat', 'Statut'], r.rows4.map((x) => `<tr><td><b>${esc(x.item)}</b></td><td>${esc(x.finding)}${x.src ? ` <a href="${esc(x.src)}" target="_blank" rel="noopener">source</a>` : ''}</td><td>${esc(x.status)}</td></tr>`))}` : ''),
  };
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(r.angle === 'media' ? 'Audit signaux publicitaires & tracking' : 'Audit consentement & tracking')} : ${esc(r.domain)}</title>
<style>
:root{--ink:#1C1C2E;--muted:#5d6273;--line:#e3e5ec;--mint:#00A882;--deep:#00775C;--bg:#f6f7f9}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.bar{position:sticky;top:0;background:var(--ink);color:#fff;padding:10px 20px;display:flex;gap:10px;align-items:center;z-index:5;font-size:13px}
.bar button{font:inherit;padding:6px 12px;border-radius:7px;border:0;background:var(--mint);color:#fff;cursor:pointer}.bar span{opacity:.75}
.doc{max-width:900px;margin:24px auto;background:#fff;padding:48px 56px;border-radius:10px;box-shadow:0 2px 14px rgba(0,0,0,.06)}
h1{font-size:26px;margin:0 0 4px}.by{color:var(--muted);margin-bottom:28px}
h2{font-size:19px;margin:34px 0 10px;padding-bottom:6px;border-bottom:2px solid var(--mint)}h3{font-size:15px;margin:20px 0 8px}
table{width:100%;border-collapse:collapse;margin:10px 0 14px;font-size:13px}th{text-align:left;background:var(--bg);color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.02em}
th,td{border:1px solid var(--line);padding:8px 10px;vertical-align:top}
.lvl{display:inline-block;padding:2px 8px;border-radius:10px;font-size:12px;font-weight:600;white-space:nowrap}.lvl-h{background:#fde8e8;color:#b42318}.lvl-m{background:#fff3df;color:#9a5b00}.lvl-l{background:#eef0f4;color:#5d6273}.lvl-ok{background:#e3f6ef;color:var(--deep)}.lvl-na{background:#f6f7f9;color:#9aa0ad}.lvl-x{color:var(--deep)}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}.annex-b .mono{overflow-wrap:anywhere}pre{background:var(--bg);padding:12px 14px;border-radius:8px;font-size:12px;overflow:auto}
select{font:inherit;font-size:12.5px;border:1px solid var(--line);border-radius:6px;padding:2px 4px;background:#fff}
[contenteditable]:focus{outline:2px dashed var(--mint);outline-offset:4px}
.foot{color:var(--muted);font-size:12px;margin-top:30px}
/* v0.37.13 : vue d'ensemble des axes et offres en clair */
.axes{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px}.ax{flex:1;min-width:150px;border-radius:8px;padding:10px 12px;border-left:5px solid}.ax b{display:block;font-size:13px}.ax span{font-size:12.5px}.ax-h{background:#fde8e8;border-color:#d23c3c;color:#8e2a2a}.ax-m{background:#fff3df;border-color:#e29b00;color:#7a4b00}.ax-l{background:#eef0f4;border-color:#9aa0ad;color:#3d4250}.ax-ok{background:#e3f6ef;border-color:#00A882;color:#00594a}.ax-na{background:#f6f7f9;border-color:#d5d8e0;color:#9aa0ad}
.offer2{border:1px solid var(--line);border-left:4px solid var(--mint);border-radius:8px;padding:12px 16px;margin:10px 0;break-inside:avoid}.offer2 h3{margin:0 0 6px}.offer2 p{margin:6px 0 2px;font-size:13.5px}.offer2 ul{margin:0 0 4px;padding-left:20px;font-size:13.5px}
.small{color:var(--muted);font-size:12.5px;margin:4px 0}
@page{size:A4;margin:14mm 0}
@media print{body{background:#fff}.bar{display:none}.doc{box-shadow:none;margin:0;max-width:none;padding:0 15mm;border-radius:0}tr,pre{break-inside:avoid}h2.annex{break-before:page}h2,h3{break-after:avoid;break-inside:avoid}.t7{table-layout:fixed}.t7 td,.t7 th{overflow-wrap:anywhere}.t7 th:nth-child(1){width:16%}.t7 th:nth-child(2){width:16%}.t7 th:nth-child(3){width:15%}.t7 th:nth-child(4),.t7 th:nth-child(5){width:14%}.t7 th:nth-child(6){width:13%}.t7 th:nth-child(7){width:12%}.t7 th{overflow-wrap:normal}table{font-size:11.5px}th,td{padding:6px 7px;hyphens:auto;overflow-wrap:break-word}th{font-size:10.5px}h2::after,h3::after{content:'';display:block;height:90px;margin-bottom:-90px}select{border:0;appearance:none;-webkit-appearance:none;padding:0}}
.ess{break-after:page}.lad{list-style:none;margin:10px 0 18px;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.lad li{border:1px solid var(--line);border-top:4px solid #9CA3AF;border-radius:0 0 8px 8px;padding:10px 12px}.lad b{display:block;font-size:13px;margin-bottom:6px;min-height:2.6em}.lad-h{border-top-color:#DC2626!important}.lad-m{border-top-color:#D97706!important}.lad-ok{border-top-color:#16A34A!important}
.prio{margin:8px 0 14px;padding:0;list-style:none;counter-reset:p}.prio li{counter-increment:p;position:relative;padding:8px 0 8px 36px;border-bottom:1px solid var(--line);break-inside:avoid}.prio li::before{content:counter(p);position:absolute;left:0;top:9px;width:24px;height:24px;border-radius:50%;background:var(--ink);color:#fff;font-size:13px;font-weight:700;text-align:center;line-height:24px}.prio li>b,.prio li>span{display:block}.prio li>span{font-size:13px;line-height:1.45;margin-top:2px}
.ess2{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:16px}.ess2 dl{margin:0;font-size:12.5px;line-height:1.45}.ess2 dt,.ess2 dd{display:inline;margin:0}.ess2 dt{color:var(--muted)}.ess2 dt::after{content:" : "}.ess2 dd::after{content:"";display:block;height:6px}@media screen and (max-width:700px){.lad,.ess2{grid-template-columns:1fr 1fr}}
.stp{margin:14px 0;padding:10px 14px;border:1px solid #E5E7EB;border-left:4px solid #9CA3AF;border-radius:8px;break-inside:avoid}.stp-h{border-left-color:#DC2626}.stp-m{border-left-color:#D97706}.stp-ok{border-left-color:#16A34A}.stp h3{margin:0 0 6px;font-size:16px}.stp h3 .lvl{margin-left:8px;font-size:12px;vertical-align:middle}.stp p{margin:4px 0}
</style></head><body>
<div class="bar"><button onclick="window.print()">Enregistrer en PDF</button><span>Texte modifiable directement dans la page avant export · les statuts se choisissent dans les menus</span></div>
<article class="doc" contenteditable="true" spellcheck="true">
<h1>${r.angle === 'media' ? 'Audit signaux publicitaires &amp; tracking' : 'Audit consentement &amp; tracking'} : ${esc(r.domain)}</h1>
<div class="by">${esc(dateTxt)} · ${esc(author)}</div>

${essentiel(r)}
<h2>Synthèse</h2>
${(() => {
  // v0.37.28 : synthèse = étapes du parcours cible, même statut et même couleur que la page d'audit
  const st = (x) => STATUS[x.status] || STATUS['à vérifier'];
  const names = (k) => r.synth.filter((x) => x.status === k).map((x) => (/^Consent/.test(x.axis) ? `le ${x.axis}` : x.axis.charAt(0).toLowerCase() + x.axis.slice(1)));
  const jn = (a) => a.join(', ').replace(/, ([^,]*)$/, ' et $1');
  const P = names('prioritaire'); const T = names('à traiter'); const V = names('à vérifier');
  const lead = P.length ? `Point${P.length > 1 ? 's' : ''} prioritaire${P.length > 1 ? 's' : ''} : ${jn(P)}${T.length ? ` ; à traiter ensuite : ${jn(T)}` : ''}.`
    : T.length ? `Aucun point prioritaire. À traiter : ${jn(T)}${V.length ? ` ; à vérifier : ${jn(V)}` : ''}.`
    : V.length ? `Aucun point à traiter ; des points restent à vérifier (${jn(V)}).` : 'Les étapes vérifiables de l\'extérieur sont en place.';
  return `<p>${r.angle === 'media' ? `Ce diagnostic montre ce qui pèse sur la mesure ${r.words ? `de vos ${r.words.items} et sur` : 'et'} la performance de vos campagnes. ` : 'Ce diagnostic montre où en sont le consentement et la fiabilité de votre mesure. '}Réalisé de l'extérieur, sans accès à vos outils, il suit ${r.synth.filter((x) => x.axis !== AXN.perf).length} étapes${r.synth.some((x) => x.axis === AXN.perf) ? ', complétées par les performances et les tests' : ''}, présentées de la plus urgente à la moins urgente. ${lead}</p>
${(() => {
  // v0.37.40 (B28) : une étape = un bloc « constaté → implication → ce qu'il faut faire → notre accompagnement », dans l'ordre de gravité
  // (à égalité, ordre du parcours) ; les étapes en place ou sans objet tiennent en une ligne à la fin.
  const { RANK } = require('../target');
  const T = r.target || { steps: [] }; 
  const stepOf = (x) => T.steps.find((y) => y.title === x.axis) || null;
  const perfAct = (r.recos.find((y) => y.axis === AXN.perf) || {}).action;
  const items = r.synth.map((x, i) => [x, i]).sort((a, b) => ((RANK[a[0].status] ?? 2) - (RANK[b[0].status] ?? 2)) || (a[1] - b[1])).map((y) => y[0]);
  const open = items.filter((x) => x.status !== 'en place' && x.status !== 'sans objet');
  const done = items.filter((x) => x.status === 'en place');
  const block = (x) => { const t = stepOf(x); const act = t ? t.action : x.axis === AXN.perf ? perfAct : null; const off = t ? t.offers : [];
    return `<div class="stp stp-${st(x)[0]}"><h3>${esc(x.axis)} <span class="lvl lvl-${st(x)[0]}">${st(x)[1]}</span></h3>
<p><b>Ce qu'on a constaté :</b> ${esc(x.seen)}</p>
<p><b>Ce que ça implique :</b> ${esc(x.impact)}</p>
${act ? `<p><b>Ce qu'il faut faire :</b> ${esc(act)}</p>` : ''}
${t && t.note ? `<p class="small"><b>Ce que ça change :</b> ${esc(t.note.change)}. <b>Ce que ça ne change pas :</b> ${esc(t.note.noChange)}.</p>` : ''}
${off.length ? `<p><b>Notre accompagnement :</b> ${esc(off.map((o) => o.title).join(', '))}.</p>` : ''}</div>`; };
  return open.map(block).join('\n') + (done.length ? `<p><b>En place :</b> ${done.map((x) => `${esc(x.axis)} (${esc(x.seen)})`).join(' ; ')}.</p>` : '');
})()}`;
})()}
${r.positives.length ? `<p><b>Points positifs :</b> ${esc(r.positives.join(' · '))}.</p>` : ''}

${r.order.map((ax) => AXES[ax] ? AXES[ax]() : '').filter(Boolean).map((h, k) => h.replace('<h2>', `<h2>Axe ${k + 1} : `)).join('\n')}

<h2>Recommandations</h2>
<p>${r.recos.filter((x) => x.p === 'P1').length ? 'Les actions P1 sont à traiter en premier' : 'Pas d\'action bloquante'}${r.recos.some((x) => x.p === 'À étudier') ? ' ; les actions « À étudier » relèvent d\'un choix à faire avec votre DPO' : ''} ; les statuts se mettent à jour au fil du projet.</p>
${table(['Axe', 'Priorité', 'Action', 'Owner', 'Statut'], r.recos.map((x) => `<tr><td>${esc(x.axis)}</td><td><b>${esc(x.p)}</b></td><td>${esc(x.action)}${x.code ? `<pre>${esc(x.code)}</pre>` : ''}</td><td>${esc(x.owner)}</td><td contenteditable="false"><select><option>À faire</option><option>En cours</option><option>Fait</option></select></td></tr>`))}

${(() => { const strong = shownOffers(r.offers); return strong.length ? `<h2>Notre accompagnement</h2>
<p>Ce que nous proposons pour traiter les points principaux, à ajuster après un échange sur vos priorités.</p>
${strong.map((o) => `<div class="offer2"><h3>${esc(o.title)}${o.price ? ` <span style="font-weight:400;color:var(--muted)">· ${esc(o.price)}</span>` : ''}</h3><p><b>Ce que nous avons vu</b></p><ul>${o.because.filter((f) => f.level !== 'Faible').map((f) => `<li>${esc(f.label)}</li>`).join('')}</ul><p><b>Ce que nous faisons</b></p><ul>${(o.deliverables || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul><p><b>Ce que vous y gagnez :</b> ${esc(o.promise)}.</p></div>`).join('')}` : ''; })()}

${r.outside.length ? `<h2>Observations hors périmètre</h2><ul>${r.outside.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}

${list(r.deadlines).length ? `<h2>Échéances à venir</h2>
<p>Changements annoncés par Google qui peuvent concerner votre site, d'après ce que nous y avons observé. Ce ne sont pas des anomalies : ils sont à anticiper.</p>
${r.deadlines.map((d) => `<div class="stp"><h3>${esc(d.when)} : ${esc(d.title)}</h3>
<p><b>Pourquoi vous :</b> ${esc(d.seen)}.</p><p><b>Ce qui change :</b> ${esc(d.text)}${d.extra ? ` ${esc(d.extra)}` : ''}</p><p><b>À faire :</b> ${esc(d.action)}</p>
<p class="small">${d.reported ? 'Date annoncée par Google à ses clients par e-mail, rapportée par la presse spécialisée. ' : ''}Sources : ${d.sources.map((k) => SOURCES[k]).filter(Boolean).map((x) => `<a href="${esc(x.url)}">${esc(x.publisher)}</a>`).join(', ')}.</p></div>`).join('')}` : ''}

<h2>Périmètre et limites</h2>
<ul>${r.limits.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
${annexHtml(r.annex, table)}
</article></body></html>`;
}

// ---------- Rapport Court / Détaillé (v0.33) ----------
// Une seule page, aucun contenu dupliqué : la bascule de la barre masque les parties détaillées (classe « long »).
// Court : synthèse, constats clés (les mêmes que le mail d'approche), recommandations P1, accompagnement, limites en 3 lignes.
// Détaillé : tout le rapport ; les « Observations hors périmètre » sont rangées dans « Périmètre et limites ».
// Ouverture directe en version courte : ajouter ?mode=court à l'adresse du rapport.
const renderReportFull = renderReport;

// Exécuté dans la page du rapport (injecté tel quel) : marque les parties détaillées et gère la bascule
function reportModesClient() {
  var doc = document.querySelector('article.doc'); if (!doc) return;
  var KEEP = /^(Recommandations|Notre accompagnement|Échéances à venir|Périmètre et limites)/;
  var keep = true; var sec = ''; var limDone = false;
  Array.prototype.slice.call(doc.children).forEach(function (el) {
    if (el.tagName === 'SECTION') return; // « L'essentiel » : dans les deux versions
    if (el.tagName === 'H2') { sec = el.textContent.trim(); keep = KEEP.test(sec); }
    if (!keep) { el.classList.add('long'); return; }
    if (/^Recommandations/.test(sec) && el.tagName === 'TABLE' && el.tBodies[0]) {
      var n = 0;
      Array.prototype.forEach.call(el.tBodies[0].rows, function (tr) { if (tr.cells[1] && tr.cells[1].textContent.trim() === 'P1') n++; else tr.classList.add('long'); });
      if (!n) el.classList.add('long');
    }
    if (/^Périmètre/.test(sec) && el.tagName !== 'H2') {
      if (el.tagName === 'UL' && !limDone) { limDone = true; Array.prototype.forEach.call(el.children, function (li, i) { if (i > 2) li.classList.add('long'); }); }
      else el.classList.add('long');
    }
  });
  var btns = document.querySelectorAll('.modes button');
  function setMode(m) {
    document.body.classList.toggle('court', m === 'court');
    Array.prototype.forEach.call(btns, function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === m); });
    try { history.replaceState(null, '', location.pathname + (m === 'court' ? '?mode=court' : '')); } catch (e) { /* sans effet */ }
  }
  Array.prototype.forEach.call(btns, function (b) { b.onclick = function () { setMode(b.getAttribute('data-mode')); }; });
  setMode(/[?&]mode=court/.test(location.search) ? 'court' : 'detail');
}

function renderReportModes(r, opts) {
  let html = renderReportFull(r, opts || {});
  // 1) Observations hors périmètre : sous-partie de « Périmètre et limites »
  const out = html.match(/<h2>Observations hors périmètre<\/h2>(<ul>[\s\S]*?<\/ul>)\s*/);
  if (out) {
    const rest = html.replace(out[0], '');
    const i = rest.indexOf('<h2>Périmètre et limites</h2>');
    const j = i < 0 ? -1 : rest.indexOf('</ul>', i);
    if (j > -1) html = `${rest.slice(0, j + 5)}\n<h3>Observations hors périmètre</h3>${out[1]}${rest.slice(j + 5)}`;
  }
  // 2) Constats clés (version courte) : les mêmes que le mail d'approche (prospect.js, chargé ici pour éviter un require circulaire)
  let top;
  top = require('../findings').topFindings(r);
  const lv = (x) => `<span class="lvl lvl-${x === 'Élevé' ? 'h' : x === 'Moyen' ? 'm' : 'l'}">${esc(x)}</span>`;
  const key = list(top).length ? `<div class="court"><h3>Constats clés</h3><ul>${top.map((f) => `<li>${lv(f.level)} <b>${esc(f.label)}</b>${f.detail ? ` (${esc(f.detail)})` : ''}</li>`).join('')}</ul></div>\n\n` : '';
  const k = html.search(/<h2>(Axe 1 : |Recommandations<\/h2>)/);
  if (key && k > -1) html = html.slice(0, k) + key + html.slice(k);
  // 3) Bascule dans la barre, styles et script
  const css = 'body.court .long{display:none!important}body:not(.court) .court{display:none}.court ul{list-style:none;padding:0}.court li{margin:6px 0}'
    + '.modes{display:inline-flex;gap:0;margin-left:4px}.bar .modes button{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:0}'
    + '.bar .modes button:first-child{border-radius:7px 0 0 7px}.bar .modes button:last-child{border-radius:0 7px 7px 0;border-left:0}.bar .modes button.on{background:#fff;color:var(--ink)}';
  const printBtn = '<button onclick="window.print()">Enregistrer en PDF</button>';
  if (!html.includes('</style>') || !html.includes(printBtn) || !html.includes('</body>')) return html; // structure inattendue : rapport détaillé seul
  return html.replace('</style>', `${css}\n</style>`)
    .replace(printBtn, `${printBtn}<div class="modes"><button type="button" data-mode="detail">Détaillé</button><button type="button" data-mode="court">Court</button></div>`)
    .replace('</body>', `<script>(${reportModesClient.toString()})();</script>\n</body>`);
}

module.exports = { renderReportFull, renderReportModes, annexHtml };
