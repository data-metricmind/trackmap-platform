#!/usr/bin/env node
// compare-serveur.js — Les scans faits sur le serveur donnent-ils le même résultat que ceux faits en local ? (v0.37.46)
// Usage : node cli/compare-serveur.js <dossier local> <dossier serveur>   (lancé par deploy/gcp.sh comparer)
//         node cli/compare-serveur.js --sites <dossier local> <nombre>   : liste des derniers sites scannés de façon fiable (deploy/gcp.sh scanner)
// Pour chaque site scanné des deux côtés : le scan le plus récent de chaque dossier est comparé (core/compare.js, comparePlaces).
const fs = require('fs'); const path = require('path');
const { comparePlaces, reliable } = require('../core/compare');
const SITES = process.argv[2] === '--sites';
const [localDir, serverDir] = process.argv.slice(SITES ? 3 : 2);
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
if (SITES) {
  const pagesOf = (s) => { const start = new URL(s.url).href; return [...new Set(Object.values(s.scenarios || {}).flatMap((x) => x.pages || []))].filter((u) => { try { return new URL(u).href !== start; } catch (_) { return false; } }); };
  Object.values(latest(localDir)).filter((s) => reliable(s) && /^https?:/.test(s.url)).sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt))).slice(0, Number(serverDir) || 10)
    .forEach((s) => console.log(`${s.url}\t${pagesOf(s).join(',')}`.replace(/[\r\n]/g, '')));
  process.exit(0);
}
const L = latest(localDir); const S = latest(serverDir); const profile = require('../core/profile').load();
const hosts = Object.keys(S).filter((h) => L[h]).sort(); const only = Object.keys(S).filter((h) => !L[h]);
if (!hosts.length) { console.log(`Aucun site scanné des deux côtés (${Object.keys(S).length} sur le serveur, ${Object.keys(L).length} en local).`); process.exit(0); }
const LBL = { same: '✔ identique', diff: '≠ écart', blocked: '✗ bloqué sur le serveur', skip: '? non comparable' };
const n = { same: 0, diff: 0, blocked: 0, skip: 0 };
hosts.forEach((h) => {
  const r = comparePlaces(L[h], S[h], profile); n[r.result]++;
  const days = Math.round(Math.abs(new Date(S[h].capturedAt) - new Date(L[h].capturedAt)) / 864e5);
  if (r.result === 'diff' && days > 7) r.why.push(`scans à ${days} jours d'écart : le site a pu changer, refaire le scan local avant de conclure`);
  console.log(`${LBL[r.result].padEnd(26)} ${h}${r.why.length ? `\n${r.why.map((x) => `      ${x}`).join('\n')}` : ''}`);
});
const total = n.same + n.diff + n.blocked;
console.log(`\n${n.same} site(s) identique(s) sur ${total} comparable(s) · ${n.diff} écart(s) · ${n.blocked} bloqué(s) · ${n.skip} non comparable(s)`);
if (only.length) console.log(`Sans scan local : ${only.join(', ')}`);
console.log(total < 5 ? 'Trop peu de sites pour conclure : il en faut au moins 5.' : n.same / total >= 0.8 ? 'Critère atteint : au moins 8 sites sur 10 identiques.' : 'Critère non atteint : garder les scans en local.');
