#!/usr/bin/env node
// adobe-grid.js — Charge la grille Adobe du client (eVar / prop / events) dans un plan de marquage.
// La grille n'est jamais inventée : sans elle, l'Excel indique « À ATTRIBUER (grille client) ».
//
//   node cli/adobe-grid.js <id du plan | fichier _reverse-pdm.json> grille.csv
//   node cli/adobe-grid.js <id du plan | fichier> --remove
//
// Format CSV (séparateur ; ou ,) — une ligne par correspondance, en-tête facultatif :
//   variable_ou_event ; variable(s) Adobe
//   page.type        ; prop1 eVar1
//   form_name        ; eVar20
//   generate_lead    ; event12        ← un nom d'event du plan va dans « events »
// Format JSON accepté aussi : { "vars": { "page.type": "prop1,eVar1" }, "events": { "generate_lead": "event12" } }

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const [target, file] = process.argv.slice(2);
if (!target || !file) {
  console.error('Usage : node cli/adobe-grid.js <id du plan | fichier _reverse-pdm.json> <grille.csv|grille.json|--remove>');
  process.exit(1);
}
const planFile = fs.existsSync(target) ? target : path.join(ROOT, 'output', `${target}_reverse-pdm.json`);
if (!fs.existsSync(planFile)) { console.error(`Plan introuvable : ${planFile}`); process.exit(1); }
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));

if (file === '--remove') {
  delete plan.adobeGrid;
  fs.writeFileSync(planFile, JSON.stringify(plan, null, 2));
  console.log('✔ Grille Adobe retirée du plan');
  process.exit(0);
}

const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
const eventNames = new Set((plan.events || []).map((e) => e.event).concat(((plan.existing || {}).siteSpecific || []).map((x) => x.name)));
let grid;
if (/\.json$/i.test(file)) {
  const j = JSON.parse(raw);
  grid = { vars: j.vars || {}, events: j.events || {} };
} else {
  grid = { vars: {}, events: {} };
  raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((l, i) => {
    const [k, ...rest] = l.split(/[;\t]|,(?=\s*(?:eVar|prop|event|list)\d)/i).map((x) => x.trim());
    const v = rest.join(' ').replace(/\s*,\s*/g, ',').replace(/\s+/g, ',');
    if (!k || !v || (i === 0 && !/(eVar|prop|event|list)\d/i.test(v))) return; // en-tête ou ligne vide
    if (eventNames.has(k) && /^event\d+$/i.test(v)) grid.events[k] = v; else grid.vars[k] = v;
  });
}

if (!Object.keys(grid.vars).length && !Object.keys(grid.events).length) { console.error('Aucune correspondance lue : attendu « variable ; eVarN / propN » ou « event ; eventN » par ligne.'); process.exit(1); }
const bad = Object.entries(grid.vars).filter(([, v]) => !/^((eVar|prop|list)\d+)(,(eVar|prop|list)\d+)*$/i.test(v));
if (bad.length) { console.error(`Valeurs non reconnues (attendu eVarN / propN / listN) : ${bad.map(([k, v]) => `${k} → ${v}`).join(' · ')}`); process.exit(1); }

plan.adobeGrid = { ...grid, source: path.basename(file), loadedAt: new Date().toISOString() };
fs.writeFileSync(planFile, JSON.stringify(plan, null, 2));
console.log(`✔ Grille Adobe chargée : ${Object.keys(grid.vars).length} variable(s), ${Object.keys(grid.events).length} event(s) → ${path.basename(planFile)}`);
