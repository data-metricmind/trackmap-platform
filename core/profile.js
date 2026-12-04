// profile.js — Profil agence (marque blanche) : nom, signature, angle du rapport, catalogue d'offres
// Le profil de l'utilisateur vit dans config/profile.json (créé par l'interface, jamais écrasé par une mise à jour) ;
// à défaut, config/profile.default.json. Chaque offre se déclenche sur des constats (FINDINGS) du rapport.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const USER = path.join(ROOT, 'config', 'profile.json');
const DEFAULT = path.join(ROOT, 'config', 'profile.default.json');

// Constats possibles, en langage client. media = pèse sur la performance des campagnes.
// Ordre = ordre d'affichage dans l'écran de paramétrage des offres.
const FINDINGS = {
  ads_no_consent: { label: 'Balises publicitaires actives sans consentement', axis: 'consent', media: true },
  crm_no_consent: { label: 'Outils CRM / identification actifs sans consentement', axis: 'consent', media: false },
  other_no_consent: { label: 'Autres traceurs actifs sans consentement (CRO, vidéo…)', axis: 'consent', media: false },
  analytics_exemption: { label: 'Mesure d\'audience sans consentement : exemption à justifier', axis: 'consent', media: false },
  consent_mode_absent: { label: 'Consent Mode absent ou non appliqué', axis: 'cm', media: true },
  consent_mode_partial: { label: 'Consent Mode non appliqué à certaines balises Google', axis: 'cm', media: true },
  consent_signals_missing: { label: 'Signaux publicitaires du Consent Mode non déclarés', axis: 'cm', media: true },
  consent_default_missing: { label: 'État de consentement par défaut incomplet', axis: 'cm', media: true },
  consent_tags_unset: { label: 'Balises Google sans état de consentement après acceptation', axis: 'cm', media: true }, // v0.37.17
  // v0.37.23 : parcours de conversion
  conv_not_sent: { label: 'Étapes du tunnel préparées mais jamais envoyées', axis: 'ads', media: true },
  conv_dup: { label: 'Étapes du tunnel envoyées en double', axis: 'ads', media: true },
  conv_no_value: { label: 'Étapes du tunnel sans valeur, devise ou produits', axis: 'ads', media: true },
  conv_ads_missing: { label: 'Pixel Meta absent du tunnel de conversion', axis: 'ads', media: true },
  consent_update_incoherent: { label: 'Mise à jour du consentement non appliquée à toutes les balises', axis: 'cm', media: true },
  advanced_to_validate: { label: 'Consent Mode Advanced à faire valider par le DPO', axis: 'cm', media: false },
  no_first_party: { label: 'Pas de collecte first-party (envois directs aux éditeurs)', axis: 'collect', media: true },
  safari_id: { label: 'Identifiant visiteur limité à 7 jours sur Safari', axis: 'collect', media: true },
  collect_errors: { label: 'Envois de mesure rejetés par le serveur de collecte', axis: 'collect', media: true },
  meta_no_dedup: { label: 'Meta : pas de déduplication navigateur / serveur', axis: 'ads', media: true },
  meta_capi_unverified: { label: 'Meta : API Conversions à confirmer', axis: 'ads', media: true },
  ec_unverified: { label: 'Google Ads : conversions améliorées à vérifier', axis: 'ads', media: true },
  ads_partners_many: { label: 'Nombre élevé de partenaires publicitaires', axis: 'ads', media: true },
  no_conversion_seen: { label: 'Aucun événement de conversion observé sur les pages visitées', axis: 'other', media: true },
  invalid_events: { label: 'Événements de mesure au nom invalide', axis: 'other', media: false },
  legacy_ua: { label: 'Balise Universal Analytics résiduelle', axis: 'other', media: false },
  many_containers: { label: 'Conteneurs de balises multiples', axis: 'other', media: false },
  youtube_cookies: { label: 'Vidéos intégrées qui déposent des traceurs sans consentement', axis: 'consent', media: false },
  ga4_no_consent: { label: 'Google Analytics actif sans consentement (pas d\'exemption possible)', axis: 'consent', media: false },
  tms_third_party: { label: 'Gestionnaire de balises chargé depuis un domaine tiers', axis: 'collect', media: true },
  // v0.37.14
  sgtm_other_ip: { label: 'Relais server-side servi depuis une autre infrastructure que le site', axis: 'collect', media: true },
  utm_lost: { label: 'Paramètres de campagne perdus à l\'arrivée sur le site', axis: 'collect', media: true },
  landing_unmeasured: { label: 'Page d\'arrivée non mesurée après acceptation', axis: 'collect', media: true },
};
// Constats de l'axe Performances et capacité à tester (v0.37)
Object.assign(FINDINGS, require('./findings-perf'));

