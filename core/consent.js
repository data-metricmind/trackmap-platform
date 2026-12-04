// consent.js — Google Consent Mode v2 : décodage gcs / gcd et diagnostic PAR DESTINATION (GA4, Google Ads, Floodlight)
//
// Règle TrackMap (validée par Malick, nov. 2026) :
//  - Basic (aucun envoi avant choix ni après refus) = conforme à la règle attendue, pas de renvoi au DPO ;
//  - Advanced (pings sans cookie avant choix / après refus) = question à poser : « configuration attendue ? à valider avec le DPO » ;
//  - jamais de recommandation de passer en Advanced.
// Un même site peut mélanger les deux (ex. macif.fr, oct. 2026 : GA4 en Advanced, Google Ads sans aucun envoi avant choix) :
// d'où un verdict par destination, en décrivant le comportement OBSERVÉ (le HAR ne montre pas le mécanisme :
// déclencheurs GTM, CMP ou contrôles de transmission de données GTM).
//
// Format gcd : décodage positionnel publié par David Vallejo (thyngster.com, 5-8 nov. 2026), rétro-ingénierie
// communautaire non documentée par Google ; cohérent avec la table de lettres de Stape (sept. 2026).
// 12 caractères (10 pour l'ancien format), alphabet base 64 : un chiffre est une donnée, pas un séparateur.
//   0 version · 1-2 ad_storage · 3-4 analytics_storage · 5-6 ad_user_data · 7-8 ad_personalization · 9 flags · 10-11 defaults conteneur
//   1er car. d'une paire = (délégation << 2) | implicite ; 2e car. = (declare << 4) | (default << 2) | update
//   valeurs 2 bits : 1 non défini, 2 refusé, 3 accordé

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
const SIGNALS = ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization'];
const VAL = { 0: 'inconnu', 1: 'non défini', 2: 'denied', 3: 'granted' };
const SET = (v) => v === 'denied' || v === 'granted';

function decodeGcd(gcd) {
  if (!gcd) return null;
  gcd = String(gcd);
  if (gcd.length !== 10 && gcd.length !== 12) return { raw: gcd, error: `longueur ${gcd.length} inattendue (10 ou 12) : format gcd changé ?` };
  const idx = (c) => ALPHABET.indexOf(c);
  if ([...gcd].some((c) => idx(c) < 0)) return { raw: gcd, error: 'caractère gcd inattendu' };
  const signals = {};
  SIGNALS.forEach((sig, i) => {
    const a = idx(gcd[1 + 2 * i]); const b = idx(gcd[2 + 2 * i]);
    const s = { implicit: VAL[a & 3], delegation: a >> 2, declare: VAL[(b >> 4) & 3], default: VAL[(b >> 2) & 3], update: VAL[b & 3], letter: gcd[2 + 2 * i] };
    // Chaîne de décision : update > default > declare > implicite
    s.effective = ['update', 'default', 'declare'].map((k) => s[k]).find(SET) || s.implicit;
    signals[sig] = s;
  });
  const f = idx(gcd[9]);
  const out = { raw: gcd, version: gcd[0], signals, flags: { gpc: !!((f >> 3) & 1), active: !!((f >> 2) & 1), adsSignals: VAL[f & 3] } };
  if (gcd.length === 12) {
    const c1 = idx(gcd[10]); const c2 = idx(gcd[11]);
    out.containerDefaults = { used: !!((c2 >> 2) & 1), ad_storage: VAL[(c1 >> 4) & 3], analytics_storage: VAL[(c1 >> 2) & 3], ad_user_data: VAL[c1 & 3], ad_personalization: VAL[c2 & 3] };
  }
  const list = Object.entries(signals);
  out.configured = list.some(([, s]) => SET(s.default) || SET(s.update));
  out.defaultGranted = list.filter(([, s]) => s.default === 'granted').map(([k]) => k);
  out.updateWithoutDefault = list.filter(([, s]) => !SET(s.default) && SET(s.update)).map(([k]) => k);
  out.defaultMissing = list.filter(([, s]) => !SET(s.default)).map(([k]) => k);
  return out;
}

