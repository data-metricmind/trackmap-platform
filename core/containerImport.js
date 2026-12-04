// containerImport.js — Import d'un container TMS fourni par le consultant (quel que soit l'outil qui l'a récupéré :
// export GTM, GA4 Spy, GTM Spy, DevTools, bibliothèque Launch, container Commander Act…)
//
//   - JSON export GTM              → lecture détaillée (noms des tags, déclencheurs, consentement) + constats
//   - JSON contenant "resource"    → container GTM publié (format des outils « spy »)
//   - gtm.js                       → container GTM publié
//   - autre JavaScript             → exécuté dans une page vide d'un navigateur headless, puis lecture de
//                                    _satellite (Adobe Launch / Tags) et tC (Commander Act), comme sur le site

const { readContainer } = require('./gtmExport');
const { parseGtmContainer, readClientTms } = require('./tms');

async function importContainer(text, filename, { chromium } = {}) {
  const t = String(text || '').trim();
  if (!t) throw new Error('Fichier vide');

  // 1) GTM : export JSON, JSON « spy », gtm.js
  if (t.startsWith('{')) {
    const json = JSON.parse(t);
    if (json.containerVersion || json.tag) return { kind: 'gtm', container: readContainer(t, filename) };
    const res = json.resource || (json.data && json.data.resource);
    if (res) {
      const id = (JSON.stringify(json).match(/GTM-[A-Z0-9]{4,10}/) || [])[0] || (filename.match(/GTM-[A-Z0-9]+/) || [])[0] || 'GTM-?';
      return { kind: 'gtm', container: { id, source: 'spy', host: filename || 'import', ...parseGtmContainer(JSON.stringify({ resource: res }).replace(/^\{/, 'var data={')) } };
    }
    throw new Error('JSON non reconnu : attendu un export de container GTM (ou un JSON avec « resource »)');
  }
  if (/"resource"\s*:\s*\{\s*"version"/.test(t)) return { kind: 'gtm', container: readContainer(t, filename) };

  // 2) Launch / Commander Act / autre TMS : exécution isolée dans une page vide, réseau coupé
  if (!chromium) throw new Error('Navigateur indisponible pour lire ce container');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext();
    await context.route('**/*', (r) => (r.request().url().startsWith('data:') ? r.continue() : r.abort())); // aucun appel sortant
    const page = await context.newPage();
    await page.setContent('<!doctype html><html><head></head><body></body></html>');
    await page.addScriptTag({ content: t }).catch(() => {});
    await page.waitForTimeout(800);
    const tms = await page.evaluate(`(${readClientTms.toString()})()`).catch(() => ({}));
    if (tms.launch) return { kind: 'launch', launch: { ...tms.launch, source: 'import', filename } };
    if (tms.commanderAct) return { kind: 'ca', commanderAct: { ...tms.commanderAct, source: 'import', filename } };
    throw new Error('Container non reconnu : ni GTM, ni Adobe Launch, ni Commander Act');
  } finally {
    await browser.close();
  }
}

module.exports = { importContainer };
