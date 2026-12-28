// pdf.js — Rapports clients en PDF (v0.37.47), avec le navigateur des scans : même rendu que « Enregistrer en PDF ».
// Aucun accès réseau pendant l'impression : le rapport est une page autonome.
async function htmlToPdf(pages, { court = false } = {}) {
  const { chromium } = require('playwright');
  const exe = process.env.CHROMIUM_PATH;
  // Navigateur des scans, sinon Chrome installé sur la machine
  const browser = await chromium.launch({ headless: true, executablePath: exe || undefined }).catch((e) => { if (exe) throw e; return chromium.launch({ headless: true, channel: 'chrome' }); });
  try {
    const ctx = await browser.newContext({ locale: 'fr-FR' });
    await ctx.route('**/*', (r) => r.abort());
    const out = [];
    for (const html of pages) {
      const page = await ctx.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      if (court) await page.evaluate(() => { const b = document.querySelector('.modes button[data-mode="court"]'); if (b) b.click(); });
      out.push(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
      await page.close();
    }
    return out;
  } finally { await browser.close(); }
}

module.exports = { htmlToPdf };
