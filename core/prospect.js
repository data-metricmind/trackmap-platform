// prospect.js — Prospection : score d'opportunité expliqué, ligne de classement et mail d'approche
// Tout part des constats normalisés du rapport (buildReport → findings) : aucun chiffre ni constat ajouté ici.
const { buildReport } = require('./report');
const { load } = require('./profile');

const WEIGHT = { 'Élevé': 3, Moyen: 2, Faible: 1 };

// Phrases du mail (factuelles, sans verdict juridique) ; {d} = détail du constat si disponible
const EMAIL_TXT = {
  ads_no_consent: 'des balises publicitaires{d} sont actives ou déposent des cookies avant le choix du visiteur',
  crm_no_consent: 'des outils d\'identification et de CRM{d} sont actifs avant le choix du visiteur',
  other_no_consent: 'des outils d\'analyse comportementale{d} déposent des traceurs avant le choix du visiteur',
  analytics_exemption: 'la mesure d\'audience{d} fonctionne sans consentement, ce qui suppose une exemption documentée',
  consent_mode_absent: 'le Consent Mode de Google n\'est pas appliqué{d}',
  consent_mode_partial: 'certaines balises Google partent sans tenir compte du choix du visiteur{d}',
  consent_signals_missing: 'deux signaux du Consent Mode attendus par Google Ads ne sont pas déclarés{d} : audiences et mesure des conversions sont limitées en Europe',
  consent_default_missing: 'l\'état de consentement par défaut n\'est pas déclaré sur toutes les pages',
  consent_tags_unset: 'après acceptation, des balises Google{d} partent sans état de consentement : Google ne peut pas utiliser pleinement ces conversions et audiences en Europe',
  conv_not_sent: 'dans le parcours de conversion, des étapes{d} sont préparées par le site mais envoyées à aucun outil de mesure ni de publicité',
  conv_dup: 'des étapes du parcours de conversion{d} sont envoyées deux fois : les conversions sont comptées en double',
  conv_no_value: 'des étapes du parcours de conversion partent incomplètes{d} : les campagnes ne peuvent pas optimiser sur la valeur des paniers',
  conv_ads_missing: 'le pixel Meta ne reçoit aucune étape du parcours de conversion : ses campagnes optimisent sans signal intermédiaire',
  consent_update_incoherent: 'une partie des balises Google repart sans le consentement donné par le visiteur',
  advanced_to_validate: 'des signaux sont envoyés à Google avant consentement (mode Advanced), un choix à documenter avec le DPO',
  no_first_party: 'les données partent directement chez les éditeurs, sans relais sur votre domaine : elles sont plus exposées aux bloqueurs et aux limites des navigateurs',
  safari_id: 'l\'identifiant visiteur est limité à 7 jours sur Safari{d}',
  collect_errors: 'une partie des envois de mesure est rejetée par le serveur de collecte{d}',
  meta_no_dedup: 'le pixel Meta n\'envoie pas d\'identifiant d\'événement : un envoi serveur ne peut pas être dédupliqué',
  meta_capi_unverified: 'l\'envoi des conversions Meta côté serveur reste à confirmer',
  ec_unverified: 'les conversions améliorées Google Ads restent à vérifier',
  ads_partners_many: 'de nombreux partenaires publicitaires sont actifs{d}',
  no_conversion_seen: 'aucun événement de conversion n\'est visible sur les pages consultées',
  invalid_events: 'certains événements de mesure ont un nom invalide',
  legacy_ua: 'une ancienne balise Universal Analytics{d} est toujours appelée',
  many_containers: 'la gestion des balises est répartie sur plusieurs conteneurs{d}',
  youtube_cookies: 'des vidéos intégrées déposent des traceurs avant le choix du visiteur',
  ga4_no_consent: 'Google Analytics{d} envoie des données avant le choix du visiteur, alors qu\'il ne peut pas bénéficier de l\'exemption de consentement',
  tms_third_party: 'le gestionnaire de balises est chargé depuis un domaine tiers{d} : quand un bloqueur l\'empêche de se charger, plus aucune balise ne part',  sgtm_other_ip: 'votre relais de collecte server-side{d} est servi depuis une autre infrastructure que le site : sur Safari, les cookies qu\'il pose ne durent que 7 jours au lieu de 13 mois',
  utm_lost: 'les paramètres de campagne sont perdus à l\'arrivée sur le site : une partie des visites payantes n\'est plus rattachée à sa source',
  landing_unmeasured: 'après l\'acceptation des cookies, la page d\'arrivée n\'est pas mesurée : un visiteur qui repart sans changer de page n\'est pas compté',
};

