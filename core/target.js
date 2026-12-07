// target.js — Parcours cible (v0.37.27, échelle v0.37.28) : les constats du rapport rangés en 4 étapes, dans l'ordre où on les traite avec le client.
// Statut d'une étape = son pire constat observé : Élevé → « prioritaire », Moyen → « à traiter » ; s'il ne reste que des constats faibles
// ou à confirmer → « à vérifier » ; aucun constat → « en place » ; « sans objet » quand l'étape ne s'applique pas (pas de balise Google, pas de publicité).
// Aucun nouveau verdict ici : tout vient des constats du rapport (registre core/findings.js).
const { REGISTRY } = require('./findings');

const STEPS = [
  { id: 'conformite', title: 'Conformité', goal: 'Rien ne collecte avant le choix du visiteur ni après un refus ; les outils exemptés sont documentés.',
    axes: ['consent'], also: ['tests_without_consent'] },
  { id: 'consent_mode', title: 'Consent Mode', goal: 'Les balises Google reçoivent l\'état de consentement par défaut et sa mise à jour, sur toutes les pages ; le mode retenu est validé par le DPO.',
    axes: ['cm'], applies: (ctx) => ctx.google },
  { id: 'signaux', title: 'Signaux de conversion', goal: 'Les conversions arrivent complètes aux plateformes : conversions améliorées Google Ads, API Conversions Meta dédupliquée, étapes du tunnel envoyées.',
    axes: ['ads'], applies: (ctx) => ctx.ads },
  { id: 'first_party', title: 'Collecte first-party', goal: 'Les données passent par un relais sur un sous-domaine servi par l\'infrastructure du site (reverse proxy ou Google Tag Gateway) : identifiant visiteur conservé 13 mois sur Safari, campagnes rattachées à leur source.',
    axes: ['collect'] },
];

function computeTarget(r, summary) {
  const m = (summary || {}).measurement || {};
  const ctx = r.targetCtx && !summary ? r.targetCtx : {
    google: Object.keys(m.consentByDestination || {}).length > 0 || (Array.isArray(m.consentByDestination) && m.consentByDestination.length > 0) || (r.findings || []).some((f) => (REGISTRY[f.id] || {}).axis === 'cm'),
    ads: (r.adsTools || []).length > 0 || (r.findings || []).some((f) => (REGISTRY[f.id] || {}).axis === 'ads'),
  };
  const steps = STEPS.map((st) => {
    const fs = (r.findings || []).filter((f) => st.axes.includes((REGISTRY[f.id] || {}).axis) || (st.also || []).includes(f.id));
    const strong = fs.filter((f) => f.level !== 'Faible' && (REGISTRY[f.id] || {}).proof !== 'a_confirmer');
    const status = st.applies && !st.applies(ctx) && !fs.length ? 'sans objet' : strong.some((f) => f.level === 'Élevé') ? 'prioritaire' : strong.length ? 'à traiter' : fs.length ? 'à vérifier' : 'en place';
    const sy = (r.synth || []).find((x) => x.axis === st.title); // v0.37.31 : ce qui a été constaté (synthèse du rapport), distinct de la cible
    return { id: st.id, title: st.title, goal: st.goal, seen: sy ? sy.seen : null, status, findings: fs.map((f) => f.id), action: strong[0] ? (REGISTRY[strong[0].id] || {}).action : fs[0] ? (REGISTRY[fs[0].id] || {}).action : null };
  });
  const next = steps.find((x) => x.status === 'prioritaire') || steps.find((x) => x.status === 'à traiter') || steps.find((x) => x.status === 'à vérifier') || null;
  return { ctx, steps, next: next ? next.id : null, done: steps.filter((x) => x.status === 'en place').length, applicable: steps.filter((x) => x.status !== 'sans objet').length };
}

module.exports = { computeTarget, STEPS };
