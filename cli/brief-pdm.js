#!/usr/bin/env node
// brief-pdm.js — Plan de marquage depuis un brief + maquettes (captures PNG/JPG, PDF)
// Usage : node cli/brief-pdm.js <entree.json> [--out ./output]
//   entree.json = { name, brief, files: [{ name, mediaType, data (base64) }] }
// Clé API : variable ANTHROPIC_API_KEY ou config/secrets.json { "anthropicApiKey": "…" }
// Test hors ligne : TRACKMAP_BRIEF_MOCK=<fichier JSON de sortie IA>

const fs = require('fs');
const path = require('path');
const { callClaude, buildPlan } = require('../core/brief');

const args = process.argv.slice(2);
const inFile = args.find((a) => !a.startsWith('--'));
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i > -1 && args[i + 1] ? args[i + 1] : d; };
if (!inFile) { console.error('Usage: node cli/brief-pdm.js <entree.json> [--out ./output]'); process.exit(1); }

const ROOT = path.resolve(__dirname, '..');
const secrets = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'secrets.json'), 'utf8')); } catch (_) { return {}; } })();
const slug = (s) => String(s || 'projet').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'projet';

(async () => {
  const input = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const files = input.files || [];
  console.log(`▶ Plan depuis brief : ${input.name || 'projet'} — ${files.length} maquette(s), brief ${input.brief ? `${input.brief.length} caractères` : 'absent'}`);
  let read;
  if (process.env.TRACKMAP_BRIEF_MOCK) {
    read = { input: JSON.parse(fs.readFileSync(process.env.TRACKMAP_BRIEF_MOCK, 'utf8')), usage: null };
    console.log('  (mode test : réponse IA simulée)');
  } else {
    const apiKey = process.env.ANTHROPIC_API_KEY || secrets.anthropicApiKey;
    if (!apiKey) { console.error('⛔ Clé API Anthropic absente : renseigne-la dans l\'interface (Plan depuis brief) ou dans ANTHROPIC_API_KEY.'); process.exit(3); }
    const model = process.env.TRACKMAP_MODEL || secrets.model || 'claude-sonnet-5-5';
    console.log(`  Lecture du brief et des maquettes par l'IA (${model})… 30 s à 2 min`);
    read = await callClaude({ apiKey, model, brief: input.brief, files });
  }
  const r = read.input;
  console.log(`  ✓ ${(r.screens || []).length} écran(s), ${(r.kpis || []).length} KPI, ${(r.customEvents || []).length} event(s) métier${read.usage ? ` · ${read.usage.input_tokens + read.usage.output_tokens} tokens` : ''}`);
  (r.screens || []).forEach((s) => console.log(`    · ${s.name} → ${s.type}${(s.ctas || []).length ? ` (${s.ctas.slice(0, 4).join(', ')})` : ''}`));

  const plan = buildPlan(r, { name: input.name });
  plan.inputs = { brief: input.brief || null, files: files.map((f) => f.name), aiReading: r };
  const outDir = path.resolve(ROOT, opt('out', './output'));
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `brief-${slug(input.name || plan.project)}_reverse-pdm.json`);
  fs.writeFileSync(file, JSON.stringify(plan, null, 2));
  console.log(`\nSecteur : ${plan.vertical.primary} · ${plan.events.length} events · ${plan.kpis.length} KPI`);
  if (plan.openQuestions.length) console.log(`Questions à poser au client :\n${plan.openQuestions.map((q) => `  - ${q}`).join('\n')}`);
  console.log(`\n✔ ${file}`);
})().catch((e) => { console.error(`⛔ ${e.message}`); process.exit(1); });
