// journey.js — Parcours enregistré : le consultant navigue lui-même (tunnel, SPA, autres sous-domaines),
// TrackMap enregistre ce qui est réellement envoyé.
//
// Capté pendant la navigation :
//   - pushes dataLayer / adobeDataLayer / gtag() (nom d'event, clés, valeurs tronquées et masquées)
//   - hits réseau GA4 (en=…, y compris lots POST), Adobe AppMeasurement (/b/ss/), Web SDK (eventType), Meta (ev=)
//   - étapes = changements d'URL, y compris routes SPA (#/…) et changements de sous-domaine
//   - par domaine : bandeau de consentement réaffiché ?, cookies visiteur posés sur la racine ou non, paramètre _gl
// Les valeurs ne servent qu'au contrôle qualité : emails / téléphones masqués, rien n'est envoyé hors de la machine.

const { detectCmp, bannerVisible } = require('./cmp');

const rootOf = (host) => {
  const p = host.split('.');
  const two = /^(co|com|org|net|gouv|ac|gov)\.[a-z]{2}$/.test(p.slice(-2).join('.'));
  return p.slice(two ? -3 : -2).join('.');
};

// Script injecté dans chaque page : relève les nouvelles entrées des couches de données toutes les 250 ms
const INIT = `(() => {
  if (window.__tmHooked) return; window.__tmHooked = true;
  const MAIL = /[\\w.+-]+@[\\w-]+\\.[\\w.]+/g, TEL = /(?:\\+?\\d[\\s.-]?){9,}/g;
  const clean = (v, d = 0) => {
    if (v === null || v === undefined) return v;
    if (typeof v === 'string') return v.replace(MAIL, '<email>').replace(TEL, '<tel>').slice(0, 120);
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    if (typeof v === 'function') return '[function]';
    if (d > 3) return '[…]';
    if (Array.isArray(v)) return v.slice(0, 5).map((x) => clean(x, d + 1));
    if (typeof v === 'object') { const o = {}; Object.keys(v).slice(0, 40).forEach((k) => { if (!/^gtm\\.(uniqueEventId|start)$/.test(k)) o[k] = clean(v[k], d + 1); }); return o; }
    return String(v);
  };
  const seen = new WeakMap();
  const scan = () => {
    for (const [name, layer] of [['dataLayer', window.dataLayer], ['adobeDataLayer', window.adobeDataLayer]]) {
      if (!Array.isArray(layer)) continue;
      const from = seen.get(layer) || 0;
      for (let i = from; i < layer.length; i++) {
        const e = layer[i];
        let ev = null, data = e;
        if (e && typeof e === 'object' && !Array.isArray(e) && e[0] !== undefined && typeof e.length === 'number') {
          // gtag() → objet Arguments
          if (e[0] === 'event') { ev = String(e[1]); data = e[2] || {}; } else continue;
        } else if (e && typeof e === 'object') ev = e.event || null;
        if (typeof ev === 'string' && /^gtm\\./.test(ev)) continue;
        try { window.__tmReport({ layer: name, event: ev, data: clean(data), url: location.href }); } catch (_) {}
      }
      seen.set(layer, layer.length);
    }
  };
  setInterval(scan, 250);
  addEventListener('pagehide', scan);
})();`;

