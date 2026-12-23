// profile.js — Profil agence (marque blanche) : nom, signature, angle du rapport, catalogue d'offres
// Le profil de l'utilisateur vit dans config/profile.json (créé par l'interface, jamais écrasé par une mise à jour) ;
// à défaut, config/profile.default.json. Chaque offre se déclenche sur des constats du rapport (registre : core/findings.js).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const USER = path.join(ROOT, 'config', 'profile.json');
const DEFAULT = path.join(ROOT, 'config', 'profile.default.json');

// Constats possibles : registre unique dans core/findings.js (libellé, axe, media, preuve, phrase du mail)
const { FINDINGS, WEIGHT } = require('./findings');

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
function matchOffers(findings, profile) {
  const byId = Object.fromEntries((findings || []).map((f) => [f.id, f]));
  return (profile.offers || []).map((o) => {
    const because = (o.triggers || []).filter((t) => byId[t]).map((t) => byId[t]);
    const always = (o.triggers || []).includes('*');
    return { ...o, because, always, weight: because.reduce((s, f) => s + (WEIGHT[f.level] || 1), 0) };
  }).filter((o) => o.because.length || o.always)
    .sort((a, b) => (a.because.length ? 0 : 1) - (b.because.length ? 0 : 1) || b.weight - a.weight);
}

// v0.37.43 : offres montrées, même règle partout (page d'audit, rapport, suivi, mail) : 2 au plus, portées par un constat élevé ou moyen
const MAX_OFFERS = 2;
const shownOffers = (offers) => (offers || []).filter((o) => (o.because || []).some((f) => f.level !== 'Faible')).slice(0, MAX_OFFERS);

module.exports = { FINDINGS, shownOffers, load, save, reset, validate, matchOffers, USER, DEFAULT };
