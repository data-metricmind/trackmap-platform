// report/statuts.js — Statut des étapes dans la synthèse, à partir du parcours cible (core/target.js), comme la page d'audit.
// Extrait de core/report.js (v0.37.29) sans changement de comportement.
const { AXN, STEP_ORDER } = require('./util');

// v0.37.28 : la synthèse du rapport prend le statut des étapes du parcours cible (core/target.js), comme la page d'audit
const STEP_ID = { [AXN.consent]: 'conformite', [AXN.cm]: 'consent_mode', [AXN.ads]: 'signaux', [AXN.collect]: 'first_party' };
function withTarget(r, s) {
  const { computeTarget } = require('../target');
  const t = computeTarget(r, s); r.target = t; r.targetCtx = t.ctx;
  const byLevel = (l) => (l === 'Élevé' ? 'prioritaire' : l === 'Moyen' ? 'à traiter' : 'à vérifier');
  (r.synth || []).forEach((x) => { const st = t.steps.find((y) => y.id === STEP_ID[x.axis]); x.status = st ? st.status : byLevel(x.level); });
  (r.synth || []).sort((a, b) => STEP_ORDER.indexOf(a.axis) - STEP_ORDER.indexOf(b.axis));
  (r.recos || []).sort((a, b) => STEP_ORDER.indexOf(a.axis) - STEP_ORDER.indexOf(b.axis));
  return r;
}

module.exports = { withTarget, STEP_ID };
