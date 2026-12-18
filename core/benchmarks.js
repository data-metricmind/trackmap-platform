// benchmarks.js — Hypothèses de marché utilisées pour ESTIMER la perte de mesure d'un prospect
// ⚠️ Ce sont des moyennes marché, pas les chiffres du prospect. Uniquement des valeurs publiées et sourcées
//    (aucune hypothèse maison). Proposer de recaler sur ses données GA4 (répartition navigateurs, taux de consentement réel).
// Mettre à jour à chaque trimestre : date + source obligatoires.

module.exports = {
  updatedAt: '2026-12-14',
  market: 'France',

  // Part de trafic par navigateur — StatCounter, France, tous devices, septembre 2026
  browserShare: {
    value: { chrome: 0.595, safari: 0.20, edge: 0.07, firefox: 0.066, samsung: 0.031, other: 0.038 },
    source: 'StatCounter Global Stats, France, all platforms, Sept. 2026',
    url: 'https://gs.statcounter.com/browser-market-share/all/france',
  },

  // Refus de consentement — Commanders Act Privacy Barometer 2025 (1 300+ bannières, janv.–mai 2025)
  // Valeur publiée uniquement (22 %) : pas de fourchette inventée.
  consentRefusal: {
    value: 0.22,
    source: 'Commanders Act, Privacy Barometer 2025 (France, 78 % acceptation / 22 % refus)',
    url: 'https://www.commandersact.com/the-quantum-lounge/trends/privacy-barometer-2025/',
  },

  // Sanctions CNIL sur les traceurs (article 82 de la loi Informatique et Libertés). Décisions publiées par la CNIL uniquement.
  // Affichées dans le rapport seulement si le site présente le même type de manquement (outil actif avant le choix ou après refus).
  cnilSanctions: {
    examples: [
      { who: 'Shein', amount: '150 M€', date: 'septembre 2025', what: 'cookies publicitaires déposés dès l\'arrivée sur le site, et toujours déposés ou lus après un refus', url: 'https://www.cnil.fr/fr/cookies-deposes-sans-consentement-la-cnil-sanctionne-shein-dune-amende-de-150-millions-deuros' },
      { who: 'Fnac', amount: '7 M€', date: 'octobre 2026', what: 'traceur déposé sans consentement dans l\'application mobile, malgré le refus de l\'utilisateur', url: 'https://www.cnil.fr/fr/sanction-cookies-app-fnac' },
    ],
    smallSites: { text: '38 sanctions en procédure simplifiée entre juin et octobre 2026 (302 800 € au total), notamment pour des cookies', url: 'https://www.cnil.fr/fr/thematique/cnil/sanctions' },
  },

  // Bloqueurs : aucune source publique fiable sur la part de visites dont l'analytics est bloqué.
  // → non chiffré par défaut ; seul un chiffre mesuré par le client (recalage) est utilisé.
};