// Compatibilité avec l'ancien format de measurement.js : 'denied' | 'granted' | 'absent' (update sans default) | 'non défini'
const legacyDefault = (s) => (SET(s.default) ? s.default : SET(s.update) ? 'absent' : 'non défini');

function decodeGcs(gcs) {
  const m = /^G1([01])([01])$/.exec(gcs || '');
  if (!m) return null;
  const v = (x) => (x === '1' ? 'granted' : 'denied');
  return { raw: gcs, ad_storage: v(m[1]), analytics_storage: v(m[2]), cookieless: gcs === 'G100' };
}

// Paramètres gcs / gcd : dans la requête, dans le chemin Floodlight (;gcs=…) ou dans la 1re ligne d'un envoi groupé
function consentParams(u, body) {
  const fromPath = (k) => { const m = new RegExp(`;${k}=([^;?/]+)`).exec(u.pathname); return m ? decodeURIComponent(m[1]) : null; };
  let gcs = u.searchParams.get('gcs') || fromPath('gcs');
  let gcd = u.searchParams.get('gcd') || fromPath('gcd');
  if ((!gcs || !gcd) && body) {
    const q = new URLSearchParams(String(body).split('\n')[0]);
    gcs = gcs || q.get('gcs'); gcd = gcd || q.get('gcd');
  }
  return { gcs: gcs || null, gcd: gcd || null };
}

