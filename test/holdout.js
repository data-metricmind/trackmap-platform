#!/usr/bin/env node
// holdout.js — Jeu réservé (v0.37.41, B20) : 5 vrais scans qui ne servent JAMAIS à corriger l'outil.
// On n'y écrit aucune attente propre au site : seules les règles qui valent pour tous les rapports sont vérifiées,
// pour savoir si l'outil tient sur des sites qu'il n'a jamais « vus » pendant les corrections.
// Si un scan réservé échoue : on note l'erreur, on corrige à partir d'un AUTRE scan qui reproduit le problème (ajouté à test/fixtures),
// puis on remplace le scan réservé par un nouveau. Ne jamais régler le code en regardant ces scans.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(__dirname, 'holdout');
const { REGISTRY, topFindings } = require('../core/findings');
const R = require('../core/report'); const PR = require('../core/profile');
const prof = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'profile.default.json'), 'utf8'));
const P = { ...PR.load(), name: prof.name, signature: prof.signature, angle: prof.angle || 'media', email: prof.email || {}, offers: prof.offers || [], custom: false };
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2705}\u{274C}\u{26A0}]/u;
const METHOD = /trackmap|\bhar\b|playwright|localhost|summary\.json/i;

let ok = 0; let ko = 0; const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.summary.json')).sort();
for (const f of files) {
  const fails = []; const t = (cond, label) => { if (cond) ok++; else { ko++; fails.push(label); } };
  let r; let html; let mail;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    r = R.buildReport(s, P); html = R.renderReport(r);
    mail = require('../core/prospect').prospectOf(s, P).email;
  } catch (e) { ko++; console.log(`✗ ${f} : erreur ${e.message}`); continue; }
  const text = html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<div class="bar">[\s\S]*?<\/div>/g, '').replace(/<[^>]+>/g, ' ');
  const all = `${text} ${mail.subject} ${mail.body}`;
  t(r.findings.every((x) => REGISTRY[x.id]), 'tous les constats sont dans le registre');
  t(!topFindings(r).some((x) => REGISTRY[x.id] && REGISTRY[x.id].proof !== 'observe'), 'aucun constat « à confirmer » dans le mail');
  t(!METHOD.test(all), 'aucune mention de l\'outil ni de la méthode');
  t(!EMOJI.test(all), 'aucun emoji');
  t(!/[—–]/.test(all), 'aucun tiret long');
  t(!/(undefined|NaN|\[object Object\])/.test(all), 'aucun texte cassé (undefined, NaN)');
  t((r.target || {}).steps && r.target.steps.length === 4, 'parcours cible en 4 étapes');
  console.log(`${fails.length ? '✗' : '✓'} ${f}${fails.length ? ` : ${fails.join(' ; ')}` : ''}`);
}
console.log(`${ko ? '✗' : '✓'} Jeu réservé : ${ok} règle(s) OK, ${ko} en échec sur ${files.length} scan(s) jamais utilisés pour corriger`);
process.exit(ko ? 1 : 0);
