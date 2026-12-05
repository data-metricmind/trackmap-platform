// findings.js — Registre unique des constats (v0.37.26).
// Un constat = un id stable, défini ICI une seule fois : libellé client, axe, poids sur les campagnes (media),
// niveau de preuve, et phrase du mail d'approche. Le calcul du constat (quand il est relevé, avec quel détail et quel niveau)
// reste dans core/report.js et ses modules ; tout le reste se lit ici (profil et offres, mail, écran de validation).
//
// Champs :
//   label  libellé en langage client (rapport, validation, paramétrage des offres)
//   axis   consent | cm | collect | ads | other | perf (axes du rapport et des déclencheurs d'offres)
//   media  pèse sur la performance des campagnes (départage le choix des constats du mail en angle média)
//   proof  'observe' : établi par une requête, un cookie ou un paramètre relevé pendant le scan
//          'a_confirmer' : déduit ou non visible depuis le navigateur ; reste dans le rapport, n'entre JAMAIS dans le mail
//   mail   phrase du mail d'approche ({d} = détail du constat) ; null si le constat ne sort pas dans le mail
//          (toujours null pour un constat à confirmer)
//
// Ajouter un constat : une entrée ici, son calcul dans le rapport, un scan de test (voir docs/ARCHITECTURE.md §4).
// L'ordre des entrées est l'ordre d'affichage dans l'écran de paramétrage des offres.

