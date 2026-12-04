// uxpack.js — Scan UX / CRO (v0.36) : matière pour les skills cro-heatmap-tests et audit-page-web
// Pour chaque page du parcours, après acceptation (état du navigateur du scénario « accepter », donc sans bandeau) :
//   - capture pleine page desktop (1440 px) et mobile (iPhone 13), JPEG ;
//   - HTML de la page après rendu (contrôles accessibilité et SEO sur le DOM réel).
// Tout est écrit dans <capture>/ux/ avec un index ux/pages.json et un LISEZMOI.txt. Aucun cookie ni contenu de stockage n'est écrit.

const fs = require('fs');
const path = require('path');

const slug = (u, i) => { let p = '/'; try { p = new URL(u).pathname; } catch (_) { /* adresse brute */ } return `${String(i + 1).padStart(2, '0')}-${(p.replace(/\/+$/, '').replace(/^\//, '') || 'accueil').replace(/[^a-z0-9]+/gi, '-').slice(0, 50)}`; };
const MAX_HEIGHT = 12000; // une capture pleine page très longue reste lisible et légère

async function shoot(browser, url, file, opts, wait, withHtml) {
  const ctx = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', ...opts });
  try {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(wait);
    // Chargement des images en différé : un défilement jusqu'en bas puis retour en haut
    await page.evaluate(async () => { const h = Math.min(document.body.scrollHeight, 12000); for (let y = 0; y < h; y += 800) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); }).catch(() => {});
    await page.waitForTimeout(600);
    const height = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
    const vp = page.viewportSize() || { width: 1440, height: 900 };
    await page.screenshot({ path: file, type: 'jpeg', quality: 70, fullPage: height <= MAX_HEIGHT, clip: height > MAX_HEIGHT ? { x: 0, y: 0, width: vp.width, height: MAX_HEIGHT } : undefined });
    const out = { height, cut: height > MAX_HEIGHT, title: await page.title().catch(() => '') };
    if (withHtml) out.html = await page.content();
    return out;
  } finally { await ctx.close(); }
}

async function captureUxPack({ browser, outDir, pages, storageState, wait = 3000 }) {
  const { devices } = require('playwright');
  const dir = path.join(outDir, 'ux'); fs.mkdirSync(dir, { recursive: true });
  const list = [...new Set(pages)].slice(0, 8);
  const mobile = devices['iPhone 13'] || { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
  const res = []; const errors = [];
  for (let i = 0; i < list.length; i++) {
    const url = list[i]; const base = slug(url, i); const item = { url, desktop: null, mobile: null, html: null };
    try {
      const d = await shoot(browser, url, path.join(dir, `${base}-desktop.jpg`), { viewport: { width: 1440, height: 900 }, storageState: storageState || undefined }, wait, true);
      fs.writeFileSync(path.join(dir, `${base}.html`), d.html || '');
      Object.assign(item, { desktop: `ux/${base}-desktop.jpg`, html: `ux/${base}.html`, title: d.title, desktopCut: d.cut });
    } catch (e) { errors.push(`${url} desktop : ${e.message.split('\n')[0]}`); }
    try {
      const m = await shoot(browser, url, path.join(dir, `${base}-mobile.jpg`), { ...mobile, deviceScaleFactor: 1, storageState: storageState || undefined }, wait, false);
      Object.assign(item, { mobile: `ux/${base}-mobile.jpg`, mobileCut: m.cut });
    } catch (e) { errors.push(`${url} mobile : ${e.message.split('\n')[0]}`); }
    res.push(item);
  }
  const pack = { capturedAt: new Date().toISOString(), consent: storageState ? 'après acceptation (bandeau fermé)' : 'état du choix indisponible : le bandeau peut apparaître sur les captures', pages: res, errors };
  fs.writeFileSync(path.join(dir, 'pages.json'), JSON.stringify(pack, null, 2));
  fs.writeFileSync(path.join(dir, 'LISEZMOI.txt'), [
    'Dossier UX / CRO — matière pour les analyses de page',
    '',
    `Pages : ${res.length} · ${pack.consent}`,
    '- *-desktop.jpg / *-mobile.jpg : captures pleine page (coupées à 12 000 px si plus longues)',
    '- *.html : HTML de la page après rendu',
    '- ../summary.json : outils CRO, consentement, poids des outils tiers, Core Web Vitals (psi)',
    '',
    'Pour une analyse de page (backlog de tests) : ajouter la heatmap Clarity (PNG ou CSV) de la page.',
    'Pour un audit accessibilité ou SEO : ajouter le rapport Lighthouse JSON si besoin d\'un audit labo complet.',
  ].join('\n'));
  return pack;
}

module.exports = { captureUxPack };
