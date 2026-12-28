// carry.js — Un nouveau scan reprend les tests guidés déjà faits sur le même site (v0.38.1).
// 30 jours au plus : au-delà, le site a pu changer et les tests sont à refaire. Un fichier déjà présent n'est jamais remplacé.
const fs = require('fs'); const path = require('path');
const DAYS = 30;
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return null; } };
const TEST_FILE = /^journey-[a-z]+\.json$/;

function carryTests(dir) {
  const me = read(path.join(dir, 'summary.json')); const host = me && hostOf(me.url); const at = me && Date.parse(me.capturedAt); if (!host || !at) return [];
  const root = path.dirname(dir); const best = {};
  fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== path.basename(dir)).forEach((d) => {
    fs.readdirSync(path.join(root, d.name)).filter((f) => TEST_FILE.test(f)).forEach((f) => {
      const src = path.join(root, d.name, f); const j = read(src); const t = j && Date.parse(j.recordedAt);
      if (!t || hostOf(j.url) !== host || t > at || at - t > DAYS * 864e5) return;
      if (!best[f] || t > best[f].t) best[f] = { src, t };
    });
  });
  return Object.entries(best).filter(([f]) => !fs.existsSync(path.join(dir, f))).map(([f, x]) => { fs.copyFileSync(x.src, path.join(dir, f)); return f; });
}

module.exports = { carryTests, DAYS };