// Hits analytics lisibles depuis la requête
function parseHit(req) {
  const url = req.url();
  const out = [];
  let u; try { u = new URL(url); } catch (_) { return out; }
  const q = u.searchParams;
  if (q.get('v') === '2' && /^G-/.test(q.get('tid') || '')) {
    const base = { tool: 'GA4', id: q.get('tid'), host: u.hostname, gcs: q.get('gcs') };
    const body = req.postData() || '';
    const lines = body.split('\n').filter((l) => /(^|&)en=/.test(l));
    // v0.37.23 : produits, devise et valeur de l'envoi (parcours de conversion) : paramètres communs dans l'URL, propres à l'événement dans chaque ligne
    const ec = (l) => { const p = new URLSearchParams(`${u.search.slice(1)}&${l || ''}`); return { items: /(^|&)pr1=/.test(l || '') || q.has('pr1'), currency: p.get('cu') || p.get('ep.currency') || null, value: p.get('epn.value') ?? p.get('ep.value') ?? null }; };
    if (lines.length) lines.forEach((l) => out.push({ ...base, event: new URLSearchParams(l).get('en'), ...ec(l) }));
    else if (q.get('en')) out.push({ ...base, event: q.get('en'), ...ec('') });
  } else if (/\/b\/ss\//.test(u.pathname)) {
    const p = new URLSearchParams(u.search + '&' + (req.postData() || ''));
    out.push({ tool: 'Adobe Analytics', id: u.pathname.split('/')[3], host: u.hostname, event: p.get('pe') ? `link:${p.get('pev2') || p.get('pe')}` : 'page view', events: p.get('events') || null, pageName: p.get('pageName') || null });
  } else if (/\/ee\/.*\/v1\/(interact|collect)|edge\.adobedc\.net/.test(url)) {
    try { (JSON.parse(req.postData() || '{}').events || []).forEach((e) => out.push({ tool: 'Adobe Web SDK', host: u.hostname, event: (e.xdm && e.xdm.eventType) || 'event' })); } catch (_) { /* corps illisible */ }
  } else if (/\/event$/.test(u.pathname) && (q.has('s') || q.has('idclient'))) {
    // v0.38.0 : Piano Analytics (collecte sur son domaine ou sur un relais du site) : { events: [{ name, data }] }
    try { (JSON.parse(req.postData() || '{}').events || []).forEach((e) => { if (e && e.name) out.push({ tool: 'Piano Analytics', id: q.get('s'), host: u.hostname, event: String(e.name) }); }); } catch (_) { /* corps illisible : relevé comme envoi non lu */ }
  } else if (/facebook\.com\/tr/.test(url) && q.get('ev')) {
    out.push({ tool: 'Meta', id: q.get('id'), host: u.hostname, event: q.get('ev') });
  // v0.37.23 : Google Ads (conversion ; le remarketing de chaque page est marqué comme tel), Floodlight, TikTok, Pinterest
  } else if ((/googleadservices\.com$|googleads\.g\.doubleclick\.net$/.test(u.hostname) && /\/pagead\/(conversion|viewthroughconversion)\//.test(u.pathname)) || (/\/ccm\/collect|\/pagead\/1p-conversion\//.test(u.pathname) && /^AW-/.test(q.get('tid') || ''))) {
    const n = (u.pathname.match(/\/(\d{6,})\/?/) || [])[1]; const id = n ? `AW-${n}` : q.get('tid');
    out.push({ tool: 'Google Ads', id, host: u.hostname, event: /viewthroughconversion/.test(u.pathname) ? 'remarketing' : q.get('en') || 'conversion' });
  } else if (/fls\.doubleclick\.net$/.test(u.hostname) || /\/activityi?;/.test(u.pathname)) {
    const m = (k) => (u.pathname.match(new RegExp(`;${k}=([^;?]+)`)) || [])[1] || null;
    out.push({ tool: 'Floodlight', id: m('src') ? `DC-${m('src')}` : null, host: u.hostname, event: [m('type'), m('cat')].filter(Boolean).join('/') || 'activity' });
  } else if (/analytics\.tiktok\.com$/.test(u.hostname) && /\/api\/v2\/pixel/.test(u.pathname)) {
    try { const b = JSON.parse(req.postData() || '{}'); if (b.event) out.push({ tool: 'TikTok', id: (b.context && b.context.pixel && b.context.pixel.code) || null, host: u.hostname, event: b.event }); } catch (_) { /* corps illisible */ }
  } else if (/ct\.pinterest\.com$/.test(u.hostname) && q.get('event')) {
    out.push({ tool: 'Pinterest', id: q.get('tid'), host: u.hostname, event: q.get('event') });
  }
  return out;
}

const VISITOR_COOKIES = /^(_ga|_ga_[A-Z0-9]+|FPID|AMCV_.+|s_ecid|_fbp|_gcl_au|s_vi|_pk_id\..+|_pcid|atuserid)$/;

// v0.38.0 : envoi d'un outil connu dont on ne sait pas lire le contenu. Sert à ne jamais dire « aucun envoi » à tort dans les tests guidés
function unreadHit(req) {
  if (!['xhr', 'fetch', 'ping', 'image', 'other', 'beacon'].includes(req.resourceType())) return null;
  let v; try { v = require('./vendors').resolveVendor(req.url()); } catch (_) { return null; }
  return v && v.source !== 'fallback' && /^(Analytics|Ads)$/.test(v.category || '') ? v.tool : null;
}

/**
 * @param {import('playwright').BrowserContext} context
 * @param {object} opts { startUrl, log, shouldStop() }
 */
async function recordJourney(context, { startUrl, log = console.log, shouldStop = () => false, maxMinutes = 30, onTick = null }) {
  const t0 = Date.now();
  const pushes = []; const hits = []; const unread = []; const steps = []; const hosts = {};
  let lastUrl = null;

  await context.exposeBinding('__tmReport', (_src, d) => {
    pushes.push({ t: Date.now() - t0, ...d });
    if (d.event) log(`  ● ${d.layer === 'adobeDataLayer' ? 'ACDL' : 'dataLayer'} → ${d.event}`);
  });
  await context.addInitScript(INIT);

  const page = await context.newPage();
  const step = (url) => {
    if (url === lastUrl || !/^https?:/.test(url)) return;
    lastUrl = url;
    const u = new URL(url);
    steps.push({ t: Date.now() - t0, url, host: u.hostname, route: u.pathname + (u.hash || ''), gl: u.searchParams.has('_gl') });
    if (!hosts[u.hostname]) hosts[u.hostname] = { first: url, banner: null, cmp: null };
    log(`▸ ${u.hostname}${u.pathname}${u.hash || ''}`);
  };
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) step(f.url()); });
  page.on('request', (req) => {
    const read = parseHit(req);
    if (!read.length && unread.length < 1000) { const tool = unreadHit(req); if (tool) unread.push({ t: Date.now() - t0, tool }); }
    for (const h of read) { hits.push({ t: Date.now() - t0, url: page.url(), ...h }); log(`  ◆ ${h.tool} → ${h.event}`); }
  });
  // Routes SPA en hash (#/…) : pas de navigation → on surveille l'URL
  const poll = setInterval(() => { try { step(page.url()); } catch (_) { /* page fermée */ } }, 500);

  await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => log(`  ⚠️  ${e.message.split('\n')[0]}`));
  log('👉 Navigue dans la fenêtre (tunnel, formulaires, autres sous-domaines). Ferme la fenêtre ou clique « Terminer » quand c\'est fini.');

  // Bandeau réaffiché sur un nouveau domaine ? (consentement non partagé entre sous-domaines)
  const checked = new Set();
  let closed = false;
  page.on('close', () => { closed = true; });
  context.on('close', () => { closed = true; });
  while (!closed && !shouldStop() && Date.now() - t0 < maxMinutes * 60000) {
    await new Promise((r) => setTimeout(r, 1500));
    if (onTick) { try { onTick({ t0, pushes, hits, unread }); } catch (_) { /* le suivi en direct ne bloque jamais l'enregistrement */ } }
    try {
      const h = new URL(page.url()).hostname;
      if (hosts[h] && !checked.has(h)) {
        checked.add(h);
        await new Promise((r) => setTimeout(r, 2500));
        const cmp = await detectCmp(page).catch(() => null);
        hosts[h].cmp = cmp ? cmp.name : null;
        hosts[h].banner = await bannerVisible(page).catch(() => null);
        if (steps.length > 1 && hosts[h].banner) log(`  ⚠️  Bandeau de consentement affiché sur ${h}`);
      }
    } catch (_) { /* page en navigation */ }
  }
  clearInterval(poll);
  const cookies = await context.cookies().catch(() => []);
  const res = { ...analyze({ startUrl, steps, pushes, hits, hosts, cookies, durationMs: Date.now() - t0 }), t0 };
  res.timeline.unread = unread;
  return res;
}

