// findings.js — Registre unique des constats (v0.37.26).
// Un constat = un id stable, défini ICI une seule fois : libellé client, axe, poids sur les campagnes (media),
// niveau de preuve, et phrase du mail d'approche. Le calcul du constat (quand il est relevé, avec quel détail et quel niveau)
// reste dans core/report.js et ses modules ; tout le reste se lit ici (profil et offres, mail, écran de validation).
//
// Champs :
//   label  libellé en langage client (rapport, validation, paramétrage des offres)
//   axis   étape du parcours cible : consent (Conformité) | cm (Consent Mode) | ads (Signaux de conversion) |
//          collect (Collecte first-party) | perf (Performances et tests, en complément)
//   media  pèse sur la performance des campagnes (départage le choix des constats du mail en angle média)
//   proof  'observe' : établi par une requête, un cookie ou un paramètre relevé pendant le scan
//          'a_confirmer' : déduit ou non visible depuis le navigateur ; reste dans le rapport, n'entre JAMAIS dans le mail
//   mail   phrase du mail d'approche ({d} = détail du constat) ; null si le constat ne sort pas dans le mail
//          (toujours null pour un constat à confirmer)
//   impact ce que ça change pour le client, en une phrase (page d'audit, lisible par un non-expert)
//   action ce qu'il faut faire, en une phrase
//
// Ajouter un constat : une entrée ici, son calcul dans le rapport, un scan de test (voir docs/ARCHITECTURE.md §4).
// L'ordre des entrées est l'ordre d'affichage dans l'écran de paramétrage des offres.

