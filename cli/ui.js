#!/usr/bin/env node
// ui.js — Interface locale TrackMap : http://localhost:3000 (écoute uniquement sur 127.0.0.1)
// Pilote cli/capture.js (scan, ré-analyse, import) et lit les dossiers captures/*/summary.json.
// Aucune dépendance : http + child_process. Tout reste sur la machine.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, exec } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CAPTURES = path.join(ROOT, 'captures');
const OUTPUT = path.join(ROOT, 'output'); // plans de marquage (reverse-PDM)
const PORT = parseInt(process.env.PORT || process.argv[2] || '3000', 10);
const BATCHES = path.join(OUTPUT, 'batches'); // audits en lot (prospection)
fs.mkdirSync(CAPTURES, { recursive: true });
fs.mkdirSync(OUTPUT, { recursive: true });
fs.mkdirSync(BATCHES, { recursive: true });

// ---------- Audit en lot : une file, un site à la fois, navigateur invisible, page d'accueil seule ----------
const fresh = (m) => { delete require.cache[require.resolve(m)]; return require(m); };
const batchFile = (id) => path.join(BATCHES, `${id}.json`);
const readBatch = (id) => { try { return JSON.parse(fs.readFileSync(batchFile(id), 'utf8')); } catch (_) { return null; } };
const saveBatch = (b) => fs.writeFileSync(batchFile(b.id), JSON.stringify(b, null, 2));
const batchQueue = [];
let batchRunning = null;
const SITE_TIMEOUT = parseInt(process.env.TRACKMAP_BATCH_TIMEOUT || '240000', 10);
// Lots interrompus par un arrêt du serveur : reprenables
fs.readdirSync(BATCHES).filter((f) => f.endsWith('.json')).forEach((f) => {
  const b = readBatch(f.replace(/\.json$/, '')); if (!b || b.status !== 'running') return;
  b.status = 'interrupted'; b.items.forEach((it) => { if (it.status === 'running') it.status = 'pending'; }); saveBatch(b);
});
function nextBatch() {
  if (batchRunning || !batchQueue.length) return;
  const b = readBatch(batchQueue.shift()); if (!b) return nextBatch();
  batchRunning = b.id; b.status = 'running'; saveBatch(b);
  const step = () => {
    const cur = readBatch(b.id);
    const it = cur && cur.status === 'running' && cur.items.find((x) => x.status === 'pending');
    if (!it) { if (cur && cur.status === 'running') { cur.status = 'done'; cur.finishedAt = new Date().toISOString(); saveBatch(cur); } batchRunning = null; return nextBatch(); }
    it.status = 'running'; it.startedAt = new Date().toISOString(); saveBatch(cur);
    const child = spawn(process.execPath, [path.join(ROOT, 'cli', 'capture.js'), it.url], { cwd: ROOT, env: process.env });
    let out = ''; let dir = null;
    const onData = (c) => { out += c; const mm = String(c).match(/^▶ .*? → (.+)$/m); if (mm) dir = path.basename(mm[1].trim()); };
    child.stdout.on('data', onData); child.stderr.on('data', onData);
    const timer = setTimeout(() => { it.timeout = true; child.kill('SIGKILL'); }, SITE_TIMEOUT);
    child.on('close', (code) => {
      clearTimeout(timer);
      const c2 = readBatch(b.id); const x = c2.items.find((y) => y.url === it.url);
      x.finishedAt = new Date().toISOString(); x.capture = dir;
      const sm = dir && readSummary(dir);
      if (it.timeout) { x.status = 'error'; x.error = `Arrêté après ${Math.round(SITE_TIMEOUT / 60000)} min`; }
      else if (sm && sm.valid === false) { x.status = 'blocked'; x.error = 'Site protégé (anti-bot) ou inaccessible : passer par un scan avec navigateur visible ou un import HAR'; }
      else if (sm && sm.measurement) x.status = 'done';
      else { x.status = 'error'; x.error = (out.split('\n').reverse().find((l) => /erreur|error|⛔/i.test(l)) || `Échec (code ${code})`).slice(0, 200); }
      saveBatch(c2); step();
    });
  };
  step();
}
// Ligne de classement d'un site du lot (recalculée à la lecture : suit le profil agence courant)
function batchRow(it, profile) {
  const base = { url: it.url, status: it.status, error: it.error || null, capture: it.capture || null };
  if (it.status !== 'done' || !it.capture) return base;
  const sm = readSummary(it.capture); if (!sm) return { ...base, status: 'error', error: 'Capture supprimée' };
  try { return { ...base, ...fresh('../core/prospect').prospectOf(sm, profile) }; } catch (e) { return { ...base, status: 'error', error: e.message }; }
}

// ---------- Jobs (scan / ré-analyse / import) ----------
const jobs = new Map(); // id → { id, kind, label, lines[], done, code, dir, listeners:Set }
let seq = 0;

// steps : [{ script, args, label?, onlyIf?(job) }] — exécutées l'une après l'autre dans la même tâche
// existing (v0.37.9) : tâche déjà créée en file d'attente, démarrée à son tour (même identifiant : la page de suivi continue)
function startJob(kind, label, args, script = 'capture.js', next = [], existing = null) {
  const id = existing ? existing.id : String(++seq);
  const job = existing ? Object.assign(existing, { queued: false, startedAt: Date.now() }) : { id, kind, label, lines: [], done: false, code: null, dir: null, alert: null, listeners: new Set(), startedAt: Date.now() };
  jobs.set(id, job);
  const steps = [{ script, args }, ...next];
  const emit = (line) => {
    job.lines.push(line);
    job.listeners.forEach((res) => sse(res, 'line', { line, alert: job.alert }));
  };
  const push = (chunk) => {
    String(chunk).split('\n').filter((l) => l.trim()).forEach((line) => {
      const m = line.match(/^▶ .*? [→←] (.+)$/);
      if (m) job.dir = path.basename(m[1].trim());
      const pm = line.match(/^✔ (.+_reverse-pdm\.json)$/); // fin du reverse-PDM
      if (pm) job.pdm = path.basename(pm[1].trim()).replace(/_reverse-pdm\.json$/, '');
      const jm = line.match(/^✔ JOURNEY (.+\.json)$/);
      if (jm) job.journey = path.basename(jm[1].trim()).replace(/\.json$/, '');
      // Actions attendues de l'utilisateur dans la fenêtre du navigateur
      if (/🧩|👉/.test(line)) job.alert = line.trim();
      if (/✓ (Vérification passée|Choix enregistré)/.test(line)) job.alert = null;
      emit(line);
    });
  };
  const finish = (code) => {
    job.done = true; job.code = code; job.alert = null;
    // File d'audits (v0.37.2) : l'audit suivant démarre quand celui-ci se termine
    if (job.onDone) { try { job.onDone(code); } catch (e) { console.error('File d\'audits : ' + e.message); } }
    // v0.37.9 : un seul scan à la fois ; à la fin d'un scan (hors enchaînement), le suivant de la file démarre
    if (job.kind === 'scan' && !job.nextJob) { const nx = scanWaiting.shift(); if (nx) { try { nx._start(nx); } catch (e) { console.error('File de scans : ' + e.message); } } }
    job.listeners.forEach((res) => { sse(res, 'done', { code, dir: job.dir, pdm: job.pdm, journey: job.journey, capture: job.capture || null, next: job.nextJob || null }); res.end(); });
    job.listeners.clear();
  };
  const run = (k, firstCode) => {
    const st = steps[k];
    // v0.37.16 : scan arrêté à la main : étapes suivantes annulées, dossier de capture sans summary.json supprimé
    if (k > 0 && job.stopped) {
      if (job.dir) { const d = path.join(CAPTURES, job.dir); try { if (path.dirname(d) === CAPTURES && !fs.existsSync(path.join(d, 'summary.json'))) fs.rmSync(d, { recursive: true, force: true }); } catch (_) { /* dossier laissé tel quel */ } }
      emit(job.kind === 'scan' || job.kind === 'reanalyze' ? '■ Scan arrêté.' : '■ Analyse arrêtée, rien n\'est enregistré.');
      return finish('stopped');
    }
    if (!st) return finish(firstCode);
    if (k > 0 && st.onlyIf && !st.onlyIf(job, firstCode)) return finish(firstCode);
    if (st.label) emit(`\n${st.label}`);
    const child = spawn(process.execPath, [path.join(ROOT, 'cli', st.script), ...st.args], { cwd: ROOT, env: process.env });
    job.child = child;
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    // Le code de la 1re étape (capture) fait foi ; une étape suivante en échec n'invalide pas le rapport
    child.on('close', (code) => run(k + 1, k === 0 ? code : firstCode));
  };
  run(0, null);
  return job;
}

// File globale des scans (v0.37.9) : un scan lancé pendant qu'un autre tourne attend son tour, au lieu d'ouvrir un navigateur de plus
const scanWaiting = [];
function queuedJob(label, url, start) {
  const id = String(++seq);
  const job = { id, kind: 'scan', label, lines: ['⏳ En file : ce scan démarre automatiquement à la fin du scan en cours.'], done: false, code: null, dir: null, alert: null, listeners: new Set(), queued: true, url, startedAt: Date.now(), _start: start };
  jobs.set(id, job); scanWaiting.push(job);
  return job;
}

function sse(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }

// ---------- Captures ----------
const safeId = (id) => /^[\w.\-]+$/.test(id) && !id.includes('..') ? id : null;

// Plan lu avec les events du site catégorisés (y compris plans générés avant la catégorisation)
function readPlan(f) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const { enrichSiteSpecific } = require('../core/categorize');
  d.existing = d.existing || {};
  const base = d.existing.siteSpecific || (d.existing.notInProposal || []).map((n) => ({ name: n, sources: [], sentOn: [] }));
  d.existing.siteSpecific = base;
  if (Array.isArray(d.events)) require('../core/merge').addStandardFromSite(d, base.map((x) => x.name), 'site');
  d.existing.siteSpecific = enrichSiteSpecific(d.existing.siteSpecific);
  d.decisions = d.decisions || {};
  if (d.reference) { delete require.cache[require.resolve('../core/reference')]; d.referenceGaps = require('../core/reference').compareReference(d); }
  return d;
}

// Type de site choisi dans les tests guidés, par domaine
const TYPOS = path.join(OUTPUT, 'typologies.json');
const siteTypes = () => {
  const { fromLabel } = require('../core/sites'); let saved = {}; try { saved = JSON.parse(fs.readFileSync(TYPOS, 'utf8')); } catch (_) { /* aucun choix fait */ }
  const csv = {}; try { Object.entries(readSuivi()).forEach(([h, f]) => { const id = fromLabel(f.typologie); if (id) csv[h] = id; }); } catch (_) { /* suivi illisible */ }
  return { ...csv, ...saved };
};
const saveSiteType = (host, id) => { let cur = {}; try { cur = JSON.parse(fs.readFileSync(TYPOS, 'utf8')); } catch (_) { /* premier choix */ } fs.mkdirSync(OUTPUT, { recursive: true }); fs.writeFileSync(TYPOS, JSON.stringify({ ...cur, [host]: id }, null, 2)); };