function analyze({ startUrl, steps, pushes, hits, hosts, cookies, durationMs }) {
  const root = rootOf(new URL(startUrl).hostname);
  const hostList = Object.keys(hosts);
  const roots = [...new Set(hostList.map(rootOf))];

  // Cookies visiteur : posés sur la racine (.site.fr → partagés entre sous-domaines) ou sur un seul hôte
  const visitor = cookies.filter((c) => VISITOR_COOKIES.test(c.name)).map((c) => ({
    name: c.name, domain: c.domain, shared: c.domain.startsWith('.') && rootOf(c.domain.replace(/^\./, '')) === c.domain.replace(/^\./, ''),
  }));

  const checks = [];
  if (hostList.length > 1) {
    const reshown = hostList.slice(1).filter((h) => hosts[h].banner);
    checks.push({ id: 'consent_shared', label: 'Consentement conservé entre domaines', status: reshown.length ? 'ko' : 'ok',
      evidence: reshown.length ? `Bandeau réaffiché sur ${reshown.join(', ')} après le choix fait sur ${hostList[0]}` : `Pas de bandeau réaffiché sur ${hostList.slice(1).join(', ')}` });
    const notShared = visitor.filter((c) => !c.shared && /^(_ga|FPID|AMCV_|s_ecid)/.test(c.name));
    checks.push({ id: 'visitor_shared', label: 'ID visiteur partagé entre sous-domaines', status: !visitor.length ? 'à vérifier' : notShared.length ? 'ko' : 'ok',
      evidence: !visitor.length ? 'Aucun cookie visiteur relevé' : notShared.length ? `Posé sur un seul hôte : ${notShared.map((c) => `${c.name} (${c.domain})`).join(', ')} → un même visiteur compté plusieurs fois` : `Posé sur la racine : ${[...new Set(visitor.map((c) => `${c.name} (${c.domain})`))].slice(0, 4).join(', ')}` });
    const perHost = {};
    hits.filter((h) => h.tool === 'GA4').forEach((h) => { const host = new URL(h.url).hostname; (perHost[host] = perHost[host] || new Set()).add(h.id); });
    const ids = [...new Set(Object.values(perHost).flatMap((s) => [...s]))];
    if (Object.keys(perHost).length > 1) checks.push({ id: 'same_property', label: 'Même propriété GA4 sur tous les domaines', status: ids.length === 1 ? 'ok' : 'partiel',
      evidence: Object.entries(perHost).map(([h, s]) => `${h} : ${[...s].join(', ')}`).join(' · ') });
  }
  if (roots.length > 1) {
    const crossSteps = steps.filter((s, i) => i > 0 && rootOf(s.host) !== rootOf(steps[i - 1].host));
    const withGl = crossSteps.filter((s) => s.gl);
    checks.push({ id: 'cross_domain', label: 'Suivi entre domaines (cross-domain)', status: !crossSteps.length ? 'à vérifier' : withGl.length === crossSteps.length ? 'ok' : 'ko',
      evidence: crossSteps.length ? `${withGl.length}/${crossSteps.length} passage(s) vers un autre domaine avec _gl (${crossSteps.map((s) => s.host).join(', ')})` : 'Pas de passage direct observé' });
  }

  // Événements réellement envoyés, par source
  const dlEvents = {};
  pushes.filter((p) => p.event).forEach((p) => {
    const k = p.event; const r = (dlEvents[k] = dlEvents[k] || { name: k, layer: p.layer, count: 0, routes: new Set(), keys: new Set(), samples: [] });
    r.count++; try { const u = new URL(p.url); r.routes.add(`${u.hostname}${u.pathname}${u.hash}`); } catch (_) { /* */ }
    Object.keys(p.data || {}).forEach((x) => x !== 'event' && r.keys.add(x));
    if (r.samples.length < 2) r.samples.push(p.data);
  });
  const hitEvents = {};
  hits.forEach((h) => { const k = `${h.tool}|${h.event}`; const r = (hitEvents[k] = hitEvents[k] || { tool: h.tool, name: h.event, ids: new Set(), count: 0 }); r.count++; if (h.id) r.ids.add(h.id); });

  // Qualité : valeurs vides, [object Object], NaN, undefined dans les pushes
  const issues = [];
  const walk = (o, path, ev) => {
    if (o === '' || o === 'undefined' || o === 'NaN' || o === '[object Object]' || (typeof o === 'number' && Number.isNaN(o))) issues.push({ event: ev, path, value: String(o) });
    else if (o && typeof o === 'object') Object.entries(o).forEach(([k, v]) => walk(v, path ? `${path}.${k}` : k, ev));
  };
  pushes.filter((p) => p.event).forEach((p) => walk(p.data, '', p.event));

  return {
    schemaVersion: '0.1.0',
    kind: 'journey',
    url: startUrl,
    recordedAt: new Date().toISOString(),
    durationMs,
    hosts: hostList.map((h) => ({ host: h, ...hosts[h] })),
    steps,
    checks,
    events: {
      dataLayer: Object.values(dlEvents).map((r) => ({ ...r, routes: [...r.routes].slice(0, 8), keys: [...r.keys].slice(0, 30) })),
      hits: Object.values(hitEvents).map((r) => ({ ...r, ids: [...r.ids] })),
    },
    quality: [...new Map(issues.map((i) => [`${i.event}|${i.path}`, i])).values()].slice(0, 40),
    visitorCookies: visitor,
    // v0.37.23 : chronologie (poussées et envois horodatés) pour le parcours de conversion (core/conversion.js) ; valeurs déjà nettoyées (e-mails, téléphones masqués)
    timeline: {
      pushes: pushes.filter((p) => p.event).slice(0, 300).map((p) => ({ t: p.t, layer: p.layer, event: p.event, url: p.url, data: p.data })),
      hits: hits.slice(0, 600).map((h) => ({ t: h.t, tool: h.tool, id: h.id || null, event: h.event, url: h.url, gcs: h.gcs || null, items: h.items, currency: h.currency, value: h.value, events: h.events || null })),
    },
  };
}

