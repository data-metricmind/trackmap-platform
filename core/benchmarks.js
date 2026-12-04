// benchmarks.js — Hypothèses de marché utilisées pour ESTIMER la perte de mesure d'un prospect
// ⚠️ Ce sont des moyennes marché, pas les chiffres du prospect. Uniquement des valeurs publiées et sourcées
//    (aucune hypothèse maison). Proposer de recaler sur ses données GA4 (répartition navigateurs, taux de consentement réel).
// Mettre à jour à chaque trimestre : date + source obligatoires.

module.exports = {
  updatedAt: '2026-10-07',
  market: 'France',

  // Part de trafic par navigateur — StatCounter, France, tous devices, septembre 2026
  browserShare: {
    value: { chrome: 0.595, safari: 0.20, edge: 0.07, firefox: 0.066, samsung: 0.031, other: 0.038 },
    source: 'StatCounter Global Stats — France, all platforms, Sept. 2026',
    url: 'https://gs.statcounter.com/browser-market-share/all/france',
  },

  // Refus de consentement — Commanders Act Privacy Barometer 2025 (1 300+ bannières, janv.–mai 2025)
  // Valeur publiée uniquement (22 %) : pas de fourchette inventée.
  consentRefusal: {
    value: 0.22,
    source: 'Commanders Act — Privacy Barometer 2025 (France, 78 % acceptation / 22 % refus)',
    url: 'https://www.commandersact.com/the-quantum-lounge/trends/privacy-barometer-2025/',
  },

  // Bloqueurs : aucune source publique fiable sur la part de visites dont l'analytics est bloqué.
  // → non chiffré par défaut ; seul un chiffre mesuré par le client (recalage) est utilisé.
};
