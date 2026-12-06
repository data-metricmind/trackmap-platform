// report/review.js — Relecture avant envoi (captures/<id>/review.json) : constats, points d'attention et recommandations écartés retirés du rapport et du mail.
// Extrait de core/report.js (v0.37.29) sans changement de comportement.
const { list } = require('./util');

// v0.37.21 : relecture avant envoi (captures/<id>/review.json) : constats, points d'attention et recommandations écartés retirés du rapport et du mail
function reviewKey(x) { const s = String(x || ''); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function applyReview(r, rv, profile) {
  if (!r || !rv) return r;
  const exF = new Set(list(rv.excludedFindings)); const exA = new Set(list(rv.excludedAttention)); const exR = new Set(list(rv.excludedRecos));
  if (exF.size) { r.findings = list(r.findings).filter((f) => !exF.has(f.id)); try { r.offers = require('../profile').matchOffers(r.findings, profile || require('../profile').load()); } catch (_) { /* offres inchangées */ } }
  if (exA.size) r.attention = list(r.attention).filter((a) => !exA.has(reviewKey(`${a.tool}|${a.what}`)));
  if (exR.size) r.recos = list(r.recos).filter((x) => !exR.has(reviewKey(x.action)));
  if (exF.size) require('./statuts').withTarget(r, null); // v0.37.28 : statuts des étapes recalculés sans les constats écartés
  return r;
}

module.exports = { reviewKey, applyReview };