module.exports = { recordJourney, analyze, parseHit, rootOf };

// Intègre un parcours enregistré au plan de marquage du même site : events réellement envoyés = existant
function mergeJourney(plan, journey) {
  const { matchExisting } = require('./equivalence');
  const { aliasesFor } = require('./tools');
  const { EVENTS } = require('./library');
  const names = new Set([...journey.events.dataLayer.map((e) => e.name), ...journey.events.hits.filter((h) => h.tool !== 'Adobe Analytics').map((h) => h.name)]);
  const routesOf = (n) => (journey.events.dataLayer.find((e) => e.name === n) || {}).routes || [];
  const todo = plan.events.filter((e) => ['none', 'equivalent', 'legacy_ua'].includes(e.existing.match));
  const { matches, used } = matchExisting(todo.map((e) => e.event), names, { aliasesFor, allCanonical: EVENTS.map((x) => x.name) });
  for (const e of todo) {
    const m = matches.get(e.event);
    if (!m || m.match === 'none') continue;
    if (e.existing.match !== 'none' && !['exact', 'variant', 'tool_alias'].includes(m.match)) continue; // ne dégrade pas un rapprochement existant
    e.existing = { ...m, sources: ['parcours enregistré'], sentOn: routesOf(m.name).slice(0, 5) };
    e.status = 'observed';
    e.seenOn = [...new Set([...(e.seenOn || []), ...routesOf(m.name).slice(0, 3)])].slice(0, 5);
  }
  const known = new Set(plan.events.flatMap((e) => e.existing.foundAs || []));
  const extra = [...names].filter((n) => !used.has(n) && !known.has(n) && !plan.events.some((e) => e.event === n));
  plan.existing.siteSpecific = plan.existing.siteSpecific || [];
  for (const n of extra) if (!plan.existing.siteSpecific.some((x) => x.name === n)) plan.existing.siteSpecific.push({ name: n, sources: ['parcours enregistré'], sentOn: routesOf(n).slice(0, 5) });
  plan.journeys = [...new Set([...(plan.journeys || []), journey.id])];
  plan.multiDomain = journey.checks;
  return plan;
}

module.exports.mergeJourney = mergeJourney;