const REGISTRY = {

  // ---------- Consentement ----------
  ads_no_consent: {
    label: "Balises publicitaires actives sans consentement",
    axis: "consent", media: true, proof: "observe",
    mail: "des balises publicitaires{d} sont actives ou déposent des cookies avant le choix du visiteur",
  },
  crm_no_consent: {
    label: "Outils CRM / identification actifs sans consentement",
    axis: "consent", media: false, proof: "observe",
    mail: "des outils d'identification et de CRM{d} sont actifs avant le choix du visiteur",
  },
  other_no_consent: {
    label: "Autres traceurs actifs sans consentement (CRO, vidéo…)",
    axis: "consent", media: false, proof: "observe",
    mail: "des outils d'analyse comportementale{d} déposent des traceurs avant le choix du visiteur",
  },
  analytics_exemption: {
    label: "Mesure d'audience sans consentement : exemption à justifier",
    axis: "consent", media: false, proof: "observe",
    mail: "la mesure d'audience{d} fonctionne sans consentement, ce qui suppose une exemption documentée",
  },
  youtube_cookies: {
    label: "Vidéos intégrées qui déposent des traceurs sans consentement",
    axis: "consent", media: false, proof: "observe",
    mail: "des vidéos intégrées déposent des traceurs avant le choix du visiteur",
  },
  ga4_no_consent: {
    label: "Google Analytics actif sans consentement (pas d'exemption possible)",
    axis: "consent", media: false, proof: "observe",
    mail: "Google Analytics{d} envoie des données avant le choix du visiteur, alors qu'il ne peut pas bénéficier de l'exemption de consentement",
  },

  // ---------- Consent Mode ----------
  consent_mode_absent: {
    label: "Consent Mode absent ou non appliqué",
    axis: "cm", media: true, proof: "observe",
    mail: "le Consent Mode de Google n'est pas appliqué{d}",
  },
  consent_mode_partial: {
    label: "Consent Mode non appliqué à certaines balises Google",
    axis: "cm", media: true, proof: "observe",
    mail: "certaines balises Google partent sans tenir compte du choix du visiteur{d}",
  },
  consent_signals_missing: {
    label: "Signaux publicitaires du Consent Mode non déclarés",
    axis: "cm", media: true, proof: "observe",
    mail: "deux signaux du Consent Mode attendus par Google Ads ne sont pas déclarés{d} : audiences et mesure des conversions sont limitées en Europe",
  },
  consent_default_missing: {
    label: "État de consentement par défaut incomplet",
    axis: "cm", media: true, proof: "observe",
    mail: "l'état de consentement par défaut n'est pas déclaré sur toutes les pages",
  },
  consent_tags_unset: {
    label: "Balises Google sans état de consentement après acceptation",
    axis: "cm", media: true, proof: "observe",
    mail: "après acceptation, des balises Google{d} partent sans état de consentement : Google ne peut pas utiliser pleinement ces conversions et audiences en Europe",
  },
  consent_update_incoherent: {
    label: "Mise à jour du consentement non appliquée à toutes les balises",
    axis: "cm", media: true, proof: "observe",
    mail: "une partie des balises Google repart sans le consentement donné par le visiteur",
  },
  advanced_to_validate: {
    label: "Consent Mode Advanced à faire valider par le DPO",
    axis: "cm", media: false, proof: "observe",
    mail: "des signaux sont envoyés à Google avant consentement (mode Advanced), un choix à documenter avec le DPO",
  },

  // ---------- Collecte ----------
  no_first_party: {
    label: "Pas de collecte first-party (envois directs aux éditeurs)",
    axis: "collect", media: true, proof: "observe",
    mail: "les données partent directement chez les éditeurs, sans relais sur votre domaine : elles sont plus exposées aux bloqueurs et aux limites des navigateurs",
  },
  safari_id: {
    label: "Identifiant visiteur limité à 7 jours sur Safari",
    axis: "collect", media: true, proof: "observe",
    mail: "l'identifiant visiteur est limité à 7 jours sur Safari{d}",
  },
  collect_errors: {
    label: "Envois de mesure rejetés par le serveur de collecte",
    axis: "collect", media: true, proof: "observe",
    mail: "une partie des envois de mesure est rejetée par le serveur de collecte{d}",
  },
  tms_third_party: {
    label: "Gestionnaire de balises chargé depuis un domaine tiers",
    axis: "collect", media: true, proof: "observe",
    mail: "le gestionnaire de balises est chargé depuis un domaine tiers{d} : quand un bloqueur l'empêche de se charger, plus aucune balise ne part",
  },
  sgtm_other_ip: {
    label: "Relais server-side servi depuis une autre infrastructure que le site",
    axis: "collect", media: true, proof: "observe",
    mail: "votre relais de collecte server-side{d} est servi depuis une autre infrastructure que le site : sur Safari, les cookies qu'il pose ne durent que 7 jours au lieu de 13 mois",
  },
  utm_lost: {
    label: "Paramètres de campagne perdus à l'arrivée sur le site",
    axis: "collect", media: true, proof: "observe",
    mail: "les paramètres de campagne sont perdus à l'arrivée sur le site : une partie des visites payantes n'est plus rattachée à sa source",
  },
  landing_unmeasured: {
    label: "Page d'arrivée non mesurée après acceptation",
    axis: "collect", media: true, proof: "observe",
    mail: "après l'acceptation des cookies, la page d'arrivée n'est pas mesurée : un visiteur qui repart sans changer de page n'est pas compté",
  },

  // ---------- Signaux publicitaires et conversion ----------
  conv_not_sent: {
    label: "Étapes du tunnel préparées mais jamais envoyées",
    axis: "ads", media: true, proof: "observe",
    mail: "dans le parcours de conversion, des étapes{d} sont préparées par le site mais envoyées à aucun outil de mesure ni de publicité",
  },
  conv_dup: {
    label: "Étapes du tunnel envoyées en double",
    axis: "ads", media: true, proof: "observe",
    mail: "des étapes du parcours de conversion{d} sont envoyées deux fois : les conversions sont comptées en double",
  },
  conv_no_value: {
    label: "Étapes du tunnel sans valeur, devise ou produits",
    axis: "ads", media: true, proof: "observe",
    mail: "des étapes du parcours de conversion partent incomplètes{d} : les campagnes ne peuvent pas optimiser sur la valeur des paniers",
  },
  conv_ads_missing: {
    label: "Pixel Meta absent du tunnel de conversion",
    axis: "ads", media: true, proof: "observe",
    mail: "le pixel Meta ne reçoit aucune étape du parcours de conversion : ses campagnes optimisent sans signal intermédiaire",
  },
  meta_no_dedup: {
    label: "Meta : pas de déduplication navigateur / serveur",
    axis: "ads", media: true, proof: "observe",
    mail: "le pixel Meta n'envoie pas d'identifiant d'événement : un envoi serveur ne peut pas être dédupliqué",
  },
  meta_capi_unverified: {
    label: "Meta : API Conversions à confirmer",
    axis: "ads", media: true, proof: "a_confirmer",
    mail: null,
  },
  ec_unverified: {
    label: "Google Ads : conversions améliorées à vérifier",
    axis: "ads", media: true, proof: "a_confirmer",
    mail: null,
  },
  ads_partners_many: {
    label: "Nombre élevé de partenaires publicitaires",
    axis: "ads", media: true, proof: "observe",
    mail: "de nombreux partenaires publicitaires sont actifs{d}",
  },

  // ---------- Qualité de la mesure ----------
  no_conversion_seen: {
    label: "Aucun événement de conversion observé sur les pages visitées",
    axis: "other", media: true, proof: "a_confirmer",
    mail: null,
  },
  invalid_events: {
    label: "Événements de mesure au nom invalide",
    axis: "other", media: false, proof: "observe",
    mail: "certains événements de mesure ont un nom invalide",
  },
  legacy_ua: {
    label: "Balise Universal Analytics résiduelle",
    axis: "other", media: false, proof: "observe",
    mail: "une ancienne balise Universal Analytics{d} est toujours appelée",
  },
  many_containers: {
    label: "Conteneurs de balises multiples",
    axis: "other", media: false, proof: "observe",
    mail: "la gestion des balises est répartie sur plusieurs conteneurs{d}",
  },

  // ---------- Performances et capacité à tester ----------
  perf_cwv_poor: {
    label: "Core Web Vitals mobiles au-dessus des seuils de Google",
    axis: "perf", media: true, proof: "observe",
    mail: null,
  },
  perf_heavy_third_party: {
    label: "Balises marketing chargées avant l'affichage de la page",
    axis: "perf", media: false, proof: "observe",
    mail: null,
  },
  tests_without_consent: {
    label: "Outil de test actif sans choix du visiteur",
    axis: "perf", media: false, proof: "observe",
    mail: null,
  },
  tests_consent_only: {
    label: "Tests limités aux visiteurs qui acceptent les cookies",
    axis: "perf", media: false, proof: "observe",
    mail: null,
  },
  test_safari_reassign: {
    label: "Affectation des tests limitée à 7 jours sur Safari",
    axis: "perf", media: false, proof: "observe",
    mail: null,
  },
  test_flicker_risk: {
    label: "Outil de test chargé par le gestionnaire de balises (clignotement possible)",
    axis: "perf", media: false, proof: "a_confirmer",
    mail: null,
  },
  replay_sample_partial: {
    label: "Cartes de chaleur limitées aux visiteurs qui acceptent",
    axis: "perf", media: false, proof: "observe",
    mail: null,
  },
  no_test_tool: {
    label: "Aucun outil de test observé",
    axis: "perf", media: false, proof: "a_confirmer",
    mail: null,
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
