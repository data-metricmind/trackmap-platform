#!/usr/bin/env node
// journey.js — Parcours enregistré (navigation manuelle dans une fenêtre visible)
// Usage : node cli/journey.js <url> [--chrome] [--max 30] [--out ./output]
// Arrêt : fermer la fenêtre, Ctrl+C, ou bouton « Terminer » de l'interface (SIGINT).
// Si un plan de marquage existe pour le même domaine racine, le parcours y est intégré.

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { recordJourney, mergeJourney, rootOf } = require('../core/journey');

const args = process.argv.slice(2);
const startUrl = args.find((a) => /^https?:\/\//.test(a));
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i > -1 && args[i + 1] ? args[i + 1] : d; };
if (!startUrl) { console.error('Usage: node cli/journey.js <url> [--chrome] [--max 30]'); process.exit(1); }

let stop = false;
const onStop = () => { if (!stop) console.log('■ Arrêt demandé : enregistrement du parcours…'); stop = true; };
process.on('SIGINT', onStop);
process.on('SIGTERM', onStop);

(async () => {
  const host = new URL(startUrl).hostname.replace(/^www\./, '');
  if (process.env.TRACKMAP_HEADLESS) { console.error('⛔ L\'enregistrement d\'un parcours demande un navigateur visible : à faire depuis TrackMap installé sur ton ordinateur.'); process.exit(1); }
  const browser = await chromium.launch({
    headless: false,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    channel: process.env.CHROMIUM_PATH ? undefined : (args.includes('--chrome') ? 'chrome' : undefined),
    args: ['--disable-blink-features=AutomationControlled'],
    // Par défaut Playwright intercepte Ctrl+C / « Terminer » : il ferme le navigateur et quitte (code 130)
    // avant l'enregistrement. On garde la main pour arrêter proprement et sauvegarder le parcours.
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  });
  const context = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: null });
  console.log(`▶ Parcours enregistré ${startUrl}`);
  const result = await recordJourney(context, { startUrl, shouldStop: () => stop, maxMinutes: parseInt(opt('max', '30'), 10) });
  await browser.close().catch(() => {});

  const outDir = path.resolve(opt('out', './output'));
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  result.id = `journey-${host}-${stamp}`;
  const file = path.join(outDir, `${result.id}.json`);

  console.log(`\n${result.steps.length} étape(s) sur ${result.hosts.length} domaine(s) : ${result.hosts.map((h) => h.host).join(', ')}`);
  console.log(`Events dataLayer : ${result.events.dataLayer.map((e) => `${e.name}×${e.count}`).join(', ') || '—'}`);
  console.log(`Hits : ${result.events.hits.map((h) => `${h.tool} ${h.name}×${h.count}`).join(', ') || '—'}`);
  result.checks.forEach((c) => console.log(`${c.status === 'ok' ? '✅' : c.status === 'ko' ? '❌' : '🟠'} ${c.label} — ${c.evidence}`));
  if (result.quality.length) console.log(`Qualité : ${result.quality.length} valeur(s) vide(s) ou invalide(s) (ex. ${result.quality[0].event} · ${result.quality[0].path} = "${result.quality[0].value}")`);

  // Intégration au plan du même domaine racine (le plus récent)
  const root = rootOf(new URL(startUrl).hostname);
  const plans = fs.readdirSync(outDir).filter((f) => f.endsWith('_reverse-pdm.json')).map((f) => {
    try { const d = JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8')); return d.url && rootOf(new URL(d.url).hostname) === root ? { f, d } : null; } catch (_) { return null; }
  }).filter(Boolean).sort((a, b) => String(b.d.generatedAt).localeCompare(String(a.d.generatedAt)));
  if (plans[0]) {
    const before = plans[0].d.events.filter((e) => e.existing.match === 'none').length;
    const merged = mergeJourney(plans[0].d, result);
    fs.writeFileSync(path.join(outDir, plans[0].f), JSON.stringify(merged, null, 2));
    const after = merged.events.filter((e) => e.existing.match === 'none').length;
    result.mergedInto = plans[0].f.replace(/_reverse-pdm\.json$/, '');
    console.log(`Plan ${result.mergedInto} mis à jour : ${before - after} event(s) passé(s) de « rien d'envoyé » à « en place / équivalent »`);
  }
  // v0.37.23 : parcours de conversion rattaché à un audit (captures/<id>/journey.json), lu par le rapport
  const forId = opt('for', null);
  if (forId && /^[\w.-]+$/.test(forId)) {
    const d = path.resolve('./captures', forId);
    if (fs.existsSync(path.join(d, 'summary.json'))) { result.capture = forId; fs.writeFileSync(path.join(d, 'journey.json'), JSON.stringify(result)); console.log(`Parcours de conversion rattaché à l'audit ${forId}`); }
  }
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  console.log(`\n✔ JOURNEY ${file}`);
  process.exit(0);
})().catch((e) => { console.error(`⛔ ${e.message}`); process.exit(1); });
