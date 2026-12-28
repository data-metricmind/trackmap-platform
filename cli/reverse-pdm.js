#!/usr/bin/env node
// reverse-pdm.js — CLI du moteur reverse-PDM
// Usage : node cli/reverse-pdm.js https://www.site.fr [--max 15] [--pages /panier,/commande] [--headed] [--wait 3000] [--out ./output]

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { runReversePdm } = require('../core/reversePdm');

const args = process.argv.slice(2);
const startUrl = args.find((a) => /^https?:\/\//.test(a));
if (!startUrl) {
  console.error('Usage: node cli/reverse-pdm.js <url> [--max 15] [--pages /panier,/commande] [--headed] [--wait 3000] [--out ./output]');
  process.exit(1);
}
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i > -1 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };

const rootDomain = (host) => {
  const p = host.split('.');
  const two = /^(co|com|org|net|gouv|ac|gov)\.[a-z]{2}$/.test(p.slice(-2).join('.'));
  return p.slice(two ? -3 : -2).join('.');
};

(async () => {
  const host = new URL(startUrl).hostname;
  const HEADED = args.includes('--headed') && !process.env.TRACKMAP_HEADLESS; // serveur sans écran : navigateur invisible
  const browser = await chromium.launch({
    headless: !HEADED,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    channel: process.env.CHROMIUM_PATH ? undefined : (args.includes('--chrome') ? 'chrome' : undefined),
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const context = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 1440, height: 900 } });

  console.log(`▶ Reverse-PDM ${startUrl}`);
  const result = await runReversePdm(context, {
    startUrl,
    rootDomain: rootDomain(host),
    maxPages: parseInt(opt('max', '15'), 10),
    wait: parseInt(opt('wait', '3000'), 10),
    headed: HEADED,
    extraPages: (opt('pages', '') || '').split(',').filter(Boolean).map((p) => (p.startsWith('http') ? p : new URL(p, startUrl).href)),
    vertical: opt('vertical', '') || undefined, // secteur imposé par le consultant (sinon déduit)
  });
  await browser.close();

  if (!result.pages.length) {
    console.error('\n⛔ Aucune page exploitable (anti-bot ou site injoignable) : aucun plan généré.');
    process.exit(2);
  }
  const outDir = path.resolve(opt('out', './output'));
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${host.replace(/^www\./, '')}_reverse-pdm.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));

  // Résumé console
  const v = result.vertical;
  console.log(`\nVertical : ${v.primary}${v.secondary.length ? ` (+ ${v.secondary.join(', ')})` : ''} — ${v.reasons.join(', ')}`);
  console.log(`Stack    : ${[...result.stack.platform, ...result.stack.tms].join(', ') || '—'}`);
  console.log(`Pages    : ${Object.entries(result.pageTypes).map(([k, n]) => `${k}×${n}`).join(', ')}\n`);
  console.log('Events proposés :');
  for (const e of result.events) {
    const flag = e.status === 'observed' ? '👁 ' : '💡';
    const others = e.existing.foundAs.filter((n) => n !== e.existing.name);
    const dl = (others.length ? ` [+ ${others.join(', ')}]` : '') + (e.existing.match === 'exact' ? ' [✓ existe déjà]' : e.existing.match === 'variant' ? ` [≈ existe sous "${e.existing.name}"]` : e.existing.match === 'tool_alias' ? ` [↔ équivalent outil "${e.existing.name}"]` : e.existing.match === 'equivalent' ? ` [≈ équivalent site "${e.existing.name}"]` : e.existing.match === 'legacy_ua' ? ` [UA "${e.existing.name}" à migrer]` : '');
    console.log(`  ${e.priority} ${flag} ${e.event.padEnd(22)} ${e.status === 'observed' ? e.seenOn.slice(0, 2).join(', ') : e.trigger}${dl}`);
  }
  const ex = result.existing;
  for (const [id, g] of Object.entries(ex.gtm)) console.log(`\nGTM ${id} (${g.host}) : ${Object.entries(g.tagTypes).map(([k, n]) => `${k}×${n}`).join(', ')}${g.customTemplates ? `, templates custom×${g.customTemplates}` : ''}`);
  if (ex.launch) console.log(`Adobe Launch "${ex.launch.property}" : ${ex.launch.rules.length} règles`);
  if (ex.commanderAct) console.log(`Commander Act : ${ex.commanderAct.events.length} events déclarés`);
  console.log(`Couverture : ${result.coverage.map((c) => `${c.type} ${c.status === 'seen' ? '✓' : c.status === 'found' ? `○ (${c.notVisitedCount} non visitées)` : '✗'}`).join(' · ')}`);
  if (ex.notInProposal.length) console.log(`Events spécifiques au site (à qualifier) : ${ex.notInProposal.join(', ')}`);
  console.log(`\n✔ ${file}`);
})();
