// antibot.js — Détection des pages de challenge (DataDome, Cloudflare, PerimeterX, hCaptcha)
// Partagé par le reverse-PDM. En mode visible, on attend que l'utilisateur résolve la vérification.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function isBotChallenge(page) {
  if (page.frames().some((f) => /captcha-delivery\.com|challenges\.cloudflare\.com|px-captcha|hcaptcha\.com/.test(f.url()))) return true;
  const txt = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 2000) : '')).catch(() => '');
  return /pas à un robot|not a robot|vérification de sécurité|verify you are human|checking your browser|un instant/i.test(txt);
}

/** @returns {Promise<boolean>} true si la page est exploitable */
async function passBotChallenge(page, { headed, log = console.log, timeoutMs = 180000 } = {}) {
  if (!(await isBotChallenge(page))) return true;
  if (!headed) { log('  ⛔ Anti-bot détecté — relancer en mode visible pour résoudre la vérification à la main.'); return false; }
  log('  🧩 Anti-bot détecté → résous la vérification dans la fenêtre du navigateur (3 min max)…');
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await sleep(2000);
    if (!(await isBotChallenge(page))) {
      log('  ✓ Vérification passée');
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await sleep(2000);
      return true;
    }
  }
  log('  ⛔ Vérification non résolue après 3 min');
  return false;
}

module.exports = { isBotChallenge, passBotChallenge };
