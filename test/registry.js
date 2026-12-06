#!/usr/bin/env node
// registry.js — Contrôles du registre des constats (core/findings.js), lancé par npm test avant la non-régression.
// 1. Chaque entrée est complète (libellé, axe, preuve, phrase de mail ou null) et sa phrase de mail ne trahit pas la méthode.
// 2. Chaque déclencheur d'offre du profil par défaut est un constat connu.
// 3. Chaque constat produit par le rapport sur les scans de test est dans le registre.
// 4. Aucun constat « à confirmer » ne sort jamais dans le mail.
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { REGISTRY, topFindings } = require('../core/findings');
const errs = []; const fail = (m) => errs.push(m);
const AXES = ['consent', 'cm', 'ads', 'collect', 'perf'];

for (const [id, f] of Object.entries(REGISTRY)) {
  if (!/^[a-z0-9_]+$/.test(id)) fail(`${id} : id hors snake_case`);
  if (!f.label || typeof f.label !== 'string') fail(`${id} : libellé manquant`);
  if (!AXES.includes(f.axis)) fail(`${id} : axe inconnu (${f.axis})`);
  if (typeof f.media !== 'boolean') fail(`${id} : media doit être true ou false`);
  if (!['observe', 'a_confirmer'].includes(f.proof)) fail(`${id} : preuve inconnue (${f.proof})`);
  if (!(f.mail === null || (typeof f.mail === 'string' && f.mail.trim()))) fail(`${id} : mail doit être une phrase ou null`);
  if (!f.impact || !f.action) fail(`${id} : impact et action attendus (page d'audit)`);
  if (f.mail && /trackmap|\bscan|\bhar\b|playwright|\bscore|crawl/i.test(f.mail)) fail(`${id} : la phrase du mail expose la méthode`);
  if (f.proof === 'a_confirmer' && f.mail) fail(`${id} : un constat à confirmer ne sort pas dans le mail (mail: null)`);
}

const prof = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'profile.default.json'), 'utf8'));
for (const o of prof.offers || []) for (const t of o.triggers || []) if (t !== '*' && !REGISTRY[t]) fail(`offre ${o.id} : déclencheur inconnu ${t}`);

const R = require('../core/report'); const PR = require('../core/profile');
const P = { ...PR.load(), name: prof.name, signature: prof.signature, angle: prof.angle || 'media', email: prof.email || {}, offers: prof.offers || [], custom: false };
const FIX = path.join(__dirname, 'fixtures'); let n = 0;
for (const f of fs.readdirSync(FIX).filter((x) => x.endsWith('.summary.json'))) {
  const s = JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8')); const r = R.buildReport(s, P); n++;
  r.findings.filter((x) => !REGISTRY[x.id]).forEach((x) => fail(`${f} : constat ${x.id} absent du registre`));
  topFindings(r).filter((x) => REGISTRY[x.id] && REGISTRY[x.id].proof !== 'observe').forEach((x) => fail(`${f} : constat à confirmer ${x.id} dans le mail`));
  // Typographie des livrables : pas de tiret long (— ou –) dans le rapport client ni dans le mail
  const html = R.renderReport(r).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '');
  const mail = require('../core/prospect').prospectOf(s, P).email; const txt = `${html} ${mail.subject} ${mail.body}`;
  const dash = txt.match(/.{0,30}[—–].{0,30}/); if (dash) fail(`${f} : tiret long dans le rapport ou le mail (« ${dash[0].replace(/<[^>]+>/g, ' ').trim()} »)`);
}
// Garde-fou du mail sur un cas construit : un constat élevé à confirmer ne passe pas devant un constat observé
const conf = Object.keys(REGISTRY).find((id) => REGISTRY[id].proof === 'a_confirmer');
const obs = Object.keys(REGISTRY).find((id) => REGISTRY[id].proof === 'observe');
const top = topFindings({ angle: 'media', findings: [{ id: conf, level: 'Élevé', media: true }, { id: obs, level: 'Faible', media: false }] });
if (top.some((x) => x.id === conf)) fail(`garde-fou : ${conf} (à confirmer) sélectionné pour le mail`);

if (errs.length) { console.log(`✗ Registre des constats : ${errs.length} erreur(s)`); errs.forEach((e) => console.log('   ✗ ' + e)); process.exit(1); }
console.log(`✓ Registre des constats : ${Object.keys(REGISTRY).length} constats, offres et ${n} scans de test cohérents`);