function readSummary(id) {
  let s; try { s = JSON.parse(fs.readFileSync(path.join(CAPTURES, id, 'summary.json'), 'utf8')); } catch (_) { return null; }
  // v0.37.23 : parcours de conversion rattaché à l'audit (cli/journey.js --for)
  // v0.38.0 : un fichier par parcours testé (journey-<parcours>.json), en plus de l'ancien journey.json
  try { s.conversionJourneys = fs.readdirSync(path.join(CAPTURES, id)).filter((f) => /^journey(-[a-z]+)?\.json$/.test(f)).sort().map((f) => { try { return JSON.parse(fs.readFileSync(path.join(CAPTURES, id, f), 'utf8')); } catch (_) { return null; } }).filter(Boolean); } catch (_) { s.conversionJourneys = []; }
  [s.conversionJourney] = s.conversionJourneys;
  { const S = fresh('../core/sites'); s.site = S.proposeSite(s, siteTypes()); s.siteType = s.site && s.site.sure ? s.site.id : null; s.siteTypes = Object.fromEntries(Object.entries(S.SITES).map(([k, x]) => [k, x.label])); }
  return s;
}

// ---------- Suivi des sites scannés : dernier audit par site + statut commercial (output/suivi.json) ----------
const SUIVI = path.join(OUTPUT, 'suivi.json');
const SUIVI_ST = ['À qualifier', 'À contacter', 'Mail envoyé', 'Relancé', 'RDV pris', 'Proposition envoyée', 'Gagné', 'Perdu', 'Sans suite'];
// Premier lancement : sites de départ (config/suivi.seed.json), tant que output/suivi.json n'existe pas
const SUIVI_SEED = path.join(ROOT, 'config', 'suivi.seed.json');
const readSuivi = () => {
  for (const f of [SUIVI, SUIVI_SEED]) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { /* suivant */ } }
  return {};
};
// Scans en cours ou en file par site (v0.37.7) : affichés dans le suivi
function activeScans() {
  const act = new Map();
  [...jobs.values()].filter((j) => j.kind === 'scan' && !j.done && j.url).forEach((j) => {
    const h = siteKey(j.url); if (h) act.set(h, { state: j.queued ? 'En file' : 'En cours', job: j.id, alert: !!j.alert });
    ((j.queue || {}).rest || []).forEach((u) => { const k = siteKey(u); if (k && !act.has(k)) act.set(k, { state: 'En file', job: j.id, alert: false }); });
  });
  return act;
}
// v0.37.22 : informations du site saisies ou importées (CSV) : contact, typologie, secteur, contexte
const metaOf = (f) => ({ contact: f.contactName || f.contactEmail ? { name: f.contactName || '', email: f.contactEmail || '' } : null, typologie: f.typologie || '', secteur: f.secteur || '', contexte: f.contexte || '' });
// Lecture d'un CSV de sites (séparateur ; , ou tabulation, guillemets) : url obligatoire ; typologie, secteur, contexte, contact_nom, contact_email, client facultatifs
function parseSitesCsv(text) {
  const raw = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!raw.length) return { rows: [], errors: ['Fichier vide'] };
  const sep = [';', '\t', ','].map((c) => [c, (raw[0].match(new RegExp(c === '\t' ? '\t' : `\\${c}`, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const cells = (l) => { const out = []; let cur = ''; let q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === sep) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  const norm = (h) => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const ALIAS = { url: 'url', site: 'url', adresse: 'url', domaine: 'url', typologie: 'typologie', type: 'typologie', type_de_site: 'typologie', secteur: 'secteur', contexte: 'contexte', notes: 'contexte', contact_nom: 'contactName', nom_du_contact: 'contactName', contact: 'contactName', nom: 'contactName', contact_email: 'contactEmail', email: 'contactEmail', e_mail: 'contactEmail', mail: 'contactEmail', client: 'client', groupe: 'client' };
  let head = cells(raw[0]).map((h) => ALIAS[norm(h)] || null); let start = 1;
  if (!head.includes('url')) { head = ['url', 'typologie', 'secteur', 'contexte', 'contactName', 'contactEmail', 'client']; start = 0; } // pas d'en-tête : ordre du modèle
  const TYPO = [['e-commerce', /commerce|boutique|shop/i], ['lead gen', /lead|devis|souscri|formulaire/i], ['réservation', /reserv|booking|billet/i], ['contenu / média', /contenu|media|editorial|marque/i], ['institutionnel / B2B', /institu|b2b|corporate/i]];
  const rows = []; const errors = [];
  raw.slice(start).forEach((l, i) => {
    const c = cells(l); const o = {}; head.forEach((k, j) => { if (k && c[j]) o[k] = c[j].slice(0, k === 'contexte' ? 500 : 120); });
    if (!o.url) { errors.push(`Ligne ${i + start + 1} : adresse manquante`); return; }
    let u; try { u = new URL(/^https?:\/\//i.test(o.url) ? o.url : `https://${o.url}`); } catch (_) { errors.push(`Ligne ${i + start + 1} : adresse invalide (${o.url})`); return; }
    if (!/\./.test(u.hostname)) { errors.push(`Ligne ${i + start + 1} : adresse invalide (${o.url})`); return; }
    if (o.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.contactEmail)) { errors.push(`Ligne ${i + start + 1} : e-mail ignoré (${o.contactEmail})`); delete o.contactEmail; }
    if (o.typologie) { const t = TYPO.find(([, re]) => re.test(o.typologie)); if (t) o.typologie = t[0]; }
    rows.push({ ...o, u });
  });
  return { rows, errors };
}

function suiviRows() {
  const follow = readSuivi();
  const profile = fresh('../core/profile').load();
  const byHost = new Map();
  listCaptures().filter((c) => !c.broken && c.host && !/^(localhost|127\.)/.test(c.host)).forEach((c) => { (byHost.get(c.host) || byHost.set(c.host, []).get(c.host)).push(c); });
  // Sites ajoutés au suivi sans audit encore : ligne « À scanner »
  const pending = Object.entries(follow).filter(([h, f]) => f.url && !byHost.has(h)).map(([h, f]) => ({
    host: h, url: f.url, scans: 0, lastAt: f.addedAt || f.updatedAt || null, capture: null, scan: 'À scanner', scanNote: '', pages: f.pages || '', client: f.client || '',
    follow: { status: f.status || 'À qualifier', note: f.note || '', updatedAt: f.updatedAt || null },
    ...metaOf(f),
  }));
  return [...pending, ...[...byHost.entries()].map(([h, caps]) => {
    const last = caps[0]; // listCaptures est trié du plus récent au plus ancien
    const lastOk = caps.find((c) => c.valid) || null;
    const f = follow[h] || {};
    const base = { host: h, url: (follow[h] || {}).url || last.url, scans: caps.length, lastAt: last.capturedAt, capture: (lastOk || last).id, follow: { status: f.status || 'À qualifier', note: f.note || '', updatedAt: f.updatedAt || null }, ...metaOf(f), client: f.client || '' };
    const s = readSummary(last.id);
    const scen = (s && s.scenarios) || {};
    const pages = Math.max(0, ...Object.values(scen).map((x) => (x.pages || []).length));
    // Pages du dernier scan (hors page de départ) : reprises telles quelles au « Relancer »
    const h0 = (() => { try { return new URL(base.url).hostname; } catch (_) { return ''; } })(); const p0 = (() => { try { return new URL(base.url).pathname.replace(/\/+$/, ''); } catch (_) { return ''; } })();
    base.pages = [...new Set(Object.values(scen).flatMap((x) => x.pages || []).map((u) => { try { const x = new URL(u); if (x.hostname !== h0) return (x.origin + x.pathname).replace(/\/+$/, '') || x.origin; const p = x.pathname.replace(/\/+$/, ''); return p && p !== p0 ? x.pathname : ''; } catch (_) { return ''; } }))].filter(Boolean).join(',');
    // État du scan : scénarios contrôlés à la capture (scenarioChecks) ; captures plus anciennes : acceptation seulement
    const SCN = { preconsent: 'Sans choix', refuse: 'Refus', accept: 'Acceptation' };
    const sc = Object.entries((s && s.scenarioChecks) || {}).filter(([, c]) => c.status !== 'ok');
    const scKo = sc.filter(([, c]) => c.status === 'ko');
    base.scan = !last.valid ? 'Bloqué' : scKo.length || (s && s.measurement && s.measurement.acceptApplied === false) || (s && (s.importWarnings || []).length) ? 'Partiel' : sc.length ? 'À vérifier' : 'Analysé';
    base.scanNote = !last.valid ? (Object.values(scen).map((x) => x.protection).find(Boolean) ? `Protection ${Object.values(scen).map((x) => x.protection).find(Boolean)}` : 'Site inaccessible')
      : sc.length ? sc.map(([k, c]) => `${SCN[k] || k} : ${c.reasons[0]}`).join(' · ')
      : base.scan === 'Partiel' ? 'Acceptation non appliquée' : pages <= 1 && last.source !== 'extension' ? 'Page d\'accueil seule' : '';
    // v0.37.18 : version d'analyse du scan suivi, et version du rapport envoyé au prospect
    { const V = VERSIONS(); const sc0 = base.capture === last.id ? s : readSummary(base.capture); base.analyzedWith = (sc0 && sc0.trackmapVersion) || null; base.stale = !!sc0 && vOlder(base.analyzedWith, V.analysis); if (f.sentVersion) base.sent = { version: f.sentVersion, at: f.sentAt || null, outdated: vOlder(f.sentVersion, V.report) }; }
    if (!lastOk) return base;
    try { const so = lastOk.id === last.id ? s : readSummary(lastOk.id); return { ...base, ...prospectReviewed(so, profile, lastOk.id) }; } catch (e) { return { ...base, error: e.message }; }
  }).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)))].map((r) => ({ ...r, running: activeScans().get(r.host) || null }));
}
const siteKey = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch (_) { return null; } };
// v0.37.18 : versions minimales (config/versions.json, mis à jour par chaque patch) : analyse à refaire si le scan a été analysé avant « analysis » ;
// rapport envoyé avant « report » = corrigé depuis
const VERSIONS = () => { let v = {}; try { v = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'versions.json'), 'utf8')); } catch (_) { /* aucune exigence */ } try { v.current = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch (_) { /* version inconnue */ } return v; };
// v0.37.21 : relecture avant envoi, enregistrée dans captures/<id>/review.json (écartés, mail retouché, validation)
// v0.37.38 (B22) : journal des validations, pour mesurer le critère de sortie de la phase 1
// (10 audits d'affilée envoyés sans correction manuelle du mail). Données locales : output/ n'est jamais versionné.
const VLOG = path.join(OUTPUT, 'validations.jsonl');
const readVlog = () => { try { return fs.readFileSync(VLOG, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return []; } };
const median = (a) => { const v = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); if (!v.length) return null; const k = Math.floor(v.length / 2); return v.length % 2 ? v[k] : Math.round((v[k - 1] + v[k]) / 2); };
function vlogSummary() {
  const last = new Map(); readVlog().forEach((e) => last.set(e.capture, e)); // une validation par audit : la dernière compte
  const list = [...last.values()].sort((a, b) => String(a.validatedAt).localeCompare(String(b.validatedAt)));
  let streak = 0; for (let i = list.length - 1; i >= 0 && !list[i].corrected; i -= 1) streak += 1;
  return { target: 10, streak, total: list.length, corrected: list.filter((e) => e.corrected).length,
    medianReviewMin: median(list.map((e) => e.reviewMin)), medianScanMin: median(list.map((e) => e.scanToValidationMin)),
    recent: list.slice(-10).reverse() };
}
const readReview = (id) => { try { return JSON.parse(fs.readFileSync(path.join(CAPTURES, id, 'review.json'), 'utf8')); } catch (_) { return null; } };
const prospectReviewed = (s, profile, id) => {
  const rv = id ? readReview(id) : null; const pr = fresh('../core/prospect').prospectOf(s, profile, rv);
  if (rv && rv.mail && pr.email) pr.email = { ...pr.email, subject: rv.mail.subject, body: rv.mail.body, edited: true };
  // v0.37.22 : contact du suivi : prénom dans la formule d'appel (mail proposé seulement), adresse pour l'envoi
  else if (pr.email) { const f = readSuivi()[siteKey(s.url)] || {}; const prenom = String(f.contactName || '').trim().split(/\s+/)[0]; if (prenom) pr.email = { ...pr.email, body: String(pr.email.body).replace(/^Bonjour,/, `Bonjour ${prenom},`) }; }
  if (pr.email) { const f = readSuivi()[siteKey(s.url)] || {}; if (f.contactEmail) pr.email = { ...pr.email, to: f.contactEmail, toName: f.contactName || '' }; }
  return pr;
};
const vOlder = (a, b) => { if (!b) return false; const p = (x) => String(x || '0').split('.').map((n) => parseInt(n, 10) || 0); const A = p(a); const B = p(b); for (let i = 0; i < Math.max(A.length, B.length); i++) { if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) < (B[i] || 0); } return false; };