const REGISTRY = {

  // ---------- Consentement ----------
  ads_no_consent: {
    label: "Balises publicitaires actives sans consentement",
    axis: "consent", media: true, proof: "observe",
    mail: "des balises publicitaires{d} sont actives ou déposent des cookies avant le choix du visiteur",
    impact: "Données publicitaires collectées sans base légale : risque de sanction CNIL.",
    action: "Conditionner les balises publicitaires au consentement (CMP et gestionnaire de balises).",
  },
  crm_no_consent: {
    label: "Outils CRM / identification actifs sans consentement",
    axis: "consent", media: false, proof: "observe",
    mail: "des outils d'identification et de CRM{d} sont actifs avant le choix du visiteur",
    impact: "Visiteurs identifiés sans base légale : risque de sanction CNIL.",
    action: "Bloquer ces outils jusqu'au choix du visiteur.",
  },
  other_no_consent: {
    label: "Autres traceurs actifs sans consentement (CRO, vidéo…)",
    axis: "consent", media: false, proof: "observe",
    mail: "des outils d'analyse comportementale{d} déposent des traceurs avant le choix du visiteur",
    impact: "Traceurs déposés sans consentement : risque de sanction CNIL.",
    action: "Rattacher ces outils à une catégorie de la CMP et les bloquer jusqu'au choix.",
  },
  analytics_exemption: {
    label: "Mesure d'audience sans consentement : exemption à justifier",
    axis: "consent", media: false, proof: "observe",
    mail: "la mesure d'audience{d} fonctionne sans consentement, ce qui suppose une exemption documentée",
    impact: "Conforme seulement si l'outil est configuré en mode exempté (finalité statistique stricte, données non croisées) et que c'est documenté.",
    action: "Vérifier et documenter la configuration exemptée, ou conditionner l'outil au consentement.",
  },
  youtube_cookies: {
    label: "Vidéos intégrées qui déposent des traceurs sans consentement",
    axis: "consent", media: false, proof: "observe",
    mail: "des vidéos intégrées déposent des traceurs avant le choix du visiteur",
    impact: "Les vidéos déposent des traceurs Google avant tout choix.",
    action: "Utiliser le mode sans cookie de YouTube (youtube-nocookie.com) ou charger la vidéo après consentement.",
  },
  ga4_no_consent: {
    label: "Google Analytics actif sans consentement (pas d'exemption possible)",
    axis: "consent", media: false, proof: "observe",
    mail: "Google Analytics{d} envoie des données avant le choix du visiteur, alors qu'il ne peut pas bénéficier de l'exemption de consentement",
    impact: "Google Analytics ne peut pas être exempté : collecte sans base légale.",
    action: "Conditionner Google Analytics au consentement (déclencheur de la CMP ou Consent Mode).",
  },

  // ---------- Consent Mode ----------
  consent_mode_absent: {
    label: "Consent Mode absent ou non appliqué",
    axis: "cm", media: true, proof: "observe",
    mail: "le Consent Mode de Google n'est pas appliqué{d}",
    impact: "Les balises Google ignorent le choix du visiteur : conformité fragile, et Google Ads perd audiences et conversions en Europe.",
    action: "Déclarer l'état de consentement par défaut puis sa mise à jour, depuis la CMP.",
  },
  consent_mode_partial: {
    label: "Consent Mode non appliqué à certaines balises Google",
    axis: "cm", media: true, proof: "observe",
    mail: "certaines balises Google partent sans tenir compte du choix du visiteur{d}",
    impact: "Ces balises partent sans tenir compte du choix du visiteur.",
    action: "Appliquer le Consent Mode à toutes les balises Google.",
  },
  consent_signals_missing: {
    label: "Signaux publicitaires du Consent Mode non déclarés",
    axis: "cm", media: true, proof: "observe",
    mail: "deux signaux du Consent Mode attendus par Google Ads ne sont pas déclarés{d} : audiences et mesure des conversions sont limitées en Europe",
    impact: "Sans ad_user_data et ad_personalization, Google Ads limite le remarketing et la mesure des conversions en Europe.",
    action: "Déclarer les quatre signaux du Consent Mode v2 depuis la CMP.",
  },
  consent_default_missing: {
    label: "État de consentement par défaut incomplet",
    axis: "cm", media: true, proof: "observe",
    mail: "l'état de consentement par défaut n'est pas déclaré sur toutes les pages",
    impact: "Sur certaines pages, les balises partent avant de connaître le choix du visiteur.",
    action: "Déclarer l'état par défaut sur toutes les pages, avant toute balise.",
  },
  consent_tags_unset: {
    label: "Balises Google sans état de consentement après acceptation",
    axis: "cm", media: true, proof: "observe",
    mail: "après acceptation, des balises Google{d} partent sans état de consentement : Google ne peut pas utiliser pleinement ces conversions et audiences en Europe",
    impact: "Google ne peut pas exploiter pleinement ces conversions et audiences.",
    action: "Transmettre l'état de consentement à ces balises (paramétrage de la CMP ou du conteneur).",
  },
  consent_update_incoherent: {
    label: "Mise à jour du consentement non appliquée à toutes les balises",
    axis: "cm", media: true, proof: "observe",
    mail: "une partie des balises Google repart sans le consentement donné par le visiteur",
    impact: "Une partie des balises repart sans le consentement donné : conversions et audiences perdues.",
    action: "Envoyer la mise à jour du consentement avant toutes les balises Google.",
  },
  advanced_to_validate: {
    label: "Consent Mode Advanced à faire valider par le DPO",
    axis: "cm", media: false, proof: "observe",
    mail: "des signaux sont envoyés à Google avant consentement (mode Advanced), un choix à documenter avec le DPO",
    impact: "Des signaux sans cookie partent vers Google avant le choix du visiteur : c'est un choix à documenter.",
    action: "Faire valider ce mode par le DPO, ou passer en mode Basic.",
  },

  // ---------- Collecte ----------
  no_first_party: {
    label: "Pas de collecte first-party (envois directs aux éditeurs)",
    axis: "collect", media: true, proof: "observe",
    mail: "les données partent directement chez les éditeurs, sans relais sur votre domaine : elles sont plus exposées aux bloqueurs et aux limites des navigateurs",
    impact: "Envois plus exposés aux bloqueurs et aux limites des navigateurs : visites et conversions sous-comptées.",
    action: "Mettre en place une collecte first-party : relais server-side sur un sous-domaine du site, ou Google Tag Gateway.",
  },
  safari_id: {
    label: "Identifiant visiteur limité à 7 jours sur Safari",
    axis: "collect", media: true, proof: "observe",
    mail: "l'identifiant visiteur est limité à 7 jours sur Safari{d}",
    impact: "Sur Safari, un visiteur qui revient après 7 jours compte comme nouveau : nouveaux visiteurs surestimés, attribution raccourcie.",
    action: "Poser le cookie visiteur depuis un relais server-side servi par l'infrastructure du site.",
  },
  collect_errors: {
    label: "Envois de mesure rejetés par le serveur de collecte",
    axis: "collect", media: true, proof: "observe",
    mail: "une partie des envois de mesure est rejetée par le serveur de collecte{d}",
    impact: "Une partie des données n'arrive pas dans l'outil.",
    action: "Corriger les envois rejetés par le serveur de collecte.",
  },
  tms_third_party: {
    label: "Gestionnaire de balises chargé depuis un domaine tiers",
    axis: "collect", media: true, proof: "observe",
    mail: "le gestionnaire de balises est chargé depuis un domaine tiers{d} : quand un bloqueur l'empêche de se charger, plus aucune balise ne part",
    impact: "Quand un bloqueur empêche le gestionnaire de se charger, plus aucune balise ne part.",
    action: "Servir le gestionnaire de balises depuis le domaine du site (Google Tag Gateway ou relais first-party).",
  },
  sgtm_other_ip: {
    label: "Relais server-side servi depuis une autre infrastructure que le site",
    axis: "collect", media: true, proof: "observe",
    mail: "votre relais de collecte server-side{d} est servi depuis une autre infrastructure que le site : sur Safari, les cookies qu'il pose ne durent que 7 jours au lieu de 13 mois",
    impact: "Le relais existe, mais Safari limite ses cookies à 7 jours car il n'est pas servi par l'infrastructure du site.",
    action: "Servir le relais existant depuis l'infrastructure du site (reverse proxy sur le domaine principal).",
  },
  utm_lost: {
    label: "Paramètres de campagne perdus à l'arrivée sur le site",
    axis: "collect", media: true, proof: "observe",
    mail: "les paramètres de campagne sont perdus à l'arrivée sur le site : une partie des visites payantes n'est plus rattachée à sa source",
    impact: "Une partie des visites payantes arrive sans sa source : campagnes sous-évaluées.",
    action: "Conserver les paramètres de campagne lors des redirections.",
  },
  landing_unmeasured: {
    label: "Page d'arrivée non mesurée après acceptation",
    axis: "collect", media: true, proof: "observe",
    mail: "après l'acceptation des cookies, la page d'arrivée n'est pas mesurée : un visiteur qui repart sans changer de page n'est pas compté",
    impact: "Un visiteur qui accepte puis repart sans changer de page n'est pas compté, et sa source peut être perdue.",
    action: "Déclencher la mesure de la page dès l'acceptation, sans attendre la page suivante.",
  },

  // ---------- Signaux publicitaires et conversion ----------
  conv_not_sent: {
    label: "Étapes du tunnel préparées mais jamais envoyées",
    axis: "ads", media: true, proof: "observe",
    mail: "dans le parcours de conversion, des étapes{d} sont préparées par le site mais envoyées à aucun outil de mesure ni de publicité",
    impact: "Ces étapes n'alimentent ni la mesure ni l'optimisation des campagnes.",
    action: "Envoyer ces événements aux outils de mesure et de publicité concernés.",
  },
  conv_absent: {
    label: 'Étape de conversion non mesurée', axis: 'ads', media: true, proof: 'a_confirmer', mail: null,
    impact: 'Sans cet envoi, ni la mesure ni les campagnes ne savent que l\'action a eu lieu.',
    action: 'Confirmer avec l\'équipe technique, puis envoyer cette étape à la mesure d\'audience et aux plateformes publicitaires.',
  },
  conv_dup: {
    label: "Étapes du tunnel envoyées en double",
    axis: "ads", media: true, proof: "observe",
    mail: "des étapes du parcours de conversion{d} sont envoyées deux fois : les conversions sont comptées en double",
    impact: "Conversions comptées deux fois : performance des campagnes surévaluée.",
    action: "Supprimer le double déclenchement.",
  },
  conv_no_value: {
    label: "Étapes du tunnel sans valeur, devise ou produits",
    axis: "ads", media: true, proof: "observe",
    mail: "des étapes du parcours de conversion partent incomplètes{d} : les campagnes ne peuvent pas optimiser sur la valeur des paniers",
    impact: "Les campagnes ne peuvent ni optimiser sur la valeur ni recibler les produits vus.",
    action: "Ajouter valeur, devise et produits aux événements du tunnel.",
  },
  conv_ads_missing: {
    label: "Pixel Meta absent du tunnel de conversion",
    axis: "ads", media: true, proof: "observe",
    mail: "le pixel Meta ne reçoit aucune étape du parcours de conversion : ses campagnes optimisent sans signal intermédiaire",
    impact: "Les campagnes Meta optimisent sans signal intermédiaire du tunnel.",
    action: "Envoyer les étapes clés du tunnel au pixel Meta et à l'API Conversions.",
  },
  meta_no_dedup: {
    label: "Meta : pas de déduplication navigateur / serveur",
    axis: "ads", media: true, proof: "observe",
    mail: "les conversions Meta partent à la fois du navigateur et d'une passerelle serveur, sans identifiant commun : elles peuvent être comptées en double",
    impact: "Deux envois sans identifiant commun : Meta peut compter deux fois la même conversion.",
    action: "Ajouter un identifiant d'événement commun au pixel et à l'API Conversions.",
  },
  meta_capi_unverified: {
    label: "Meta : API Conversions à confirmer",
    axis: "ads", media: true, proof: "a_confirmer",
    mail: null,
    impact: "Sans envoi serveur, Meta perd une partie des conversions (bloqueurs, navigateurs).",
    action: "Confirmer la mise en place de l'API Conversions.",
  },
  ec_unverified: {
    label: "Google Ads : conversions améliorées à vérifier",
    axis: "ads", media: true, proof: "a_confirmer",
    mail: null,
    impact: "Sans conversions améliorées, Google Ads rapproche moins de conversions.",
    action: "Vérifier dans Google Ads que les conversions améliorées sont actives et reçues.",
  },
  ads_partners_many: {
    label: "Nombre élevé de partenaires publicitaires",
    axis: "ads", media: true, proof: "observe",
    mail: "de nombreux partenaires publicitaires sont actifs{d}",
    impact: "Plus de partenaires, c'est plus de données partagées et une page plus lourde.",
    action: "Faire l'inventaire des partenaires utiles et retirer les autres.",
  },

  no_conversion_seen: {
    label: "Aucun événement de conversion observé sur les pages visitées",
    axis: "ads", media: true, proof: "a_confirmer",
    mail: null,
    impact: "La mesure des conversions ne peut pas être vérifiée sur les pages visitées.",
    action: "Enregistrer un parcours de conversion (formulaire ou panier) pour la vérifier.",
  },
  invalid_events: {
    label: "Événements de mesure au nom invalide",
    axis: "ads", media: false, proof: "observe",
    mail: "certains événements de mesure ont un nom invalide",
    impact: "Ces événements sont inexploitables dans les rapports.",
    action: "Corriger les noms d'événements (snake_case, jamais vide ni « undefined »).",
  },
  legacy_ua: {
    label: "Balise Universal Analytics résiduelle",
    axis: "collect", media: false, proof: "observe",
    mail: "une ancienne balise Universal Analytics{d} est toujours appelée",
    impact: "Balise obsolète : requêtes inutiles, aucune donnée exploitable.",
    action: "Retirer la balise Universal Analytics.",
  },
  many_containers: {
    label: "Conteneurs de balises multiples",
    axis: "collect", media: false, proof: "observe",
    mail: "la gestion des balises est répartie sur plusieurs conteneurs{d}",
    impact: "Gouvernance éclatée : doublons et oublis de consentement plus probables.",
    action: "Regrouper les balises dans un conteneur principal.",
  },

  // ---------- Performances et capacité à tester ----------
  perf_cwv_poor: {
    label: "Core Web Vitals mobiles au-dessus des seuils de Google",
    axis: "perf", media: true, proof: "observe",
    mail: null,
    impact: "Pages lentes : taux de conversion et coût des campagnes pénalisés.",
    action: "Différer les balises non essentielles, puis optimiser les pages les plus lentes.",
  },
  perf_heavy_third_party: {
    label: "Balises marketing chargées avant l'affichage de la page",
    axis: "perf", media: false, proof: "observe",
    mail: null,
    impact: "Les balises marketing retardent l'affichage de la page.",
    action: "Charger les balises marketing après l'affichage de la page.",
  },
  tests_without_consent: {
    label: "Outil de test actif sans choix du visiteur",
    axis: "perf", media: false, proof: "observe",
    mail: null,
    impact: "Outil de test qui collecte sans consentement : risque de sanction CNIL.",
    action: "Conditionner l'outil de test au consentement, ou utiliser son mode sans cookie.",
  },
  tests_consent_only: {
    label: "Tests limités aux visiteurs qui acceptent les cookies",
    axis: "perf", media: false, proof: "observe",
    mail: null,
    impact: "Les tests ne portent que sur les visiteurs qui acceptent : résultats biaisés.",
    action: "Étudier une affectation sans cookie pour les visiteurs qui refusent.",
  },
  test_safari_reassign: {
    label: "Affectation des tests limitée à 7 jours sur Safari",
    axis: "perf", media: false, proof: "observe",
    mail: null,
    impact: "Sur Safari, un visiteur peut changer de variante après 7 jours : résultats bruités.",
    action: "Poser l'identifiant de test depuis le serveur.",
  },
  test_flicker_risk: {
    label: "Outil de test chargé par le gestionnaire de balises (clignotement possible)",
    axis: "perf", media: false, proof: "a_confirmer",
    mail: null,
    impact: "La page peut s'afficher avant la variante (clignotement), ce qui fausse les tests.",
    action: "Charger l'outil de test directement dans la page, avant le gestionnaire de balises.",
  },
  replay_sample_partial: {
    label: "Cartes de chaleur limitées aux visiteurs qui acceptent",
    axis: "perf", media: false, proof: "observe",
    mail: null,
    impact: "Les cartes de chaleur ne portent que sur les visiteurs qui acceptent.",
    action: "Tenir compte de ce biais dans l'analyse.",
  },
  no_test_tool: {
    label: "Aucun outil de test observé",
    axis: "perf", media: false, proof: "a_confirmer",
    mail: null,
    impact: "Aucun test en cours sur les pages visitées.",
    action: "Rien à corriger.",
  },
};

