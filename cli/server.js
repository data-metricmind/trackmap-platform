#!/usr/bin/env node
// server.js — Point d'entrée de TrackMap avec comptes et connexion (npm run ui)
// Chaque requête passe d'abord par core/auth.js (connexion, comptes, contrôle de session),
// puis par l'interface habituelle (cli/ui.js), qui reste inchangée.
// La page principale reçoit le menu compte (ui/auth-ui.js) ; la page de connexion est ui/login.html.
// TRACKMAP_AUTH=off : pas de connexion (équivaut à « node cli/ui.js »).

const http = require('http');
const fs = require('fs');
const path = require('path');
const { guard } = require('../core/auth');

const ROOT = path.resolve(__dirname, '..');
const loginPage = () => fs.readFileSync(path.join(ROOT, 'ui', 'login.html'));
const appPage = () => String(fs.readFileSync(path.join(ROOT, 'ui', 'index.html')))
  .replace('</body>', '<script src="/auth-ui.js"></script>\n</body>');

const createServer = http.createServer;
http.createServer = (handler) => createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url.split('?')[0] === '/auth-ui.js') { // script statique, sans donnée
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(ROOT, 'ui', 'auth-ui.js')));
    }
    if (await guard(req, res, { loginPage, appPage })) return;
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: e.message }));
  }
  return handler(req, res);
});

require('./ui.js');