function listCaptures() {
  return fs.readdirSync(CAPTURES, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const s = readSummary(d.name);
      if (!s) return { id: d.name, broken: true };
      const scen = s.scenarios || {};
      const cmp = Object.values(scen).map((x) => x.cmp).find(Boolean) || (s.cmp && s.cmp.name ? (s.cmp.identified === false ? 'maison' : s.cmp.name) : null);
      return {
        id: d.name,
        url: s.url,
        host: (() => { try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch (_) { return d.name; } })(),
        capturedAt: s.capturedAt || (fs.statSync(path.join(CAPTURES, d.name)).mtime.toISOString()),
        score: s.measurement && s.measurement.combo ? s.measurement.combo.score : null,
        valid: s.valid !== false,
        source: s.source || 'scan',
        cmp,
      };
    })
    .sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt)));
}

// ---------- HTTP ----------
function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req, limit = 80 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('Fichier trop volumineux')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const p = u.pathname;
  try {
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(ROOT, 'ui', 'index.html')));
    }

    if (req.method === 'GET' && p === '/decisions.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(ROOT, 'core', 'decisions.js')));
    }
    if (req.method === 'GET' && p === '/objectives.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(ROOT, 'core', 'objectives.js')));
    }
    if (req.method === 'GET' && p === '/loss.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(ROOT, 'core', 'loss.js')));
    }
    if (req.method === 'GET' && p === '/snippets.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      // properties.js servi avec snippets.js : le navigateur a le même dictionnaire que l'export Excel
      return res.end(fs.readFileSync(path.join(ROOT, 'core', 'properties.js')) + '\n' + fs.readFileSync(path.join(ROOT, 'core', 'snippets.js')));
    }

    if (req.method === 'GET' && p === '/api/sources') return json(res, 200, JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'sources.json'), 'utf8')));
    if (req.method === 'GET' && p === '/api/version') return json(res, 200, { version: require('../package.json').version });
    if (req.method === 'GET' && p === '/api/captures') return json(res, 200, listCaptures());

    let m = p.match(/^\/api\/captures\/([^/]+)$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const s = id && readSummary(id);
      // Captures antérieures au calcul unique : perte recalculée (avec le recalage éventuel) à la lecture
      if (s && s.measurement && s.measurement.loss && s.measurement.loss.model) {
        delete require.cache[require.resolve('../core/loss')];
        const cf = path.join(CAPTURES, id, 'calibration.json');
        require('../core/loss').applyToSummary(s, fs.existsSync(cf) ? JSON.parse(fs.readFileSync(cf, 'utf8')) : null, require('../core/benchmarks'));
      }
      return s ? json(res, 200, { id, ...s, trackmapStale: vOlder(s.trackmapVersion, VERSIONS().analysis) }) : json(res, 404, { error: 'Capture introuvable' });
    }

    if (req.method === 'GET' && p === '/api/benchmarks') {
      delete require.cache[require.resolve('../core/benchmarks')];
      return json(res, 200, require('../core/benchmarks'));
    }

    // Recalage de la perte avec les chiffres du client (fichier à part : survit à la ré-analyse)
    m = p.match(/^\/api\/captures\/([^/]+)\/calibration$/);
    if (m) {
      const id = safeId(decodeURIComponent(m[1]));
      if (!id || !readSummary(id)) return json(res, 404, { error: `Capture « ${id || m[1]} » introuvable dans ${CAPTURES}. Le serveur a sans doute été relancé depuis un autre dossier TrackMap (nouvelle version décompressée à part ?) : recharge la page, et copie le dossier captures de l'ancienne version si besoin.` });
      const f = path.join(CAPTURES, id, 'calibration.json');
      if (req.method === 'GET') return json(res, 200, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
      if (req.method === 'POST') {
        const b = JSON.parse(await readBody(req) || '{}');
        const LOSS = require('../core/loss');
        const bad = ['refusPct', 'safariPct', 'bloqueursPct'].filter((k) => b[k] !== '' && b[k] != null && (Number.isNaN(Number(b[k])) || Number(b[k]) < 0 || Number(b[k]) > 100));
        if (bad.length) return json(res, 400, { error: `Valeur hors 0–100 : ${bad.join(', ')}` });
        const cal = LOSS.inputsFrom({ ...b, recaleLe: new Date().toISOString() });
        // Source de vérité : calibration.json (survit à la ré-analyse) + summary.json réécrit avec la perte recalculée
        if (cal) fs.writeFileSync(f, JSON.stringify(cal, null, 2)); else if (fs.existsSync(f)) fs.unlinkSync(f);
        const s = readSummary(id);
        delete require.cache[require.resolve('../core/benchmarks')];
        LOSS.applyToSummary(s, cal, require('../core/benchmarks'));
        { const { conversionJourney, conversionJourneys, site, siteType, siteTypes: _t, ...own } = s; fs.writeFileSync(path.join(CAPTURES, id, 'summary.json'), JSON.stringify(own, null, 2)); } // sans ce que readSummary ajoute à la lecture
        return json(res, 200, cal || {});
      }
    }

    // v0.37.21 : écran « Valider avant envoi » : lecture (tout ce qui peut être écarté, état du scan, mail) et enregistrement
    m = p.match(/^\/api\/captures\/([^/]+)\/review$/);
    if (m && (req.method === 'GET' || req.method === 'POST')) {
      const id = safeId(decodeURIComponent(m[1])); const s = id && readSummary(id);
      if (!s || !s.measurement) return json(res, 404, { error: 'Capture introuvable ou inexploitable' });
      const file = path.join(CAPTURES, id, 'review.json');
      // B22 : première ouverture de la relecture, pour mesurer le temps de relecture
      if (req.method === 'GET' && !(readReview(id) || {}).openedAt) { try { fs.writeFileSync(file, JSON.stringify({ ...(readReview(id) || {}), openedAt: new Date().toISOString() }, null, 2)); } catch (_) { /* lecture seule */ } }
      if (req.method === 'POST') {
        const b = JSON.parse(await readBody(req) || '{}'); const cur = readReview(id) || {};
        const ids = (x) => (Array.isArray(x) ? x.map((v) => String(v).slice(0, 120)).slice(0, 200) : []);
        const next = { ...cur, excludedFindings: ids(b.excludedFindings), excludedAttention: ids(b.excludedAttention), excludedRecos: ids(b.excludedRecos), mail: b.mail && typeof b.mail === 'object' ? { subject: String(b.mail.subject || '').slice(0, 300), body: String(b.mail.body || '').slice(0, 8000) } : null, updatedAt: new Date().toISOString() };
        if (b.validate === true) {
          next.validatedAt = new Date().toISOString(); next.validatedVersion = VERSIONS().current || null; next.validatedWithWarning = !!b.ack;
          // B22 : une ligne par validation. « Corrigé » = mail retouché à la main ou constat retiré
          const mins = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)) : null);
          const entry = { validatedAt: next.validatedAt, capture: id, site: siteKey(s.url), version: next.validatedVersion, mailEdited: !!next.mail, excludedFindings: next.excludedFindings.length, excludedAttention: next.excludedAttention.length, excludedRecos: next.excludedRecos.length, withWarning: next.validatedWithWarning, reviewMin: mins(cur.openedAt, next.validatedAt), scanToValidationMin: mins(s.capturedAt, next.validatedAt) };
          entry.corrected = entry.mailEdited || entry.excludedFindings > 0;
          try { fs.mkdirSync(OUTPUT, { recursive: true }); fs.appendFileSync(VLOG, `${JSON.stringify(entry)}\n`); } catch (_) { /* journal facultatif */ }
          const h = siteKey(s.url); if (h) { const all = readSuivi(); const f = all[h] || {}; f.sentVersion = next.validatedVersion; f.sentAt = next.validatedAt; f.sentCapture = id; f.updatedAt = next.validatedAt; all[h] = f; fs.writeFileSync(SUIVI, JSON.stringify(all, null, 2)); }
        }
        fs.writeFileSync(file, JSON.stringify(next, null, 2));
      }
      const R = fresh('../core/report'); const PR = fresh('../core/prospect'); const P = fresh('../core/profile').load();
      const rv = readReview(id); const full = R.buildReport(s, P); const shown = R.applyReview(R.buildReport(s, P), rv, P);
      const LBL = { preconsent: 'Sans choix', refuse: 'Après refus', accept: 'Après acceptation' };
      const bad = Object.entries(s.scenarioChecks || {}).filter(([, c]) => c.status !== 'ok');
      const reasons = s.valid === false ? [].concat(s.invalidReason || 'Capture inexploitable') : bad.flatMap(([k, c]) => (c.reasons || []).map((x) => `${LBL[k] || k} : ${x}`)).concat((s.importWarnings || []).map(String));
      const ko = s.valid === false || bad.some(([, c]) => c.status === 'ko') || (s.measurement && s.measurement.acceptApplied === false);
      const email0 = rv && rv.mail ? { ...PR.emailFor(shown, P), subject: rv.mail.subject, body: rv.mail.body, edited: true } : PR.emailFor(shown, P);
      // v0.37.22 : prénom du contact dans la formule d'appel du mail proposé, adresse du contact pour l'envoi
      const fc = readSuivi()[siteKey(s.url)] || {}; const prenom = String(fc.contactName || '').trim().split(/\s+/)[0];
      const email = { ...email0, ...(!email0.edited && prenom ? { body: String(email0.body).replace(/^Bonjour,/, `Bonjour ${prenom},`) } : {}), ...(fc.contactEmail ? { to: fc.contactEmail, toName: fc.contactName || '' } : {}) };
      const f0 = readSuivi()[siteKey(s.url)] || {}; const V = VERSIONS();
      return json(res, 200, {
        id, url: s.url, domain: full.domain, capturedAt: s.capturedAt, review: rv,
        quality: { status: ko ? 'ko' : reasons.length ? 'warn' : 'ok', reasons },
        findings: (full.findings || []).map((f) => ({ id: f.id, label: f.label, level: f.level, detail: f.detail || null })),
        top: PR.topFindings(shown).map((f) => f.id),
        attention: (full.attention || []).map((a) => ({ key: R.reviewKey(`${a.tool}|${a.what}`), tool: a.tool, what: a.what, why: a.why || '', level: a.level })),
        recos: (full.recos || []).map((x) => ({ key: R.reviewKey(x.action), p: x.p, axis: x.axis, action: x.action })),
        email, sent: f0.sentVersion ? { version: f0.sentVersion, at: f0.sentAt || null, outdated: vOlder(f0.sentVersion, V.report) } : null,
      });
    }

    // Rapport client d'avant-vente (format Macif / Yelloh) : page HTML modifiable, export PDF par le navigateur
    m = p.match(/^\/api\/captures\/([^/]+)\/report$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const s = id && readSummary(id);
      if (!s || !s.measurement) return json(res, 404, { error: 'Capture introuvable ou inexploitable' });
      const R = fresh('../core/report');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const P0 = fresh('../core/profile').load();
      return res.end(R.renderReport(R.applyReview(R.buildReport(s, P0), readReview(id), P0)));
    }

    // v0.37.47 : plusieurs rapports à la fois (cochés dans le suivi) : un PDF, ou un .zip au-delà
    if (req.method === 'POST' && p === '/api/reports/pdf') {
      const b = JSON.parse(await readBody(req) || '{}'); const ids = [...new Set((Array.isArray(b.captures) ? b.captures : []).map(String))];
      if (!ids.length) return json(res, 400, { error: 'Aucun rapport coché' });
      if (ids.length > 20) return json(res, 400, { error: '20 rapports à la fois au maximum' });
      const R = fresh('../core/report'); const P0 = fresh('../core/profile').load(); const jobsPdf = []; const skipped = [];
      ids.forEach((x) => {
        const id = safeId(x); const s = id && readSummary(id);
        if (!s || !s.measurement || s.valid === false) { skipped.push(s ? siteKey(s.url) : x); return; }
        const base = `rapport-${siteKey(s.url)}-${String(s.capturedAt || '').slice(0, 10)}`.replace(/[^\w.-]/g, '_');
        const n = jobsPdf.filter((y) => y.base === base).length;
        jobsPdf.push({ base, name: `${base}${n ? `-${n + 1}` : ''}.pdf`, html: R.renderReport(R.applyReview(R.buildReport(s, P0), readReview(id), P0)) });
      });
      if (!jobsPdf.length) return json(res, 400, { error: 'Aucun des audits cochés ne permet de produire un rapport (scan bloqué ou incomplet)' });
      const pdfs = await require('../core/pdf').htmlToPdf(jobsPdf.map((x) => x.html), { court: b.court === true });
      const one = pdfs.length === 1; const data = one ? pdfs[0] : require('../core/zip').zip(jobsPdf.map((x, i) => ({ name: x.name, data: pdfs[i] })));
      const name = one ? jobsPdf[0].name : `rapports-${new Date().toISOString().slice(0, 10)}.zip`;
      res.writeHead(200, { 'Content-Type': one ? 'application/pdf' : 'application/zip', 'Content-Length': data.length, 'Content-Disposition': `attachment; filename="${name}"`, 'X-Skipped': encodeURIComponent(skipped.join(', ')) });
      return res.end(data);
    }

    if (req.method === 'GET' && p === '/api/validations') return json(res, 200, vlogSummary());
    if (req.method === 'GET' && p === '/api/suivi') return json(res, 200, { statuses: SUIVI_ST, rows: suiviRows() });
    if (req.method === 'GET' && p === '/api/suivi/csv') {
      const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      const head = ['Site', 'Dernier scan', 'Scans', 'État du scan', 'Potentiel', 'Score', 'Partenaires publicitaires', 'CMP', 'Constats principaux', 'Offres concernées', 'Statut commercial', 'Note', 'Objet du mail', 'Mail'];
      const lines = suiviRows().map((x) => [x.host, String(x.lastAt || '').slice(0, 10), x.scans, [x.scan, x.scanNote].filter(Boolean).join(' : '), x.potential || '', x.score ?? '', (x.adsTools || []).join(', '), x.cmp || '', (x.top || []).join(' | '), (x.offers || []).join(' | '), x.follow.status, x.follow.note, x.email ? x.email.subject : '', x.email ? x.email.body : ''].map(q).join(';'));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="suivi-des-sites.csv"' });
      return res.end('\uFEFF' + [head.map(q).join(';'), ...lines].join('\r\n'));
    }
