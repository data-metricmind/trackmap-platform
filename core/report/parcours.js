// report/parcours.js — Bloc « Parcours de conversion » : constats et recommandations du parcours enregistré, tableau du rapport.
// Extrait de core/report.js (v0.37.29) sans changement de comportement.
const { esc, list, AXN } = require('./util');
const { LABELS } = require('../conversion');

const CONV_RECO = {
  conv_not_sent: (f) => `Envoyer les étapes ${f.detail} (déjà préparées dans le dataLayer) à GA4 et aux plateformes publicitaires.`,
  conv_absent: (f) => `Confirmer puis mesurer les étapes ${f.detail} : l'action a été faite pendant les tests, sans aucun envoi observé.`,
  conv_dup: (f) => `Supprimer le double envoi (${f.detail}) : une seule balise par événement et par plateforme.`,
  conv_no_value: (f) => `Compléter les envois du tunnel (${f.detail}) : valeur, devise et liste des produits.`,
  conv_ads_missing: () => 'Envoyer les étapes du tunnel au pixel Meta (AddToCart, InitiateCheckout ou Lead), avec le même event_id que l\'API Conversions si elle est utilisée.',
};
// v0.38.0 : un site peut avoir plusieurs parcours testés (achat et contact, par exemple) : un tableau par parcours, constats regroupés
function addParcours(r, s, profile) {
  const all = s ? (list(s.conversionJourneys).length ? s.conversionJourneys : [s.conversionJourney].filter(Boolean)) : [];
  if (!r || !all.length) return r;
  const cvs = all.map((j) => { try { return { ...require('../conversion').analyzeConversion(j, s), guided: !!j.guided, before: j.recordedAt && s.capturedAt && j.recordedAt < s.capturedAt }; } catch (_) { return null; } }).filter((x) => x && x.steps);
  if (!cvs.length) return r;
  r.convJourneys = cvs; [r.convJourney] = cvs;
  const merged = {}; const RANK = { 'Élevé': 3, Moyen: 2, Faible: 1 };
  cvs.flatMap((x) => x.findings).forEach((f) => { const m = merged[f.id]; if (!m) merged[f.id] = { ...f }; else { if (f.detail && !m.detail.includes(f.detail)) m.detail += ` ; ${f.detail}`; if (RANK[f.level] > RANK[m.level]) m.level = f.level; } });
  const cv = { findings: Object.values(merged), steps: cvs.flatMap((x) => x.steps) };
  // v0.38.0 : la limite « aucun formulaire, aucun achat » n'est plus vraie quand les tests les ont faits
  if (cv.steps.some((x) => ['generate_lead', 'purchase', 'sign_up', 'newsletter_signup'].includes(x.id) && x.done)) r.limits = list(r.limits).map((x) => (/^Aucun formulaire n'a été rempli/.test(x) ? 'Le parcours de conversion a été testé une fois, avec des données de test : les autres formulaires et parcours ne sont pas vérifiés.' : x));
  const { FINDINGS, matchOffers } = require('../profile'); const W = { 'Élevé': 3, Moyen: 2, Faible: 1 };
  const known = new Set(list(r.findings).map((f) => f.id));
  cv.findings.forEach((f) => { if (!known.has(f.id)) r.findings.push({ ...(FINDINGS[f.id] || { label: f.id, axis: 'ads', media: true }), id: f.id, level: f.level, detail: f.detail }); });
  r.findings.sort((a, b) => (W[b.level] - W[a.level]));
  try { r.offers = matchOffers(r.findings, profile || require('../profile').load()); } catch (_) { /* offres inchangées */ }
  cv.findings.forEach((f) => { if (CONV_RECO[f.id]) r.recos.push({ axis: AXN.ads, p: f.level === 'Élevé' ? 'P1' : 'P2', action: CONV_RECO[f.id](f), owner: 'Équipe tag management' }); });
  return r;
}
function addParcoursHtml(html, r) {
  const cvs = list(r && r.convJourneys).filter((x) => x.type); if (!cvs.length || typeof html !== 'string') return html;
  const block = cvs.map(parcoursBlock).join('');
  const at = html.indexOf('<h2>Recommandations</h2>');
  return at > -1 ? html.slice(0, at) + block + html.slice(at) : html.replace('</body>', `${block}</body>`);
}
function parcoursBlock(cv) {
  const tools = cv.tools.length ? cv.tools : ['GA4'];
  const cell = (st, t) => (!st.done ? (st.marked ? ((st.near.length || st.nearUnread.length) ? 'à vérifier' : '<b>non</b>') : '<span class="muted">non testé</span>') : st.sent[t] ? (st.dup.includes(t) ? '<b>oui, en double</b>' : 'oui') : 'non');
  const rows = cv.steps.map((st) => `<tr><td><b>${esc(st.label)}</b>${st.page ? `<div class="small muted">${esc(st.page)}</div>` : ''}</td><td>${st.done ? (st.pushed ? `oui <span class="small muted">${esc(st.pushedName)}</span>` : 'non') : st.marked ? ((st.near.length || st.nearUnread.length) ? 'à vérifier' : '<b>non</b>') : '<span class="muted">non testé</span>'}</td>${tools.map((t) => `<td>${cell(st, t)}</td>`).join('')}<td class="small">${st.done && st.missing.length ? `sans ${esc(st.missing.join(', '))}` : st.marked && !st.done ? (st.near.length ? `action faite, événement à rapprocher : ${esc(st.near.slice(0, 3).join(', '))}` : st.nearUnread.length ? `action faite, envoi non lisible vers ${esc(st.nearUnread.slice(0, 3).join(', '))}` : 'action faite, aucun envoi observé') : ''}</td></tr>`).join('');
  return `<div class="long"><h2>Parcours de conversion${cv.guided ? ` : ${esc(LABELS[cv.type])}` : ''}</h2>
<p>Parcours ${cv.guided ? '' : cv.type === 'ecommerce' ? 'd\'achat ' : 'de formulaire '}rejoué dans un navigateur${cv.before ? ` le ${new Date(cv.recordedAt).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}, avant les autres relevés de ce rapport` : ''}, ${cv.consentless ? '<b>sans consentement donné</b> (les outils qui attendent le choix n\'apparaissent pas)' : 'après acceptation des cookies'} : ce que le site prépare (dataLayer) et ce que chaque outil reçoit, étape par étape.</p>
<table><thead><tr><th>Étape</th><th>dataLayer</th>${tools.map((t) => `<th>${esc(t)}</th>`).join('')}<th>Remarque</th></tr></thead><tbody>${rows}</tbody></table>
<p class="small muted">oui : reçu · en double : reçu deux fois pour une seule action · non : rien reçu · non testé : étape non faite pendant le parcours. Google Ads et Floodlight : envois partis dans les 5 secondes qui suivent l'étape. ${esc(cv.note)}</p></div>
`;
}

module.exports = { addParcours, addParcoursHtml, CONV_RECO };
