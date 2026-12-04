// auth.js — Comptes et connexion de TrackMap
// Comptes dans config/users.json, sessions dans config/sessions.json (fichiers locaux, jamais dans le zip).
// Mots de passe hachés (scrypt + sel), session = jeton aléatoire dans un cookie HttpOnly SameSite=Lax.
// Premier lancement sans compte : création du compte administrateur. Ensuite, seul un administrateur crée des comptes.
// TRACKMAP_AUTH=off désactive la connexion (usage local seul, déconseillé une fois en ligne).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const USERS = path.join(ROOT, 'config', 'users.json');
const SESSIONS = path.join(ROOT, 'config', 'sessions.json');
const COOKIE = 'tm_session';
const SESSION_DAYS = 30;
const MIN_PASSWORD = 10;
const ROLES = { admin: 'Administrateur', consultant: 'Consultant' };

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2), { mode: 0o600 }); };
const users = () => readJson(USERS, []);
const normEmail = (e) => String(e || '').trim().toLowerCase();
const publicUser = (u) => (u ? { email: u.email, name: u.name, role: u.role, roleLabel: ROLES[u.role] || u.role, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || null } : null);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(password), salt, 64).toString('hex') };
}
function checkPassword(u, password) {
  const h = Buffer.from(hashPassword(password, u.salt).hash, 'hex');
  const ref = Buffer.from(u.hash, 'hex');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}
function validate({ name, email, password }) {
  if (!String(name || '').trim()) return 'Nom obligatoire';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(email))) return 'Adresse e-mail invalide';
  if (String(password || '').length < MIN_PASSWORD) return `Mot de passe : ${MIN_PASSWORD} caractères minimum`;
  return null;
}
function createUser({ name, email, password, role }) {
  const err = validate({ name, email, password });
  if (err) throw new Error(err);
  const list = users();
  if (list.some((u) => u.email === normEmail(email))) throw new Error('Un compte existe déjà avec cette adresse');
  const u = { email: normEmail(email), name: String(name).trim().slice(0, 80), role: ROLES[role] ? role : 'consultant', ...hashPassword(password), createdAt: new Date().toISOString() };
  list.push(u); writeJson(USERS, list);
  return u;
}

// ---------- Sessions ----------
function sessions() {
  const all = readJson(SESSIONS, {}); const now = Date.now(); let changed = false;
  for (const [k, s] of Object.entries(all)) if (s.expires < now) { delete all[k]; changed = true; }
  if (changed) writeJson(SESSIONS, all);
  return all;
}
function openSession(email) {
  const token = crypto.randomBytes(32).toString('hex');
  const all = sessions(); all[token] = { email, expires: Date.now() + SESSION_DAYS * 864e5 }; writeJson(SESSIONS, all);
  return token;
}
function closeSessions(filter) { const all = sessions(); for (const [k, s] of Object.entries(all)) if (filter(s, k)) delete all[k]; writeJson(SESSIONS, all); }
const tokenOf = (req) => { const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`)); return m ? m[1] : null; };
function userOf(req) {
  const t = tokenOf(req); if (!t) return null;
  const s = sessions()[t]; if (!s) return null;
  return users().find((u) => u.email === s.email) || null;
}
const secure = (req) => req.headers['x-forwarded-proto'] === 'https' || !!(req.socket && req.socket.encrypted);
const setCookie = (req, res, token, maxAge) => res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`);

// ---------- Limitation des essais de connexion : 10 échecs par adresse IP sur 15 minutes ----------
const failures = new Map();
const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
function tooMany(req) { const f = (failures.get(ipOf(req)) || []).filter((t) => Date.now() - t < 15 * 60000); failures.set(ipOf(req), f); return f.length >= 10; }
const fail = (req) => failures.set(ipOf(req), [...(failures.get(ipOf(req)) || []), Date.now()]);

// ---------- HTTP ----------
const json = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
const body = (req) => new Promise((ok, ko) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 1e5) { ko(new Error('Requête trop volumineuse')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (_) { ok({}); } }); req.on('error', ko); });
// Requête modifiante venue d'un autre site : refusée (en plus du cookie SameSite=Lax)
const crossSite = (req) => { const o = req.headers.origin; if (!o) return false; try { return new URL(o).host !== req.headers.host; } catch (_) { return true; } };

/**
 * À appeler au début de chaque requête. Retourne true si la requête a été traitée ici
 * (page de connexion, API de comptes, refus d'accès), false si elle peut continuer vers l'interface.
 * Ajoute req.user pour les requêtes autorisées.
 */