const WEIGHT = { 'Élevé': 3, Moyen: 2, Faible: 1 };

// Vue historique { id: { label, axis, media } } : profil, offres, interface
const FINDINGS = Object.fromEntries(Object.entries(REGISTRY).map(([id, f]) => [id, { label: f.label, axis: f.axis, media: f.media }]));
// Phrases du mail par id (constats qui peuvent sortir dans le mail)
const EMAIL_TXT = Object.fromEntries(Object.entries(REGISTRY).filter(([, f]) => f.mail).map(([id, f]) => [id, f.mail]));

// Un constat peut-il sortir dans le mail ? Seulement s'il est observé (jamais une déduction)
const mailable = (f) => !!f && (!REGISTRY[f.id] || REGISTRY[f.id].proof === 'observe');

// Constats du mail (3 au plus) : niveau d'abord (un élevé passe toujours avant un moyen), angle média en départage ;
// aucun constat faible tant qu'il reste des élevés ou des moyens ; Safari non répété quand le relais server-side est déjà cité ;
// jamais un constat à confirmer.
function topFindings(r, n = 3) {
  const media = r.angle === 'media';
  const found = (r.findings || []).filter(mailable);
  const all = found.filter((f) => f.id !== 'advanced_to_validate' || found.length < 3);
  const strong = all.filter((f) => f.level !== 'Faible');
  const pool = (strong.length ? strong : all).filter((f) => !(f.id === 'safari_id' && all.some((x) => x.id === 'sgtm_other_ip')));
  return [...pool].sort((a, b) => (WEIGHT[b.level] - WEIGHT[a.level]) || (media ? ((b.media ? 1 : 0) - (a.media ? 1 : 0)) : 0)).slice(0, n);
}

module.exports = { REGISTRY, FINDINGS, EMAIL_TXT, WEIGHT, mailable, topFindings };