// Regroupement (v0.37.1) : les adresses d'un même domaine (sous-domaines, pages) forment UN site, scanné en un seul parcours.
// Départ = adresse www ou racine du domaine si elle est dans la liste, sinon la première ; les autres deviennent ses pages (adresses complètes).
const regDomain = (h) => { const p = String(h || '').toLowerCase().replace(/^www\./, '').split('.'); return p.slice(/\.(co|com|gouv|org|net)\.[a-z]{2}$/.test(h) ? -3 : -2).join('.'); };
const groupSites = (list) => {
  const groups = new Map();
  list.forEach((u) => { const d = regDomain(u.hostname); (groups.get(d) || groups.set(d, []).get(d)).push(u); });
  return [...groups.entries()].map(([d, us]) => {
    const norm = (u) => (u.origin + u.pathname).replace(/\/+$/, '') + u.search;
    const uniq = []; const seen = new Set(); us.forEach((u) => { const k = norm(u); if (!seen.has(k)) { seen.add(k); uniq.push(u); } });
    const start = uniq.find((u) => /^(www\.)?/.test(u.hostname) && u.hostname.replace(/^www\./, '') === d && u.pathname.replace(/\/+$/, '') === '') || uniq.find((u) => u.hostname.replace(/^www\./, '') === d) || uniq[0];
    return { domain: d, start, pages: uniq.filter((u) => u !== start).map((u) => u.href) };
  });
};
    // Ajout de sites au suivi (avant tout scan) : une adresse par ligne
    // v0.37.22 : import d'une liste de sites (CSV) : un domaine = un site ; contact, typologie, secteur, contexte enregistrés dans le suivi
    if (req.method === 'GET' && p === '/api/suivi/modele.csv') {
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="trackmap-sites-modele.csv"' });
      return res.end('﻿url;typologie;secteur;contexte;contact_nom;contact_email;client\nhttps://www.exemple.fr;e-commerce;Cosmétique;Campagnes Meta et Google Ads;Camille Martin;camille.martin@exemple.fr;\n');
    }
    if (req.method === 'POST' && p === '/api/suivi/import') {
      const body = JSON.parse(await readBody(req) || '{}');
      const { rows, errors } = parseSitesCsv(body.csv);
      if (!rows.length) return json(res, 400, { error: errors[0] || 'Aucune ligne exploitable' });
      const all = readSuivi(); const added = []; const updated = [];
      const byKey = new Map(); rows.forEach((r) => { const k = siteKey(r.u.href); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(r); });
      byKey.forEach((list, h) => {
        const g = groupSites(list.map((r) => r.u))[0] || { start: list[0].u, pages: [] }; const cur = all[h] || {}; const first = Object.assign({}, ...list);
        const pages = [...new Set([...String(cur.pages || '').split(',').filter(Boolean), ...(g.pages || [])])].slice(0, 12).join(',');
        (all[h] ? updated : added).push(h);
        all[h] = { ...cur, url: cur.url || g.start.href, ...(pages ? { pages } : {}), ...['typologie', 'secteur', 'contexte', 'contactName', 'contactEmail', 'client'].reduce((o, k) => (first[k] ? { ...o, [k]: first[k] } : o), {}), addedAt: cur.addedAt || new Date().toISOString(), status: cur.status || 'À qualifier' };
      });
      fs.writeFileSync(SUIVI, JSON.stringify(all, null, 2));
      return json(res, 200, { ok: true, added, updated, errors });
    }
    if (req.method === 'POST' && p === '/api/suivi/add') {
      const body = JSON.parse(await readBody(req) || '{}');
      const all = readSuivi(); const added = []; const bad = []; const parsed = [];
      String(body.urls || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).forEach((x) => {
        let u; try { u = new URL(/^https?:\/\//i.test(x) ? x : `https://${x}`); } catch (_) { bad.push(x); return; }
        if (!/^https?:$/.test(u.protocol) || !/\./.test(u.hostname)) { bad.push(x); return; }
        parsed.push(u);
      });
      groupSites(parsed).forEach((g) => {
        const h = siteKey(g.start.href); const cur = all[h] || {};
        const pages = [...new Set([...String(cur.pages || '').split(',').filter(Boolean), ...g.pages])].slice(0, 12).join(',');
        all[h] = { ...cur, url: cur.url || g.start.href, ...(pages ? { pages } : {}), ...(String(body.client || '').trim() ? { client: String(body.client).trim().slice(0, 80) } : {}), addedAt: cur.addedAt || new Date().toISOString(), status: cur.status || 'À qualifier' }; added.push(h);
      });
      if (bad.length) return json(res, 400, { error: `Adresse(s) invalide(s) : ${bad.slice(0, 5).join(', ')}` });
      if (!added.length) return json(res, 400, { error: 'Colle au moins une adresse de site' });
      fs.writeFileSync(SUIVI, JSON.stringify(all, null, 2));
      return json(res, 200, { ok: true, added });
    }
    // Retrait d'un site pas encore scanné (un site scanné reste visible tant que ses audits existent)
    m = p.match(/^\/api\/suivi\/([^/]+)\/remove$/);
    if (req.method === 'POST' && m) {
      const h = decodeURIComponent(m[1]).toLowerCase(); const all = readSuivi();
      if (listCaptures().some((c) => c.host === h)) return json(res, 400, { error: 'Ce site a des audits : supprime-les d\'abord pour le retirer du suivi' });
      delete all[h]; fs.writeFileSync(SUIVI, JSON.stringify(all, null, 2));
      return json(res, 200, { ok: true });
    }
    m = p.match(/^\/api\/suivi\/([^/]+)$/);
    if (req.method === 'POST' && m) {
      const h = decodeURIComponent(m[1]).toLowerCase();
      if (!/^[a-z0-9.-]{1,253}$/.test(h)) return json(res, 400, { error: 'Site invalide' });
      const body = JSON.parse(await readBody(req) || '{}');
      const all = readSuivi(); const cur = all[h] || {};
      if (body.status != null) { if (!SUIVI_ST.includes(body.status)) return json(res, 400, { error: 'Statut inconnu' }); cur.status = body.status; }
      if (body.note != null) cur.note = String(body.note).slice(0, 500);
      if (body.client != null) cur.client = String(body.client).trim().slice(0, 80);
      // v0.37.18 : rapport envoyé au prospect : version de l'outil notée, pour savoir s'il a été corrigé depuis
      if (body.sent === true) { cur.sentVersion = VERSIONS().current || null; cur.sentAt = new Date().toISOString(); cur.sentCapture = body.capture ? String(body.capture).slice(0, 200) : null; }
      if (body.sent === false) { delete cur.sentVersion; delete cur.sentAt; delete cur.sentCapture; }
      cur.updatedAt = new Date().toISOString(); all[h] = cur;
      fs.writeFileSync(SUIVI, JSON.stringify(all, null, 2));
      return json(res, 200, { ok: true, follow: cur });
    }

    // Suppression d'audits (v0.34.1) : dossiers déplacés dans output/corbeille/, récupérables à la main (rien n'est effacé)
    const toBin = (id) => { const bin = path.join(OUTPUT, 'corbeille'); fs.mkdirSync(bin, { recursive: true }); const dest = path.join(bin, fs.existsSync(path.join(bin, id)) ? `${id}_${Date.now()}` : id); fs.renameSync(path.join(CAPTURES, id), dest); return dest; };
    m = p.match(/^\/api\/captures\/([^/]+)\/(delete|prune)$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      if (!id || !fs.existsSync(path.join(CAPTURES, id))) return json(res, 404, { error: 'Audit introuvable' });
      if (m[2] === 'delete') { toBin(id); return json(res, 200, { ok: true, moved: 1 }); }
      // Audits plus anciens du même site (celui affiché est gardé)
      const all = listCaptures(); const me = all.find((c) => c.id === id);
      if (!me || me.broken) return json(res, 400, { error: 'Audit illisible' });
      const old = all.filter((c) => !c.broken && c.host === me.host && c.id !== id && String(c.capturedAt) < String(me.capturedAt));
      old.forEach((c) => toBin(c.id));
      return json(res, 200, { ok: true, moved: old.length });
    }

    // Fiche de préparation CRO (v0.36, usage interne) et fichiers du dossier UX de l'audit
    m = p.match(/^\/api\/captures\/([^/]+)\/cro$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1])); const s = id && readSummary(id);
      if (!s) return json(res, 404, { error: 'Audit introuvable' });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fresh('../core/croprep').renderPrep(s, id));
    }
    m = p.match(/^\/api\/captures\/([^/]+)\/ux\/([\w.-]+\.(jpg|html|json|txt))$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1])); const f = id && path.join(CAPTURES, id, 'ux', m[2]);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Fichier introuvable' });
      // HTML capturé servi en texte brut : jamais exécuté dans l'interface
      res.writeHead(200, { 'Content-Type': m[3] === 'jpg' ? 'image/jpeg' : m[3] === 'json' ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return fs.createReadStream(f).pipe(res);
    }

    // Prospection d'un audit : constats, score, offres de l'agence, mail d'approche
    m = p.match(/^\/api\/captures\/([^/]+)\/prospect$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const s = id && readSummary(id);
      if (!s || !s.measurement) return json(res, 404, { error: 'Capture introuvable ou inexploitable' });
      return json(res, 200, prospectReviewed(s, fresh('../core/profile').load(), id));
    }

    // Profil agence (marque blanche) : nom, signature, angle du rapport, offres
    if (p === '/api/profile') {
      // v0.33 : un consultant ne modifie que l'identité (nom, signature, angle) ; offres et textes du mail réservés à l'administrateur.
      // Sans connexion (TRACKMAP_AUTH=off), req.user est absent : usage local seul, tous les droits.
      const PR = fresh('../core/profile');
      const canEditOffers = !req.user || req.user.role === 'admin';
      if (req.method === 'GET') return json(res, 200, { ...PR.load(), findings: PR.FINDINGS, canEditOffers });
      if (req.method === 'POST') {
        let b = JSON.parse(await readBody(req) || '{}');
        if (!canEditOffers) {
          if (b.reset) return json(res, 403, { error: 'Réservé aux administrateurs' });
          const cur = PR.load();
          b = { name: b.name, signature: b.signature, angle: b.angle, email: cur.email, offers: cur.offers };
        }
        if (b.reset) return json(res, 200, { ...PR.reset(), findings: PR.FINDINGS, canEditOffers });
        const errs = PR.validate(b);
        if (errs.length) return json(res, 400, { error: errs.join(' · ') });
        return json(res, 200, { ...PR.save(b), findings: PR.FINDINGS, canEditOffers });
      }
    }

    // Audits en lot
    if (p === '/api/batches' && req.method === 'GET') {
      const list = fs.readdirSync(BATCHES).filter((f) => f.endsWith('.json')).map((f) => readBatch(f.replace(/\.json$/, ''))).filter(Boolean)
        .map((b) => ({ id: b.id, name: b.name, createdAt: b.createdAt, status: b.status, total: b.items.length, done: b.items.filter((x) => !['pending', 'running'].includes(x.status)).length }))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return json(res, 200, list);
    }
    if (p === '/api/batches' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req) || '{}');
      const seen = new Set(); const bad = [];
      const urls = String(body.urls || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
        try { const u = new URL(/^https?:\/\//i.test(x) ? x : `https://${x}`); if (!/^https?:$/.test(u.protocol) || !/\./.test(u.hostname)) throw new Error(); return `${u.protocol}//${u.hostname}/`; } catch (_) { bad.push(x); return null; }
      }).filter((x) => x && !seen.has(x) && seen.add(x));
      if (bad.length) return json(res, 400, { error: `Adresse(s) invalide(s) : ${bad.slice(0, 5).join(', ')}` });
      if (!urls.length) return json(res, 400, { error: 'Colle au moins une adresse de site' });
      if (urls.length > 50) return json(res, 400, { error: '50 sites maximum par lot' });
      const id = `lot_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
      const b = { id, name: String(body.name || '').trim().slice(0, 80) || `Lot du ${new Date().toLocaleDateString('fr-FR')}`, createdAt: new Date().toISOString(), status: 'queued', items: urls.map((url) => ({ url, status: 'pending' })) };
      saveBatch(b); batchQueue.push(id); nextBatch();
      return json(res, 200, { id });
    }
    m = p.match(/^\/api\/batches\/([\w-]+)(\/(stop|resume|csv))?$/);
    if (m) {
      const b = readBatch(m[1]);
      if (!b) return json(res, 404, { error: 'Lot introuvable' });
      if (req.method === 'POST' && m[3] === 'stop') { b.status = 'stopped'; saveBatch(b); return json(res, 200, { ok: true }); }
      if (req.method === 'POST' && m[3] === 'resume') { b.status = 'queued'; b.items.forEach((x) => { if (x.status === 'running') x.status = 'pending'; }); saveBatch(b); if (!batchQueue.includes(b.id) && batchRunning !== b.id) batchQueue.push(b.id); nextBatch(); return json(res, 200, { ok: true }); }
      const profile = fresh('../core/profile').load();
      const rows = b.items.map((it) => batchRow(it, profile));
      const ranked = [...rows].sort((x, y) => (y.score || -1) - (x.score || -1) || ((y.adsTools || []).length - (x.adsTools || []).length));
      if (req.method === 'GET' && m[3] === 'csv') {
        const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
        const head = ['Site', 'Statut', 'Potentiel', 'Score', 'Partenaires publicitaires', 'CMP', 'Constats principaux', 'Offres concernées', 'Objet du mail', 'Mail'];
        const lines = ranked.map((x) => [x.domain || x.url, x.status === 'done' ? 'Analysé' : x.error || x.status, x.potential || '', x.score ?? '', (x.adsTools || []).join(', '), x.cmp || '', (x.top || []).join(' | '), (x.offers || []).join(' | '), x.email ? x.email.subject : '', x.email ? x.email.body : ''].map(q).join(';'));
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${b.id}_prospection.csv"` });
        return res.end('\uFEFF' + [head.map(q).join(';'), ...lines].join('\r\n'));
      }
      if (req.method === 'GET' && !m[3]) return json(res, 200, { ...b, running: batchRunning === b.id, queued: batchQueue.includes(b.id), rows: ranked, profile: { name: profile.name, angle: profile.angle } });
    }

    // Conteneurs TMS de l'audit (v0.37.11) : récupérés depuis les adresses vues pendant le scan (fichiers publics) ou importés
    // (export GTM JSON, bibliothèque Adobe Launch / Tags, conteneur Commander Act). Stockés dans <audit>/containers/.
    m = p.match(/^\/api\/captures\/([^/]+)\/containers(?:\/(fetch|import|file\/([\w.-]+)))?$/);
    if (m) {
      const id = safeId(decodeURIComponent(m[1]));
      if (!id || !fs.existsSync(path.join(CAPTURES, id))) return json(res, 404, { error: 'Audit introuvable' });
      const dir = path.join(CAPTURES, id, 'containers'); const idx = path.join(dir, 'containers.json');
      const readIdx = () => { try { return JSON.parse(fs.readFileSync(idx, 'utf8')); } catch (_) { return { items: [] }; } };
      const analyse = async (file, text, meta) => {
        const item = { file, ...meta, size: Buffer.byteLength(text), at: new Date().toISOString() };
        try {
          const imp = await require('../core/containerImport').importContainer(text, file, { chromium: require('playwright').chromium });
          item.kind = imp.kind; item.data = imp.container || imp.launch || imp.commanderAct || null;
          item.name = imp.kind === 'gtm' ? (item.data && item.data.id) || file : imp.kind === 'launch' ? `Adobe Launch « ${(item.data && item.data.property) || '?'} »` : 'Commander Act';
        } catch (e) { item.error = e.message; item.name = file; }
        return item;
      };
      const save = (items) => { fs.mkdirSync(dir, { recursive: true }); const cur = readIdx(); const keep = cur.items.filter((x) => !items.some((y) => y.file === x.file)); fs.writeFileSync(idx, JSON.stringify({ items: [...keep, ...items] }, null, 2)); return readIdx(); };
      if (req.method === 'GET' && !m[2]) return json(res, 200, readIdx());
      if (req.method === 'GET' && m[3]) { const f = path.join(dir, m[3]); if (!fs.existsSync(f)) return json(res, 404, { error: 'Fichier introuvable' }); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${m[3]}"` }); return fs.createReadStream(f).pipe(res); }
      if (req.method === 'POST' && m[2] === 'fetch') {
        // Adresses des conteneurs dans les HAR du scan (le HAR garde les adresses, pas le contenu des fichiers)
        const urls = new Map();
        fs.readdirSync(path.join(CAPTURES, id)).filter((f) => f.endsWith('.har')).forEach((f) => {
          let har; try { har = JSON.parse(fs.readFileSync(path.join(CAPTURES, id, f), 'utf8')); } catch (_) { return; }
          ((har.log || {}).entries || []).forEach((e) => {
            const u = String((e.request || {}).url || ''); let x; try { x = new URL(u); } catch (_) { return; }
            const gtm = /\/gtm\.js$/.test(x.pathname) && /^GTM-[A-Z0-9]+$/.test(x.searchParams.get('id') || '');
            const launch = /(^|\/)launch-[\w-]+(\.min)?\.js$/.test(x.pathname) || (/adobedtm\.com$/.test(x.hostname) && /\.js$/.test(x.pathname) && !/\/(extensions|RC[\w]+)\//.test(x.pathname) && /launch|satellite/i.test(x.pathname));
            const ca = /(^|\/)tc_[\w-]+\.js$/.test(x.pathname);
            if (!gtm && !launch && !ca) return;
            const key = gtm ? `gtm-${x.searchParams.get('id')}` : x.pathname.split('/').pop();
            if (!urls.has(key)) urls.set(key, { url: gtm ? `${x.origin}${x.pathname}?id=${x.searchParams.get('id')}` : `${x.origin}${x.pathname}`, type: gtm ? 'gtm' : launch ? 'launch' : 'ca' });
          });
        });
        if (!urls.size) return json(res, 200, { ...readIdx(), note: 'Aucun conteneur GTM, Adobe Launch ou Commander Act repéré dans les pages scannées.' });
        const items = []; const errors = [];
        for (const [key, c] of [...urls.entries()].slice(0, 8)) {
          try {
            const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
            const r = await fetch(c.url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' } }).finally(() => clearTimeout(tm));
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const text = await r.text(); if (text.length > 15e6) throw new Error('fichier trop volumineux');
            const file = `${key.replace(/[^\w.-]/g, '_').replace(/\.js$/, '')}.js`;
            fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, file), text);
            items.push(await analyse(file, text, { source: 'scan', url: c.url, type: c.type }));
          } catch (e) { errors.push(`${c.url} : ${e.name === 'AbortError' ? 'délai dépassé' : e.message}`); }
        }
        return json(res, 200, { ...(items.length ? save(items) : readIdx()), errors });
      }
      if (req.method === 'POST' && m[2] === 'import') {
        const body = JSON.parse(await readBody(req) || '{}');
        const name = String(body.filename || 'conteneur').replace(/[^\w.-]/g, '_').slice(0, 80) || 'conteneur';
        if (!String(body.content || '').trim()) return json(res, 400, { error: 'Fichier vide' });
        fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), body.content);
        const item = await analyse(name, body.content, { source: 'import' });
        if (item.error) return json(res, 400, { error: item.error });
        return json(res, 200, save([item]));
      }
    }

    // Évolution entre deux audits d'un même site (v0.37.12) : ?with=<audit> ; par défaut l'audit précédent du même site
    m = p.match(/^\/api\/captures\/([^/]+)\/compare$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1])); const s = id && readSummary(id);
      if (!s || !s.measurement) return json(res, 404, { error: 'Audit introuvable ou inexploitable' });
      const all = listCaptures(); const me = all.find((c) => c.id === id);
      const others = all.filter((c) => !c.broken && c.valid && c.host === me.host && c.id !== id).map((c) => ({ id: c.id, capturedAt: c.capturedAt }));
      const w = safeId(String(u.searchParams.get('with') || '')) || (others.find((c) => String(c.capturedAt) < String(me.capturedAt)) || {}).id;
      if (!w) return json(res, 200, { others, diff: null });
      const o = readSummary(w); if (!o || !o.measurement) return json(res, 404, { error: 'Audit de comparaison introuvable' });
      const older = String(o.capturedAt) <= String(s.capturedAt);
      const diff = fresh('../core/compare').compareScans(older ? o : s, older ? s : o, fresh('../core/profile').load());
      return json(res, 200, { others, with: w, diff });
    }

    m = p.match(/^\/api\/captures\/([^/]+)\/download$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(CAPTURES, id, 'summary.json');
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Capture introuvable' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${id}_summary.json"` });
      return fs.createReadStream(f).pipe(res);
    }

    // v0.37.18 : ré-analyse de tous les scans suivis analysés avec une version antérieure, l'un après l'autre (sans recrawler)
    if (req.method === 'POST' && p === '/api/reanalyze-stale') {
      if ([...jobs.values()].some((j) => j.kind === 'reanalyze' && !j.done)) return json(res, 409, { error: 'Une ré-analyse est déjà en cours' });
      // v0.37.19 : sélection possible (cases cochées dans le suivi) ; sans sélection, tous les scans à ré-analyser
      const bodyR = JSON.parse(await readBody(req) || '{}'); const pick = Array.isArray(bodyR.captures) ? bodyR.captures.map(String) : null;
      const ids = suiviRows().filter((r) => r.capture && !r.running && (pick ? pick.includes(r.capture) : r.stale)).map((r) => r.capture);
      if (!ids.length) return json(res, 200, { count: 0 });
      const runNext = (i) => { if (i >= ids.length) return null; const j = startJob('reanalyze', `Ré-analyse ${ids[i]} (${i + 1}/${ids.length})`, ['--from', path.join(CAPTURES, ids[i])]); j.onDone = () => runNext(i + 1); return j; };
      const first = runNext(0);
      return json(res, 200, { count: ids.length, job: first.id });
    }
    m = p.match(/^\/api\/captures\/([^/]+)\/reanalyze$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      if (!id || !readSummary(id)) return json(res, 404, { error: 'Capture introuvable' });
      const job = startJob('reanalyze', `Ré-analyse ${id}`, ['--from', path.join(CAPTURES, id)]);
      return json(res, 200, { job: job.id });
    }

    m = p.match(/^\/api\/captures\/([^/]+)\/open$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      if (!id) return json(res, 400, { error: 'Identifiant invalide' });
      openPath(path.join(CAPTURES, id));
      return json(res, 200, { ok: true });
    }

    if (req.method === 'POST' && p === '/api/scan') {
      const body0 = JSON.parse(await readBody(req) || '{}');
      // File d'audits (v0.37.2) : body0.then = autres domaines du même client, scannés l'un après l'autre avec les mêmes options
      const then = (Array.isArray(body0.then) ? body0.then : []).slice(0, 9);
      for (const t of [body0, ...then]) { let v; try { v = new URL(String(t.url || '').trim()); } catch (_) { return json(res, 400, { error: `URL invalide : ${t.url || '(vide)'}` }); } if (!/^https?:$/.test(v.protocol)) return json(res, 400, { error: 'URL invalide (http ou https)' }); }
      const total = then.length + 1;
      const launchScan = (body, rest, index, prev) => {
      const url = new URL(String(body.url).trim());
      const args = [url.href];
      if (body.headed !== false) args.push('--headed');
      if (body.chrome) args.push('--chrome');
      // Pages dédoublonnées (v0.37.1) : même adresse avec ou sans / final, page de départ répétée
      const pnorm = (x) => { try { const v = new URL(x, url.href); return (v.origin + v.pathname).replace(/\/+$/, '') + v.search; } catch (_) { return x; } };
      const pseen = new Set([pnorm(url.href)]);
      const pages = String(body.pages || '').split(/[\s,]+/).filter(Boolean).filter((x) => { const k = pnorm(x); if (pseen.has(k)) return false; pseen.add(k); return true; });
      if (pages.length) args.push('--pages', pages.join(','));
      // Scan UX / CRO (v0.36) : captures desktop et mobile, HTML des pages, Core Web Vitals
      if (body.ux) args.push('--ux');
      // Contexte (v0.37) : type de site, objectif, conversion attendue, notes, type de chaque page
      if ((body.context && typeof body.context === 'object') || (body.pageTypes && typeof body.pageTypes === 'object' && Object.keys(body.pageTypes).length)) args.push('--context', JSON.stringify({ ...(body.context || {}), pageTypes: body.pageTypes || {} }).slice(0, 6000));
      // Mesure des parcours (reverse-PDM léger) enchaînée après la capture, si la capture est exploitable
      const pdmArgs = [url.href, '--max', '8', '--wait', '2000'];
      if (body.headed !== false) pdmArgs.push('--headed');
      if (body.chrome) pdmArgs.push('--chrome');
      const next = body.pdm === false ? [] : [{ script: 'reverse-pdm.js', args: pdmArgs, label: '▶ Mesure des parcours : lecture du dataLayer et des tags existants…', onlyIf: (j, code) => code === 0 }];
      const label = `Scan ${url.hostname}${total > 1 ? ` (${index}/${total})` : ''}`;
      // v0.37.9 : un seul scan à la fois (sauf l'audit suivant d'un même enchaînement, qui démarre quand le précédent finit)
      const busy = !prev && [...jobs.values()].some((j) => j.kind === 'scan' && !j.done && !j.queued);
      const job = busy ? queuedJob(label, url.href, (ex) => startJob('scan', label, args, 'capture.js', next, ex)) : startJob('scan', label, args, 'capture.js', next);
      job.url = url.href; // v0.37.7 : site du scan, pour l'état « en cours » du suivi
      job.queue = { index, total, rest: rest.map((x) => x.url), prev: prev ? prev.dir : null, prevUrl: prev ? prev.url : null };
      if (rest.length) job.onDone = () => { const nx = launchScan({ ...body0, then: undefined, url: rest[0].url, pages: rest[0].pages || '', pageTypes: rest[0].pageTypes || {} }, rest.slice(1), index + 1, { dir: job.dir, url: url.href }); job.nextJob = nx.id; };
      return job;
      };
      const job = launchScan(body0, then, 1, null);
      return json(res, 200, { job: job.id });
    }

    if (req.method === 'POST' && p === '/api/import') {
      const body = JSON.parse(await readBody(req) || '{}');
      if (!body.pre || !body.post) return json(res, 400, { error: 'Deux fichiers HAR attendus (avant et après consentement)' });
      for (const k of ['pre', 'post']) {
        try { if (!JSON.parse(body[k]).log) throw new Error(); } catch (_) { return json(res, 400, { error: `Fichier ${k === 'pre' ? 'avant' : 'après'} consentement : HAR invalide` }); }
      }
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trackmap-import-'));
      fs.writeFileSync(path.join(tmp, 'pre.har'), body.pre);
      fs.writeFileSync(path.join(tmp, 'post.har'), body.post);
      const job = startJob('import', 'Import HAR extension', ['--import', path.join(tmp, 'pre.har'), path.join(tmp, 'post.har')]);
      return json(res, 200, { job: job.id });
    }

    // ----- Plan de marquage (reverse-PDM) -----
    if (req.method === 'GET' && p === '/api/pdm') {
      const list = fs.readdirSync(OUTPUT).filter((f) => f.endsWith('_reverse-pdm.json')).map((f) => {
        const id = f.replace(/_reverse-pdm\.json$/, '');
        try {
          const d = JSON.parse(fs.readFileSync(path.join(OUTPUT, f), 'utf8'));
          return { id, url: d.url, project: d.project || null, source: d.source || 'crawl', generatedAt: d.generatedAt, vertical: d.vertical && d.vertical.primary, events: (d.events || []).length, toCreate: (d.events || []).filter((e) => e.existing && e.existing.match === 'none').length };
        } catch (_) { return { id, broken: true }; }
      }).sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)));
      return json(res, 200, list);
    }

    m = p.match(/^\/api\/pdm\/([^/]+)$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}_reverse-pdm.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Plan introuvable' });
      return json(res, 200, { id, ...readPlan(f) });
    }

    // Plan de marquage existant du client (Excel / CSV) → écarts avec ce que le site envoie
    m = p.match(/^\/api\/pdm\/([^/]+)\/reference$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}_reverse-pdm.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Plan introuvable' });
      const body = JSON.parse(await readBody(req) || '{}');
      const d = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (body.remove) { delete d.reference; fs.writeFileSync(f, JSON.stringify(d, null, 2)); return json(res, 200, { ok: true }); }
      if (!/\.(xlsx|csv|txt)$/i.test(body.filename || '')) return json(res, 400, { error: 'Format attendu : .xlsx ou .csv' });
      let ref;
      try { ref = await require('../core/reference').parseReference(body.filename, Buffer.from(body.content || '', 'base64')); } catch (e) { return json(res, 400, { error: `Lecture impossible : ${e.message}` }); }
      if (!ref.events.length) return json(res, 400, { error: 'Aucun event trouvé : il faut une colonne « Event » (ou « Événement », « Event name »…) ou du code dataLayer avec event: "…"' });
      d.reference = ref;
      fs.writeFileSync(f, JSON.stringify(d, null, 2));
      return json(res, 200, { ok: true, events: ref.events.length });
    }

    m = p.match(/^\/api\/pdm\/([^/]+)\/container$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}_reverse-pdm.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Plan introuvable' });
      const body = JSON.parse(await readBody(req) || '{}');
      let imp;
      try { imp = await require('../core/containerImport').importContainer(body.content || '', body.filename || '', { chromium: require('playwright').chromium }); } catch (e) { return json(res, 400, { error: e.message }); }
      const d = JSON.parse(fs.readFileSync(f, 'utf8'));
      const r = require('../core/merge').mergeImport(d, imp);
      fs.writeFileSync(f, JSON.stringify(d, null, 2));
      return json(res, 200, { ok: true, kind: imp.kind, ...r });
    }

    m = p.match(/^\/api\/pdm\/([^/]+)\/decisions$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}_reverse-pdm.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Plan introuvable' });
      const body = JSON.parse(await readBody(req) || '{}');
      const D = require('../core/decisions');
      if (!body.name || !D.LABELS[body.decision]) return json(res, 400, { error: 'Décision invalide' });
      if (body.decision === 'out' && body.reason && !D.OUT_REASONS[body.reason]) return json(res, 400, { error: 'Motif invalide' });
      const d = JSON.parse(fs.readFileSync(f, 'utf8'));
      d.decisions = d.decisions || {};
      const keys = new Set(D.items(d).map((it) => it.key));
      if (!keys.has(body.name)) return json(res, 400, { error: 'Event inconnu dans ce plan' });
      const at = new Date().toISOString();
      // Un lien a deux côtés : on défait d'abord les liens existants (effectifs, y compris suggérés) des deux events
      const links = D.linkMap(d);
      const unlink = (k) => { const l = links[k]; if (!l) return; if (!d.decisions[l.key] || (D.norm(d.decisions[l.key]) || {}).decision === 'link') d.decisions[l.key] = { decision: 'todo', at }; };
      unlink(body.name);
      if (body.decision === 'link') {
        const other = String(body.link || '');
        const isRec = (k) => k.startsWith('evt:');
        if (!keys.has(other) || isRec(other) === isRec(body.name)) return json(res, 400, { error: 'Lien possible uniquement entre un event recommandé et un event du site' });
        unlink(other);
        const rename = body.rename !== false;
        d.decisions[body.name] = { decision: 'link', link: other, rename, at };
        d.decisions[other] = { decision: 'link', link: body.name, rename, at };
      } else {
        d.decisions[body.name] = { decision: body.decision, ...(body.decision === 'out' ? { reason: body.reason || 'useless' } : {}), at };
      }
      fs.writeFileSync(f, JSON.stringify(d, null, 2));
      return json(res, 200, { ok: true, decisions: d.decisions });
    }

    m = p.match(/^\/api\/pdm\/([^/]+)\/xlsx$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}_reverse-pdm.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Plan introuvable' });
      const tms = ['gtm', 'launch', 'ca'].includes(u.searchParams.get('tms')) ? u.searchParams.get('tms') : 'gtm';
      const tool = ['ga4', 'adobe_appmeasurement', 'adobe_websdk', 'piano'].includes(u.searchParams.get('tool')) ? u.searchParams.get('tool') : 'ga4';
      const buf = await require('../core/xlsx').buildXlsx(readPlan(f), { tms, tool });
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="PDM_${id}_${tms}-${tool}.xlsx"` });
      return res.end(Buffer.from(buf));
    }

    m = p.match(/^\/api\/pdm\/([^/]+)\/csv$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}_reverse-pdm.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Plan introuvable' });
      const d = readPlan(f);
      const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      const prio = { '🔴': 'Critique', '🟡': 'Important', '🟢': 'Secondaire' };
      const LBL = { exact: 'Existe', variant: 'Existe (nommage différent)', tool_alias: 'Existe (autre outil / auto)', equivalent: 'Équivalent sur le site', legacy_ua: 'Existe au format UA (à migrer)', none: 'À créer' };
      const head = ['Priorité', 'Event recommandé', 'KPI', 'Statut', 'Nom sur le site', 'Trouvé dans', 'Déclencheur', 'Vu en parcours', 'Paramètres', 'GTM (règle)', 'Adobe Launch (règle)', 'Commander Act', 'GA4', 'Adobe AppMeasurement', 'Adobe Web SDK', 'Piano'];
      const DD0 = require('../core/decisions'); const effIt = new Map(DD0.items(d).filter((it) => it.kind === 'rec').map((it) => [it.e, DD0.effectiveEvent(it)]));
      const rows = (d.events || []).map((e0) => effIt.get(e0) || e0).map((e) => [prio[e.priority] || e.priority, e.event, (e.kpis || []).join(' | '), d.source === 'brief' ? (e.custom ? 'Event métier (brief)' : 'À créer') : (LBL[e.existing.match] || e.existing.match), e.existing.name || '', (e.existing.sources || []).join(' | '), e.trigger,
        e.status === 'observed' ? (e.seenOn || []).join(' | ') : (d.source === 'brief' ? 'Attendu (secteur / brief)' : 'Non visible en parcours'), (e.params || []).join(', '),
        e.tools.gtm_rule.trigger, e.tools.launch_rule.trigger, e.tools.commander_act.syntax,
        e.tools.ga4.event, e.tools.adobe_appmeasurement.events || '(page view)', e.tools.adobe_websdk.eventType, e.tools.piano.event]);
      const DD = require('../core/decisions');
      DD.items(d).filter((it) => it.kind === 'site').forEach((it) => { const x = it.x; const dec = DD.decisionOf(it, d); rows.push([DD.labelOf(dec.decision, it) + (dec.decision === 'out' && dec.reason ? ` (${DD.OUT_REASONS[dec.reason]})` : ''), it.link ? `= ${it.link.name}` : x.looksLike ? `≈ ${x.looksLike}` : '', x.categoryLabel, 'Spécifique au site', x.name, x.sources.join(' | '), '', x.sentOn.join(' | '), '', '', '', '', '', '', '', '']); });
      const csv = '\uFEFF' + [head, ...rows].map((r) => r.map(q).join(';')).join('\r\n'); // ; + BOM = ouverture directe dans Excel FR
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${id}_plan-de-marquage.csv"` });
      return res.end(csv);
    }

    if (req.method === 'POST' && p === '/api/pdm') {
      const body = JSON.parse(await readBody(req) || '{}');
      let url;
      try { url = new URL(String(body.url || '').trim()); } catch (_) { return json(res, 400, { error: 'URL invalide' }); }
      if (!/^https?:$/.test(url.protocol)) return json(res, 400, { error: 'URL invalide (http ou https)' });
      const args = [url.href, '--max', String(Math.min(Math.max(parseInt(body.max || 15, 10) || 15, 3), 40))];
      if (body.headed !== false) args.push('--headed');
      if (body.chrome) args.push('--chrome');
      const extra = String(body.pages || '').split(/[\s,]+/).filter(Boolean);
      if (extra.length) args.push('--pages', extra.join(','));
      if (/^(ecommerce|insurance|lead_gen|subscription|booking|content)$/.test(String(body.vertical || ''))) args.push('--vertical', body.vertical);
      const job = startJob('pdm', `Plan de marquage ${url.hostname}`, args, 'reverse-pdm.js');
      return json(res, 200, { job: job.id });
    }

    // ----- Plan depuis brief + maquettes -----
    const SECRETS = path.join(ROOT, 'config', 'secrets.json');
    const readSecrets = () => { try { return JSON.parse(fs.readFileSync(SECRETS, 'utf8')); } catch (_) { return {}; } };
    if (req.method === 'GET' && p === '/api/settings') {
      const sc = readSecrets();
      return json(res, 200, { hasKey: !!(process.env.ANTHROPIC_API_KEY || sc.anthropicApiKey), fromEnv: !!process.env.ANTHROPIC_API_KEY, model: sc.model || process.env.TRACKMAP_MODEL || 'claude-sonnet-5-5' });
    }
    if (req.method === 'POST' && p === '/api/settings') {
      const body = JSON.parse(await readBody(req) || '{}');
      const sc = readSecrets();
      if (typeof body.anthropicApiKey === 'string' && body.anthropicApiKey.trim()) sc.anthropicApiKey = body.anthropicApiKey.trim();
      if (body.clearKey) delete sc.anthropicApiKey;
      if (typeof body.model === 'string' && body.model.trim()) sc.model = body.model.trim();
      fs.writeFileSync(SECRETS, JSON.stringify(sc, null, 2), { mode: 0o600 }); // clé stockée en local uniquement
      return json(res, 200, { ok: true, hasKey: !!sc.anthropicApiKey });
    }
    if (req.method === 'POST' && p === '/api/brief') {
      const body = JSON.parse(await readBody(req, 120 * 1024 * 1024) || '{}');
      const files = (body.files || []).filter((f) => f && f.data && /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(f.mediaType)).slice(0, 20);
      if (!String(body.brief || '').trim() && !files.length) return json(res, 400, { error: 'Ajoute un brief ou au moins une maquette' });
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trackmap-brief-'));
      const f = path.join(tmp, 'entree.json');
      fs.writeFileSync(f, JSON.stringify({ name: String(body.name || '').slice(0, 80), brief: String(body.brief || '').slice(0, 60000), files }));
      const job = startJob('brief', `Plan depuis brief ${body.name || ''}`.trim(), [f], 'brief-pdm.js');
      return json(res, 200, { job: job.id });
    }

    // ----- Tests guidés (v0.38.0) : préparer, lancer, cocher « C'est fait », résultats -----
    if (req.method === 'GET' && p === '/api/tests') {
      const G = fresh('../core/guided'); const seen = new Set();
      const rows = listCaptures().filter((c) => !c.broken && c.valid && c.host && !seen.has(c.host) && seen.add(c.host)).map((c) => {
        const s = readSummary(c.id); const site = s && s.site;
        return { capture: c.id, host: c.host, capturedAt: c.capturedAt, site: site ? s.siteTypes[site.id] : null, results: s ? G.evaluateAll(s).map((r) => ({ label: r.label, count: r.count, recordedAt: r.recordedAt })) : [] };
      });
      return json(res, 200, rows);
    }
    // v0.38.1 : type de site choisi sur la page d'audit (mots du rapport et du mail, parcours à tester)
    m = p.match(/^\/api\/captures\/([^/]+)\/site$/);
    if (req.method === 'POST' && m) {
      const id = safeId(decodeURIComponent(m[1])); const s = id && readSummary(id); if (!s) return json(res, 404, { error: 'Audit introuvable' });
      const body = JSON.parse(await readBody(req) || '{}'); if (!s.siteTypes[body.site]) return json(res, 400, { error: 'Type de site inconnu' });
      saveSiteType(siteKey(s.url), body.site);
      return json(res, 200, { ok: true });
    }
    m = p.match(/^\/api\/captures\/([^/]+)\/tests$/);
    if (m) {
      const id = safeId(decodeURIComponent(m[1])); const s = id && readSummary(id); if (!s) return json(res, 404, { error: 'Audit introuvable' });
      const G = fresh('../core/guided'); const run = [...jobs.values()].find((j) => j.guided && !j.done);
      if (req.method === 'GET') {
        return json(res, 200, { host: siteKey(s.url), url: s.url, types: G.TYPES, sites: Object.fromEntries(Object.entries(fresh('../core/sites').SITES).map(([k, x]) => [k, { label: x.label, main: x.main, also: x.also }])), status: G.STATUS, proposed: s.site, results: G.evaluateAll(s), running: run && run.capture === id ? { job: run.id, type: run.guided, marks: (() => { try { return Object.keys(JSON.parse(fs.readFileSync(run.marks, 'utf8'))); } catch (_) { return []; } })() } : null });
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req) || '{}');
        if (!G.TYPES[body.type]) return json(res, 400, { error: 'Choisis le type de parcours' });
        if (run) return json(res, 409, { error: `Des tests sont déjà en cours sur ${siteKey(readSummary(run.capture).url)}` });
        if (require('../core/sites').SITES[body.site]) saveSiteType(siteKey(s.url), body.site);
        const marks = path.join(OUTPUT, `marks-${id}.json`); fs.mkdirSync(OUTPUT, { recursive: true }); fs.writeFileSync(marks, '{}');
        const args = [s.url, '--for', id, '--guided', body.type, '--marks', marks]; if (body.chrome) args.push('--chrome');
        const job = startJob('journey', `Tests guidés ${siteKey(s.url)}`, args, 'journey.js');
        Object.assign(job, { capture: id, guided: body.type, marks });
        return json(res, 200, { job: job.id });
      }
    }
    m = p.match(/^\/api\/jobs\/(\d+)\/mark$/);
    if (req.method === 'POST' && m) {
      const job = jobs.get(m[1]); if (!job || job.done || !job.guided) return json(res, 404, { error: 'Tests terminés' });
      const body = JSON.parse(await readBody(req) || '{}'); const G = require('../core/guided');
      if (!G.TYPES[job.guided].tests.some((t) => t.id === body.test)) return json(res, 400, { error: 'Test inconnu' });
      const all = JSON.parse(fs.readFileSync(job.marks, 'utf8')); if (body.done === false) delete all[body.test]; else all[body.test] = Date.now();
      fs.writeFileSync(job.marks, JSON.stringify(all));
      return json(res, 200, { ok: true });
    }

    // ----- Parcours enregistré -----
    if (req.method === 'POST' && p === '/api/journey') {
      const body = JSON.parse(await readBody(req) || '{}');
      let url;
      try { url = new URL(String(body.url || '').trim()); } catch (_) { return json(res, 400, { error: 'URL invalide' }); }
      const args = [url.href]; if (body.chrome) args.push('--chrome');
      const cap = body.capture ? safeId(String(body.capture)) : null; if (cap) args.push('--for', cap); // v0.37.23 : parcours de conversion rattaché à l'audit
      const job = startJob('journey', cap ? `Parcours de conversion ${url.hostname}` : `Parcours ${url.hostname}`, args, 'journey.js');
      if (cap) job.capture = cap;
      return json(res, 200, { job: job.id });
    }
    if (req.method === 'GET' && p === '/api/journeys') {
      const list = fs.readdirSync(OUTPUT).filter((f) => /^journey-.+\.json$/.test(f)).map((f) => {
        try { const d = JSON.parse(fs.readFileSync(path.join(OUTPUT, f), 'utf8')); return { id: d.id, url: d.url, recordedAt: d.recordedAt, steps: d.steps.length, hosts: d.hosts.length, events: d.events.dataLayer.length + d.events.hits.length }; } catch (_) { return null; }
      }).filter(Boolean).sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
      return json(res, 200, list);
    }
    m = p.match(/^\/api\/journeys\/([^/]+)$/);
    if (req.method === 'GET' && m) {
      const id = safeId(decodeURIComponent(m[1]));
      const f = id && path.join(OUTPUT, `${id}.json`);
      if (!f || !fs.existsSync(f)) return json(res, 404, { error: 'Parcours introuvable' });
      return json(res, 200, JSON.parse(fs.readFileSync(f, 'utf8')));
    }
    m = p.match(/^\/api\/jobs\/(\d+)\/stop$/);
    if (req.method === 'POST' && m) {
      const job = jobs.get(m[1]);
      if (!job || job.done) return json(res, 404, { error: 'Tâche terminée' });
      // v0.37.16 : arrêt d'un scan (en cours ou en file). Les audits suivants du même lancement sont annulés ; la file globale continue.
      if (job.kind === 'scan' || job.kind === 'reanalyze') {
        job.stopped = true; job.onDone = null; if (job.queue) job.queue.rest = [];
        if (job.queued) {
          const i = scanWaiting.indexOf(job); if (i > -1) scanWaiting.splice(i, 1);
          job.queued = false; job.done = true; job.code = 'stopped'; job.lines.push('■ Scan retiré de la file.');
          job.listeners.forEach((r) => { sse(r, 'line', { line: '■ Scan retiré de la file.', alert: null }); sse(r, 'done', { code: 'stopped', dir: null, next: null }); r.end(); });
          job.listeners.clear();
          return json(res, 200, { ok: true });
        }
        if (job.child) job.child.kill('SIGINT'); // le navigateur se ferme ; le dossier de capture incomplet est supprimé à la fin
        return json(res, 200, { ok: true });
      }
      if (!job.child) return json(res, 404, { error: 'Tâche terminée' });
      // v0.37.34 : toute analyse lancée (plan de marquage par objectif, plan depuis brief, import HAR) s'arrête aussi ;
      // seul le parcours enregistré garde son arrêt « Terminer » qui enregistre le résultat
      if (job.kind !== 'journey') { job.stopped = true; job.onDone = null; }
      const ch = job.child; ch.kill('SIGINT');
      if (job.kind !== 'journey') setTimeout(() => { if (ch.exitCode === null && ch.signalCode === null) ch.kill('SIGKILL'); }, 8000);
      return json(res, 200, { ok: true });
    }

    m = p.match(/^\/api\/jobs\/(\d+)\/stream$/);
    if (req.method === 'GET' && m) {
      const job = jobs.get(m[1]);
      if (!job) return json(res, 404, { error: 'Tâche inconnue' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      job.lines.forEach((line) => sse(res, 'line', { line, alert: null }));
      if (job.alert) sse(res, 'line', { line: '', alert: job.alert });
      if (job.done) { sse(res, 'done', { code: job.code, dir: job.dir, pdm: job.pdm, journey: job.journey, capture: job.capture || null, next: job.nextJob || null }); return res.end(); }
      job.listeners.add(res);
      req.on('close', () => job.listeners.delete(res));
      return;
    }

    if (req.method === 'GET' && p === '/api/jobs') {
      return json(res, 200, [...jobs.values()].map((j) => ({ id: j.id, kind: j.kind, label: j.label, alert: j.alert, done: j.done, queued: !!j.queued, queue: j.queue || null })));
    }

    json(res, 404, { error: 'Introuvable' });
  } catch (e) {
    // Erreur après le début de la réponse : on la termine, sans arrêter le serveur
    if (res.headersSent) { console.error(`⚠️  ${req.method} ${p} : ${e.message}`); return res.end(); }
    json(res, 500, { error: e.message });
  }
});

function openPath(target) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
  exec(`${cmd} "${target}"`, () => {});
}

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`TrackMap — interface locale : ${url}  (Ctrl+C pour arrêter)`);
  if (!process.env.TRACKMAP_NO_OPEN) openPath(url);
});