function score(findings) {
  const pts = (findings || []).reduce((s, f) => s + (WEIGHT[f.level] || 1), 0);
  return { points: pts, level: pts >= 12 ? 'Fort' : pts >= 6 ? 'Moyen' : 'Faible', rule: 'Somme des constats : élevé = 3, moyen = 2, faible = 1. Fort à partir de 12, moyen à partir de 6.' };
}

// Trois constats les plus vendeurs : angle média → constats qui touchent les campagnes d'abord
function topFindings(r, n = 3) {
  const media = r.angle === 'media';
  const all = (r.findings || []).filter((f) => f.id !== 'advanced_to_validate' || (r.findings || []).length < 3);
  // v0.37.14 : niveau d'abord (un constat élevé passe toujours avant un moyen), angle média en départage ;
  // aucun constat faible tant qu'il reste des constats élevés ou moyens ; Safari non répété quand le relais server-side est déjà cité
  const strong = all.filter((f) => f.level !== 'Faible');
  const pool = (strong.length ? strong : all).filter((f) => !(f.id === 'safari_id' && all.some((x) => x.id === 'sgtm_other_ip')));
  return [...pool].sort((a, b) => (WEIGHT[b.level] - WEIGHT[a.level]) || (media ? ((b.media ? 1 : 0) - (a.media ? 1 : 0)) : 0)).slice(0, n);
}

function emailFor(r, profile) {
  const P = profile || load();
  const top = topFindings(r);
  const media = r.angle === 'media';
  const line = (f) => {
    const t = EMAIL_TXT[f.id] || f.label.toLowerCase();
    return `- ${t.replace('{d}', f.detail ? ` (${f.detail})` : '').replace(/^./, (c) => c.toUpperCase())}.`;
  };
  // Offre qui couvre le plus de constats cités (à égalité : ordre du profil, déjà trié par poids)
  const cover = (o) => o.because.filter((f) => top.some((t) => t.id === f.id)).length;
  const offer = [...(r.offers || [])].filter((o) => o.because.length).sort((a, b) => cover(b) - cover(a))[0] || null;
  const intro = String((P.email || {}).intro || '').trim() || `En regardant le site ${r.domain}, nous avons relevé ${top.length > 1 ? 'quelques points' : 'un point'} qui ${media ? 'pèse' + (top.length > 1 ? 'nt' : '') + ' sur la mesure et la performance de vos campagnes' : 'concerne' + (top.length > 1 ? 'nt' : '') + ' le consentement et la fiabilité de votre mesure'} :`;
  const closing = String((P.email || {}).closing || '').trim() || 'Nous avons formalisé ces constats dans un court diagnostic, réalisé de l\'extérieur et sans accès à vos outils. Auriez-vous 20 minutes dans les prochains jours pour que nous vous le présentions ?';
  const subject = media ? `${r.domain} : ${top.length} point${top.length > 1 ? 's' : ''} qui pèse${top.length > 1 ? 'nt' : ''} sur la mesure de vos campagnes` : `${r.domain} : consentement et mesure, ${top.length} point${top.length > 1 ? 's' : ''} relevé${top.length > 1 ? 's' : ''}`;
  const body = [
    'Bonjour,',
    '',
    intro,
    '',
    ...top.map(line),
    '',
    offer ? `C'est un sujet que nous traitons avec notre accompagnement « ${offer.title} »${offer.promise ? ` : ${offer.promise.charAt(0).toLowerCase()}${offer.promise.slice(1)}` : ''}.` : null,
    offer ? '' : null,
    closing,
    '',
    P.signature,
  ].filter((x) => x !== null).join('\n');
  return { subject, body, findings: top.map((f) => f.id), offer: offer ? offer.id : null };
}

// Ligne de classement pour un audit (lot ou unitaire)
function prospectOf(summary, profile, review) {
  const P = profile || load();
  // v0.37.21 : relecture avant envoi appliquée (constats écartés) quand elle existe
  const r = review ? require('./report').applyReview(buildReport(summary, P), review, P) : buildReport(summary, P);
  const sc = score(r.findings);
  return {
    domain: r.domain,
    cmp: r.cmp,
    valid: summary.valid !== false,
    score: sc.points, potential: sc.level, scoreRule: sc.rule,
    adsTools: r.adsTools,
    findings: r.findings.map((f) => ({ id: f.id, label: f.label, level: f.level, media: f.media, detail: f.detail })),
    top: topFindings(r).map((f) => f.label),
    offers: r.offers.filter((o) => o.because.length).map((o) => o.title),
    email: emailFor(r, P),
  };
}

module.exports = { score, emailFor, prospectOf, topFindings, EMAIL_TXT };