// Destination Google d'une requête de collecte (null si ce n'est pas un hit Google lisible)
function destinationOf(u) {
  const host = u.hostname; const path = u.pathname; const tid = u.searchParams.get('tid') || '';
  if (/\.js$/.test(path) || /\/pagead\/js\//.test(path)) return null;
  if (/stats\.g\.doubleclick\.net$/.test(host) && /\/g\/collect$/.test(path)) return 'GA4'; // Google Signals : rattaché à GA4
  if (/\/g\/collect$/.test(path) || (u.searchParams.get('v') === '2' && /^G-[A-Z0-9]+$/.test(tid) && (u.searchParams.has('en') || u.searchParams.has('cid') || u.searchParams.has('_p')))) return 'GA4';
  if (/^DC-/.test(tid) || /fls\.doubleclick\.net$/.test(host) || (/ad\.doubleclick\.net$/.test(host) && /^\/(activity|ccm\/)/.test(path)) || /\/activityi?;/.test(path)) return 'Floodlight';
  if (/^AW-/.test(tid) || /googleadservices\.com$|googleads\.g\.doubleclick\.net$/.test(host) || /\/pagead\/(1p-)?(conversion|viewthroughconversion|1p-user-list)/.test(path)) return 'Google Ads';
  return null;
}

const hasYoutubeEmbed = (har) => !!har && har.log.entries.some((e) => { try { return /(^|\.)youtube(-nocookie)?\.com$/.test(new URL(e.request.url).hostname); } catch (_) { return false; } });
const isYoutubePlayerCall = (u) => /doubleclick\.net$/.test(u.hostname) && /^\/(pagead\/id|instream\/)/.test(u.pathname);

// Hits Google d'un HAR, triés, avec destination et état de consentement
function googleHits(har, since) {
  if (!har) return [];
  const t0 = since ? Date.parse(since) : null;
  const yt = hasYoutubeEmbed(har);
  const out = [];
  for (const e of har.log.entries) {
    if (t0 && Date.parse(e.startedDateTime) < t0) continue;
    let u; try { u = new URL(e.request.url); } catch (_) { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (yt && isYoutubePlayerCall(u)) continue;
    const dest = destinationOf(u); if (!dest) continue;
    const { gcs, gcd } = consentParams(u, e.request.postData && e.request.postData.text);
    const idInPath = (u.pathname.match(/\/(AW-\d+|\d{6,})\/?/) || [])[1] || null;
    out.push({ time: e.startedDateTime, dest, host: u.hostname, path: u.pathname.split(';')[0].slice(0, 80), tid: u.searchParams.get('tid') || idInPath, gcs, gcd, status: e.response ? e.response.status : null });
  }
  return out.sort((a, b) => String(a.time).localeCompare(String(b.time)));
}

const VERDICT = {
  advanced: 'Advanced',
  basic: 'Basic',
  none: 'sans Consent Mode',
  not_conditioned: 'non conditionnée',
  granted_before: 'accordée par défaut',
  not_seen: 'non observée',
};

/**
 * Diagnostic par destination.
 * @param {object} p { harPre, harRefuse, harAccept, refuseAt } — harRefuse seulement si le refus a été appliqué et horodaté
 */
function consentByDestination(p) {
  const pre = googleHits(p.harPre);
  const refuse = p.harRefuse ? googleHits(p.harRefuse, p.refuseAt) : null;
  const accept = googleHits(p.harAccept);
  const dests = [...new Set([...pre, ...(refuse || []), ...accept].map((h) => h.dest))];
  const destinations = {};
  for (const dest of dests) {
    const P = pre.filter((h) => h.dest === dest);
    const R = refuse ? refuse.filter((h) => h.dest === dest) : null;
    const A = accept.filter((h) => h.dest === dest);
    const notes = [];
    let verdict;
    if (P.length) {
      const gcs = new Set(P.map((h) => h.gcs));
      if (gcs.size === 1 && gcs.has('G100')) verdict = 'advanced';
      else if (gcs.has(null)) verdict = 'not_conditioned';
      else verdict = 'granted_before';
    } else if (A.length) {
      const states = A.filter((h) => h.gcs || h.gcd);
      const decoded = A.map((h) => decodeGcd(h.gcd)).filter((x) => x && !x.error);
      if (!states.length) verdict = 'none';
      else if (decoded.length && decoded.every((x) => !x.configured) && !A.some((h) => h.gcs)) verdict = 'none';
      else verdict = 'basic';
    } else verdict = 'not_seen';
    // Après refus
    let refusePings = 0; let refuseBad = 0;
    if (R) {
      refusePings = R.filter((h) => h.gcs === 'G100').length;
      refuseBad = R.filter((h) => h.gcs !== 'G100').length;
      if (refuseBad) notes.push(`${refuseBad} envoi(s) après refus avec un consentement accordé ou sans état de consentement`);
    }
    // Paramétrage lu dans les gcd après acceptation
    const gcds = [...new Set(A.map((h) => h.gcd).filter(Boolean))];
    gcds.map(decodeGcd).filter((x) => x && !x.error).forEach((x) => {
      if (x.defaultGranted.length) notes.push(`gcd=${x.raw} : défaut accordé pour ${x.defaultGranted.join(', ')}`);
      if (x.containerDefaults && x.containerDefaults.used) notes.push(`gcd=${x.raw} : défauts définis dans le conteneur GTM (à comparer avec ceux de la CMP)`);
      if (x.flags.gpc) notes.push('Signal Global Privacy Control actif dans le navigateur de capture');
    });
    destinations[dest] = {
      dest, verdict, label: VERDICT[verdict],
      ids: [...new Set([...P, ...(R || []), ...A].map((h) => h.tid).filter(Boolean))].slice(0, 6),
      pre: P.length, refuse: R ? R.length : null, accept: A.length, refusePings, refuseBad,
      mechanismHidden: verdict === 'basic', // comportement Basic : mécanisme non visible depuis le navigateur
      notes: [...new Set(notes)],
    };
  }
  const list = Object.values(destinations).filter((d) => d.verdict !== 'not_seen');
  const kinds = new Set(list.map((d) => d.verdict));
  return {
    destinations,
    mixed: kinds.size > 1,
    advanced: list.filter((d) => d.verdict === 'advanced').map((d) => d.dest),
    basic: list.filter((d) => d.verdict === 'basic').map((d) => d.dest),
    faulty: list.filter((d) => ['not_conditioned', 'granted_before', 'none'].includes(d.verdict)).map((d) => d.dest),
    text: list.map((d) => `${d.dest} : ${d.label}`).join(' · '),
    source: 'gcd décodé selon thyngster.com (nov. 2026), rétro-ingénierie non documentée par Google',
  };
}

module.exports = { decodeGcd, decodeGcs, legacyDefault, destinationOf, googleHits, consentByDestination, SIGNALS, VERDICT };