async function guard(req, res, { loginPage, appPage } = {}) {
  if (process.env.TRACKMAP_AUTH === 'off') return false;
  const p = new URL(req.url, 'http://x').pathname;
  if (req.method !== 'GET' && crossSite(req)) { json(res, 403, { error: 'Requête refusée (origine différente)' }); return true; }
  const me = userOf(req);
  const noUser = users().length === 0;

  if (req.method === 'GET' && p === '/login') {
    if (me) { res.writeHead(302, { Location: '/' }); res.end(); return true; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(loginPage()); return true;
  }
  if (p === '/api/auth/state' && req.method === 'GET') { json(res, 200, { setup: noUser, user: publicUser(me) }); return true; }
  if (p === '/api/auth/setup' && req.method === 'POST') {
    if (!noUser) { json(res, 403, { error: 'Un compte administrateur existe déjà' }); return true; }
    try { const u = createUser({ ...(await body(req)), role: 'admin' }); setCookie(req, res, openSession(u.email), SESSION_DAYS * 86400); json(res, 200, { user: publicUser(u) }); }
    catch (e) { json(res, 400, { error: e.message }); }
    return true;
  }
  if (p === '/api/auth/login' && req.method === 'POST') {
    if (tooMany(req)) { json(res, 429, { error: 'Trop de tentatives : réessaie dans 15 minutes' }); return true; }
    const b = await body(req);
    const list = users(); const u = list.find((x) => x.email === normEmail(b.email));
    if (!u || !checkPassword(u, b.password)) { fail(req); json(res, 401, { error: 'E-mail ou mot de passe incorrect' }); return true; }
    u.lastLoginAt = new Date().toISOString(); writeJson(USERS, list);
    setCookie(req, res, openSession(u.email), SESSION_DAYS * 86400); json(res, 200, { user: publicUser(u) }); return true;
  }
  if (p === '/api/auth/logout' && req.method === 'POST') {
    const t = tokenOf(req); if (t) closeSessions((_, k) => k === t);
    setCookie(req, res, '', 0); json(res, 200, { ok: true }); return true;
  }

  // ---------- Tout le reste demande une session ----------
  if (!me) {
    if (p.startsWith('/api/')) json(res, 401, { error: 'Session expirée : reconnecte-toi' });
    else { res.writeHead(302, { Location: '/login' }); res.end(); }
    return true;
  }
  req.user = publicUser(me);

  if (p === '/api/auth/me' && req.method === 'GET') { json(res, 200, { user: req.user, roles: ROLES }); return true; }
  if (p === '/api/auth/password' && req.method === 'POST') {
    const b = await body(req); const list = users(); const u = list.find((x) => x.email === me.email);
    if (!checkPassword(u, b.current)) { json(res, 400, { error: 'Mot de passe actuel incorrect' }); return true; }
    if (String(b.password || '').length < MIN_PASSWORD) { json(res, 400, { error: `Nouveau mot de passe : ${MIN_PASSWORD} caractères minimum` }); return true; }
    Object.assign(u, hashPassword(b.password)); writeJson(USERS, list);
    const t = tokenOf(req); closeSessions((s, k) => s.email === me.email && k !== t); // déconnecte les autres appareils
    json(res, 200, { ok: true }); return true;
  }
  // Gestion des comptes : administrateurs seulement
  if (p === '/api/users' || p.startsWith('/api/users/')) {
    if (me.role !== 'admin') { json(res, 403, { error: 'Réservé aux administrateurs' }); return true; }
    if (p === '/api/users' && req.method === 'GET') { json(res, 200, { users: users().map(publicUser), roles: ROLES }); return true; }
    if (p === '/api/users' && req.method === 'POST') {
      try { json(res, 200, { user: publicUser(createUser(await body(req))) }); } catch (e) { json(res, 400, { error: e.message }); }
      return true;
    }
    const m = p.match(/^\/api\/users\/([^/]+)\/(delete|reset)$/);
    if (m && req.method === 'POST') {
      const email = normEmail(decodeURIComponent(m[1])); const list = users(); const u = list.find((x) => x.email === email);
      if (!u) { json(res, 404, { error: 'Compte introuvable' }); return true; }
      if (m[2] === 'delete') {
        if (email === me.email) { json(res, 400, { error: 'Impossible de supprimer ton propre compte' }); return true; }
        if (u.role === 'admin' && list.filter((x) => x.role === 'admin').length < 2) { json(res, 400, { error: 'Il faut au moins un administrateur' }); return true; }
        writeJson(USERS, list.filter((x) => x.email !== email)); closeSessions((s) => s.email === email);
        json(res, 200, { ok: true }); return true;
      }
      const b = await body(req);
      if (String(b.password || '').length < MIN_PASSWORD) { json(res, 400, { error: `Mot de passe : ${MIN_PASSWORD} caractères minimum` }); return true; }
      Object.assign(u, hashPassword(b.password)); writeJson(USERS, list); closeSessions((s) => s.email === email);
      json(res, 200, { ok: true }); return true;
    }
    json(res, 404, { error: 'Introuvable' }); return true;
  }
  // Interface : page principale avec le menu compte
  if (req.method === 'GET' && (p === '/' || p === '/index.html') && appPage) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(appPage()); return true;
  }
  return false;
}

module.exports = { guard, createUser, users, ROLES, MIN_PASSWORD, USERS, SESSIONS };
