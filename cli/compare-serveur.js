#!/usr/bin/env node
// compare-serveur.js — Les scans faits sur le serveur donnent-ils le même résultat que ceux faits en local ? (v0.37.46)
// Usage : node cli/compare-serveur.js <dossier local> <dossier serveur>   (lancé par deploy/gcp.sh comparer)
// Pour chaque site scanné des deux côtés : le scan le plus récent de chaque dossier est comparé (core/compare.js, comparePlaces).
const fs = require('fs'); const path = require('path');
const { comparePlaces } = require('../core/compare');
const [localDir, serverDir] = process.argv.slice(2);
if (!localDir || !serverDir) { console.error('Usage : node cli/compare-serveur.js <dossier local> <dossier serveur>'); process.exit(1); }
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return null; } };
function latest(dir) {
  const out = {};
  (fs.existsSync(dir) ? fs.readdirSync(dir) : []).forEach((d) => {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, d, 'summary.json'), 'utf8')); } catch (_) { return; }
    const h = host(s.url); if (h && (!out[h] || String(s.capturedAt) > String(out[h].capturedAt))) out[h] = s;
  });
  return out;
}
const L = latest(localDir); const S = latest(serverDir); const profile = require('../core/profile').load();
const hosts = Object.keys(S).filter((h) => L[h]).sort(); const only = Object.keys(S).filter((h) => !L[h]);
if (!hosts.length) { console.log(`Aucun site scanné des deux côtés (${Object.keys(S).length} sur le serveur, ${Object.keys(L).length} en local).`); process.exit(0); }
const LBL = { same: '✔ identique', diff: '≠ écart', blocked: '✗ bloqué sur le serveur', skip: '? non comparable' };
const n = { same: 0, diff: 0, blocked: 0, skip: 0 };
hosts.forEach((h) => {
  const r = comparePlaces(L[h], S[h], profile); n[r.result]++;
  console.log(`${LBL[r.result].padEnd(26)} ${h}${r.why.length ? `\n${r.why.map((x) => `      ${x}`).join('\n')}` : ''}`);
});
const total = n.same + n.diff + n.blocked;
console.log(`\n${n.same} site(s) identique(s) sur ${total} comparable(s) · ${n.diff} écart(s) · ${n.blocked} bloqué(s) · ${n.skip} non comparable(s)`);
if (only.length) console.log(`Sans scan local : ${only.join(', ')}`);
console.log(total < 5 ? 'Trop peu de sites pour conclure : il en faut au moins 5.' : n.same / total >= 0.8 ? 'Critère atteint : au moins 8 sites sur 10 identiques.' : 'Critère non atteint : garder les scans en local.');
