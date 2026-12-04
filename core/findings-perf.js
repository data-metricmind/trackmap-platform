// findings-perf.js — Constats de l'axe « Performances et capacité à tester » (v0.37), ajoutés aux constats de core/profile.js.
// Déterministes : Core Web Vitals de visiteurs réels (seuils Google), poids mesuré, outils de test relevés dans le scan.
module.exports = {
  perf_cwv_poor: { label: 'Core Web Vitals mobiles au-dessus des seuils de Google', axis: 'perf', media: true },
  perf_heavy_third_party: { label: 'Balises marketing chargées avant l\'affichage de la page', axis: 'perf', media: false },
  tests_without_consent: { label: 'Outil de test actif sans choix du visiteur', axis: 'perf', media: false },
  tests_consent_only: { label: 'Tests limités aux visiteurs qui acceptent les cookies', axis: 'perf', media: false },
  test_safari_reassign: { label: 'Affectation des tests limitée à 7 jours sur Safari', axis: 'perf', media: false },
  test_flicker_risk: { label: 'Outil de test chargé par le gestionnaire de balises (clignotement possible)', axis: 'perf', media: false },
  replay_sample_partial: { label: 'Cartes de chaleur limitées aux visiteurs qui acceptent', axis: 'perf', media: false },
  // v0.37.4 : plus jamais relevé (l'absence d'outil de test n'est pas un problème) ; gardé pour les profils qui le citent encore
  no_test_tool: { label: 'Aucun outil de test observé', axis: 'perf', media: false },
};