function load() {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const p = read(USER) || read(DEFAULT) || {};
  return { name: p.name || 'Metricmind', signature: p.signature || p.name || 'Metricmind', angle: p.angle === 'conformite' ? 'conformite' : 'media', email: p.email || {}, offers: Array.isArray(p.offers) ? p.offers : [], custom: !!read(USER) };
}

function validate(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['Profil invalide'];
  if (!String(p.name || '').trim()) errs.push('Nom de l\'agence obligatoire');
  if (!Array.isArray(p.offers)) errs.push('Liste d\'offres attendue');
  (p.offers || []).forEach((o, i) => {
    if (!String(o.title || '').trim()) errs.push(`Offre ${i + 1} : titre obligatoire`);
    const bad = (o.triggers || []).filter((t) => t !== '*' && !FINDINGS[t]);
    if (bad.length) errs.push(`Offre ${i + 1} : constats inconnus (${bad.join(', ')})`);
  });
  return errs;
}

function save(p) {
  const clean = {
    name: String(p.name).trim().slice(0, 80),
    signature: String(p.signature || p.name).trim().slice(0, 200),
    angle: p.angle === 'conformite' ? 'conformite' : 'media',
    email: { intro: String((p.email || {}).intro || '').slice(0, 600), closing: String((p.email || {}).closing || '').slice(0, 600) },
    offers: (p.offers || []).map((o, i) => ({
      id: String(o.id || `offre_${i + 1}`).replace(/[^\w-]/g, '_').slice(0, 40),
      title: String(o.title).trim().slice(0, 120),
      promise: String(o.promise || '').trim().slice(0, 300),
      deliverables: (Array.isArray(o.deliverables) ? o.deliverables : String(o.deliverables || '').split('\n')).map((x) => String(x).trim()).filter(Boolean).slice(0, 10),
      price: o.price ? String(o.price).trim().slice(0, 80) : null,
      triggers: (o.triggers || []).filter((t) => t === '*' || FINDINGS[t]),
    })),
  };
  fs.writeFileSync(USER, JSON.stringify(clean, null, 2));
  return load();
}

function reset() { if (fs.existsSync(USER)) fs.unlinkSync(USER); return load(); }

// Offres déclenchées par les constats, triées par poids des constats qui les déclenchent ; « * » = toujours, en dernier
const WEIGHT = { 'Élevé': 3, Moyen: 2, Faible: 1 };
function matchOffers(findings, profile) {
  const byId = Object.fromEntries((findings || []).map((f) => [f.id, f]));
  return (profile.offers || []).map((o) => {
    const because = (o.triggers || []).filter((t) => byId[t]).map((t) => byId[t]);
    const always = (o.triggers || []).includes('*');
    return { ...o, because, always, weight: because.reduce((s, f) => s + (WEIGHT[f.level] || 1), 0) };
  }).filter((o) => o.because.length || o.always)
    .sort((a, b) => (a.because.length ? 0 : 1) - (b.because.length ? 0 : 1) || b.weight - a.weight);
}

module.exports = { FINDINGS, load, save, reset, validate, matchOffers, USER, DEFAULT };
