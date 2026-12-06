// report.js — Rapport client d'avant-vente « Audit consentement & tracking — <domaine> »
// Format de la skill audit-avant-vente-tracking (références Macif / Yelloh Village) :
// Synthèse → axes → Recommandations → Notre accompagnement → Observations hors périmètre → Périmètre et limites → Annexe (preuves).
// Ordre des axes selon le profil agence : angle « media » (signaux publicitaires d'abord, conformité = risque)
// ou « conformite » (outils et consentement d'abord). Les constats sont normalisés (r.findings, core/profile.js)
// pour relier offres, score de prospection et mail d'approche.
// Règles : uniquement l'observé ; le déduit est marqué « à confirmer » ; aucune mention de l'outil ni de la méthode
// (hors Périmètre et limites) ; langage client ; pas d'emoji.
// Consent Mode (v0.32) : par balise. Basic = conforme à la règle attendue (pas de renvoi au DPO) ;
// Advanced = « configuration attendue ? » à valider avec le DPO ; jamais de recommandation de passer en Advanced.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } };
const list = (a) => (Array.isArray(a) ? a : []);
const join = (a) => { const x = [...new Set(list(a).filter(Boolean))]; return x.length <= 1 ? (x[0] || '') : `${x.slice(0, -1).join(', ')} et ${x[x.length - 1]}`; };
const cleanTool = (t) => String(t || '').replace(/\s*\(endpoint first-party\)/, '').replace(/\s*\(attribution\)/, '').replace(/^Bing Ads$/, 'Microsoft Ads (UET)').replace(/^Dwin$/, 'Awin (affiliation)'); // v0.37.14 : dwin1.com = Awin

// Familles en langage client
const FAMILY = {
  Analytics: { name: 'Mesure d\'audience', role: 'Mesurer la fréquentation et les parcours' },
  Ads: { name: 'Balises publicitaires', role: 'Mesurer et optimiser les campagnes, recibler les visiteurs' },
  'CRM/Email': { name: 'Outils d\'audiences et CRM', role: 'Identifier les visiteurs, alimenter les campagnes e-mail et la personnalisation' },
  CRO: { name: 'Analyse comportementale et tests', role: 'Enregistrer les sessions, tester des variantes de pages' },
  Personalisation: { name: 'Personnalisation', role: 'Adapter le contenu affiché au visiteur' },
  Fingerprint: { name: 'Identification de l\'appareil', role: 'Reconnaître le navigateur sans cookie' },
  Media: { name: 'Contenus intégrés', role: 'Afficher des vidéos ou publications de plateformes tierces, qui déposent leurs propres traceurs' },
};
const familyOf = (cat) => FAMILY[cat] || { name: cat || 'Autre', role: '' };
const COOKIE_CAT = { 'Google Analytics': 'Analytics', 'Google Analytics (server-side)': 'Analytics', Piano: 'Analytics', Wizaly: 'Analytics', 'Adobe ECID': 'Analytics', 'Adobe AAM/ECID (tiers)': 'Ads', Contentsquare: 'CRO', 'MS Clarity': 'CRO', Hotjar: 'CRO', 'AB Tasty': 'CRO', Optimizely: 'CRO', 'Zeta Global': 'CRM/Email', Klaviyo: 'CRM/Email', Nosto: 'Personalisation', 'YouTube (vidéo intégrée)': 'Media' };
const WEIGHT = { 'Élevé': 3, Moyen: 2, Faible: 1 };
// v0.37.4 : GA4 et Google Ads séparés (avant, « Google Analytics » et « Google Ads » donnaient tous deux « google » : cookies _ga attribués à Google Ads)
const brand = (t) => /bing|uet|microsoft ads/i.test(t) ? 'msads' : /floodlight|campaign manager/i.test(t) ? 'floodlight' : /^ga4\b|google analytics|google signals/i.test(t) ? 'ga4' : /google ads|adwords/i.test(t) ? 'gads' : cleanTool(t).toLowerCase().replace(/\s*(pixel|ads|insight|analytics|global|\(.*\))\s*/g, ' ').trim().split(' ')[0];

// v0.37.17 : balises Google Ads / Floodlight qui partent après acceptation sans état ad_user_data ni ad_personalization (tous leurs envois)
function adSignalsUnset(s) {
  const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
  const a = (s.scenarios || {}).accept || {}; const t0 = a.consentAt ? Date.parse(a.consentAt) : 0;
  const per = {}; let seen = 0;
  // 2e caractère de chaque paire du gcd = (déclaré << 4) | (défaut << 2) | mise à jour ; 2 = refusé, 3 = accordé (décodage thyngster.com, comme core/consent.js)
  const set = (c) => { const b = A.indexOf(c); return b >= 0 && [(b >> 4) & 3, (b >> 2) & 3, b & 3].some((v) => v >= 2); };
  list(a.googleHits).forEach((h) => {
    const g = String(h.gcd || ''); if (!(g.length === 10 || g.length === 12) || Date.parse(h.time) < t0) return;
    const dest = /^DC-/.test(h.tid || '') || /fls\.doubleclick\.net$/.test(h.host || '') ? 'Floodlight' : /^AW-/.test(h.tid || '') || /googleads\.g\.doubleclick\.net$|googleadservices\.com$/.test(h.host || '') ? 'Google Ads' : null;
    if (!dest) return; seen++;
    const key = h.tid && !/x{3,}/i.test(h.tid) ? `${dest} ${h.tid}` : dest;
    const o = (per[key] = per[key] || { n: 0, unset: 0 }); o.n++; if (!(set(g[6]) && set(g[8]))) o.unset++;
  });
  return seen ? Object.entries(per).filter(([, o]) => o.unset && o.unset === o.n).map(([k]) => k) : null;
}

// v0.37.14 : conteneurs GTM servis depuis le domaine du site (Google Tag Gateway ou chargeur d'un relais server-side), relevés par capture.js
function tmsFirstParty(s) {
  const all = Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.tmsFirstParty));
  const ids = [...new Set(all.map((x) => x.id).filter(Boolean))]; const hosts = [...new Set(all.map((x) => x.host))];
  const gtgSite = Object.values((s || {}).scenarios || {}).flatMap((x) => list(x.gtgHealth)).some((x) => hosts.includes(x.host));
  return all.length ? { ids, hosts, gtg: gtgSite || all.some((x) => x.gtg) } : null;
}

// v0.37.28 : étapes du parcours cible, mêmes noms et même ordre partout (page d'audit, rapport, offres, validation, suivi)
const AXN = { consent: 'Conformité', cm: 'Consent Mode', ads: 'Signaux de conversion', collect: 'Collecte first-party', perf: 'Performances et tests' };
const STEP_ORDER = [AXN.consent, AXN.cm, AXN.ads, AXN.collect, AXN.perf];
// Statut d'une étape, même échelle que les niveaux des constats : Élevé = prioritaire, Moyen = à traiter, Faible ou à confirmer = à vérifier
const STATUS = { prioritaire: ['h', 'Prioritaire'], 'à traiter': ['m', 'À traiter'], 'à vérifier': ['l', 'À vérifier'], 'en place': ['ok', 'En place'], 'sans objet': ['na', 'Sans objet'] };

function buildReport(s, profile) {
  const P = profile || require('./profile').load();
  const angle = P.angle === 'conformite' ? 'conformite' : 'media';
  const m = s.measurement || {};
  const tr = m.trackers || {};
  // ---------- Chiffrage (estimations sourcées, recalables) ----------
  const L = m.loss || {};
  const lossV = L.visits && L.visits.range ? L.visits.range : null;
  const pctR = (r) => (Math.round(r[0] * 100) === Math.round(r[1] * 100) ? `${Math.round(r[1] * 100)} %` : `${Math.round(r[0] * 100)} – ${Math.round(r[1] * 100)} %`);
  const lossTxt = lossV && lossV[1] > 0 ? `≈ ${pctR(lossV)} des visites absentes de la mesure, ${L.calibrated ? 'selon le taux de refus du site' : 'selon le taux de refus moyen publié en France, à recaler'}` : null;
  const safariShareTxt = L.visitorId && L.visitorId.share > 0 ? `≈ ${Math.round(L.visitorId.share * 100)} % du trafic, ${L.calibrated && L.inputs && L.inputs.safariPct != null ? 'part Safari / iOS du site' : 'part moyenne de Safari / iOS en France'}` : null;
  const safariTxt = safariShareTxt ? `identifiant visiteur limité à 7 jours sur ${safariShareTxt}` : null;

  const checks = Object.fromEntries(list((m.combo || {}).checks).map((c) => [c.id, c]));
  // v0.37.6 : bandeau maison reconnu à l'analyse (s.cmp) mais pas par son nom pendant le scan
  const cmp = Object.values(s.scenarios || {}).map((x) => x.cmp).find(Boolean) || (s.cmp && s.cmp.name ? (s.cmp.identified === false ? 'maison' : s.cmp.name) : null);
  const domain = host(s.url);
  const refuseTested = Array.isArray(tr.afterRefuse);
  // Indices d'exemption propres à chaque outil (calculés à l'analyse : cookie _pprv Piano, mode /anonymize/ Wizaly…)
  const exemptHint = (t) => list((m.loss || {}).byTool).some((x) => brand(x.tool) === brand(t) && /exempté probable/.test(x.hint || ''));

  // ---------- Axe 1 : outils × situations de consentement ----------
  const tools = new Map();
  const touch = (name, cat) => {
    const k = brand(name);
    if (!tools.has(k)) tools.set(k, { tool: cleanTool(name), category: cat, pre: null, refuse: null, origin: null, cookiesPre: [], cookiesRefuse: [] });
    const t = tools.get(k); if (!t.category && cat) t.category = cat; return t;
  };
  list((m.tags || {}).tools).forEach((t) => { const x = touch(t.tool, t.category); if (t.loadedBy && t.loadedBy !== 'code de la page' && !/non résolu/.test(t.loadedBy)) x.origin = t.loadedBy; });
  list(tr.preConsent).forEach((t) => { const x = touch(t.tool, t.category); x.pre = t; });
  list(tr.afterRefuse).forEach((t) => { const x = touch(t.tool, t.category); x.refuse = t; });
  list(tr.preConsentCookielessPings).forEach((t) => { const x = touch(t.tool, /ads/i.test(t.tool) ? 'Ads' : 'Analytics'); x.ping = t.pings; });
  list(tr.afterRefuseCookielessPings).forEach((t) => { const x = touch(t.tool, /ads/i.test(t.tool) ? 'Ads' : 'Analytics'); x.pingRefuse = t.pings; });
  list(tr.cookiesPreConsent).forEach((c) => { const x = touch(c.tool, COOKIE_CAT[c.tool] || 'Ads'); x.cookiesPre = c.names; });
  list(tr.cookiesAfterRefuse).forEach((c) => { const x = touch(c.tool, COOKIE_CAT[c.tool] || 'Ads'); x.cookiesRefuse = c.names; });
  // v0.37.15 : cookies tiers d'un outil publicitaire reconnu par son domaine (ex. guid sur .mountain.com = MNTN), présents en fin de scénario
  // « sans choix du visiteur » et rattachés à aucun outil par l'analyse : dépôt sans consentement (aucun clic n'a eu lieu)
  {
    const { resolveVendor: rv } = require('./vendors');
    const known = new Set([...list(tr.cookiesPreConsent), ...list(tr.cookiesAfterRefuse)].flatMap((c) => list(c.names)));
    const by = {};
    list(((s.scenarios || {}).preconsent || {}).cookies).forEach((c) => {
      const d = String(c.domain || '').replace(/^\./, '').toLowerCase();
      if (!d || d === domain || d.endsWith('.' + domain) || known.has(c.name) || /^(__cf_bm|__cflb|_cfuvid|cf_clearance)$/.test(c.name)) return; // cookies anti-bot Cloudflare exclus
      let v; try { v = rv(`https://${d}/`); } catch (_) { return; }
      if (!v || v.source === 'fallback' || v.category !== 'Ads' || /google|doubleclick/i.test(`${v.tool} ${d}`)) return;
      (by[v.tool] = by[v.tool] || new Set()).add(c.name);
    });
    Object.entries(by).forEach(([tool, names]) => { const x = touch(tool, 'Ads'); if (!x.cookiesPre.length) x.cookiesPre = [...names]; });
  }
  // Après acceptation : outils reconnus dans les hits + partenaires appelés seulement après le consentement
  const { resolveVendor } = require('./vendors');
  list(s.newHostsAfterAccept).forEach((h) => { const v = resolveVendor(`https://${h}/`); if (FAMILY[v.category]) { const x = touch(v.tool, v.category); x.accept = true; } });
  list((m.tags || {}).tools).forEach((t) => { const x = tools.get(brand(t.tool)); if (x) x.accept = true; });
  const all = [...tools.values()].filter((t) => FAMILY[t.category]);
  // Collecte Google « sans cookie » avant choix (Consent Mode Advanced) : pas une collecte sans consentement au sens strict
  const sit = (hit, cookies) => (hit ? `Collecte${hit.proof && hit.proof.afterPageStartMs != null ? ` dès ${(hit.proof.afterPageStartMs / 1000).toFixed(1).replace('.', ',')} s` : ''}${hit.proof && hit.proof.page ? ` sur ${hit.proof.page}` : ''}${cookies.length ? `, cookie ${cookies.slice(0, 2).join(', ')}` : ''}` : cookies.length ? `Cookie déposé (${cookies.slice(0, 2).join(', ')})` : 'Rien');
  const rows1 = all.map((t) => {
    const preBad = !!(t.pre || t.cookiesPre.length);
    // v0.37.14 : cookie présent en fin de scénario refus, sans aucun envoi ni rien avant le choix : rien ne prouve qu'il a été posé après le clic → à vérifier
    const cookieCheck = !!(refuseTested && !t.refuse && t.cookiesRefuse.length && !preBad);
    const refBad = !!(t.refuse || (t.cookiesRefuse.length && !cookieCheck));
    const analytics = t.category === 'Analytics' && !/google analytics|ga4/i.test(t.tool);
    const verdict = !preBad && !refBad ? (t.ping || t.pingRefuse ? 'Pings sans cookie : à valider avec le DPO' : cookieCheck ? 'Cookie après refus : à vérifier' : refuseTested ? 'Conforme' : 'Conforme sans choix · refus non testé')
      : analytics ? (exemptHint(t.tool) ? 'Exemption probable, à confirmer' : 'Exemption à confirmer')
        : 'Non conforme';
    return { ...t, family: familyOf(t.category), preTxt: !preBad && t.ping ? `Ping sans cookie (×${t.ping})` : sit(t.pre, t.cookiesPre), refTxt: !refuseTested ? 'Non testé' : !refBad && t.pingRefuse ? `Ping sans cookie (×${t.pingRefuse})${cookieCheck ? ` · cookie ${t.cookiesRefuse.slice(0, 2).join(', ')} présent en fin de parcours, à vérifier` : ''}` : cookieCheck ? `Cookie présent en fin de parcours (${t.cookiesRefuse.slice(0, 2).join(', ')}) : à vérifier` : sit(t.refuse, t.cookiesRefuse), verdict, bad: preBad || refBad, analytics, cookieCheck };
  });
  const famRows = Object.values(rows1.reduce((acc, r) => {
    const k = r.family.name;
    (acc[k] = acc[k] || { family: r.family, tools: [], pre: [], ref: [], verdicts: new Set() });
    acc[k].tools.push(r.tool); if (r.preTxt !== 'Rien' && !/^Ping/.test(r.preTxt)) acc[k].pre.push(r.tool); (acc[k].ping = acc[k].ping || []); if (/^Ping/.test(r.preTxt)) acc[k].ping.push(r.tool);
    (acc[k].refPing = acc[k].refPing || []); if (refuseTested && /^Ping/.test(r.refTxt)) acc[k].refPing.push(r.tool); else if (refuseTested && r.cookieCheck) (acc[k].refCheck = acc[k].refCheck || []).push(r.tool); else if (refuseTested && r.refTxt !== 'Rien') acc[k].ref.push(r.tool);
    if (refuseTested && r.cookieCheck && /^Ping/.test(r.refTxt)) (acc[k].refCheck = acc[k].refCheck || []).push(r.tool);
    (acc[k].acc = acc[k].acc || []); if (r.accept) acc[k].acc.push(r.tool);
    acc[k].verdicts.add(r.verdict); return acc;
  }, {})).map((f) => ({
    family: f.family.name, role: f.family.role, tools: join(f.tools),
    pre: [f.pre.length ? `Actif : ${join(f.pre)}` : null, (f.ping || []).length ? `Ping sans cookie : ${join(f.ping)}` : null].filter(Boolean).join(' · ') || 'Rien',
    ref: !refuseTested ? 'Non testé' : [f.ref.length ? `Actif : ${join(f.ref)}` : null, (f.refPing || []).length ? `Ping sans cookie : ${join(f.refPing)}` : null, (f.refCheck || []).length ? `Cookie à vérifier : ${join(f.refCheck)}` : null].filter(Boolean).join(' · ') || 'Rien',
    acc: (f.acc || []).length ? `${f.acc.length} actif(s)` : 'Rien observé',
    verdict: f.verdicts.has('Non conforme') ? 'Non conforme' : [...f.verdicts].find((v) => /Exemption/.test(v)) || [...f.verdicts].find((v) => /Pings/.test(v)) || [...f.verdicts][0],
  }));
  const attention = rows1.filter((r) => r.bad).map((r) => ({
    tool: r.tool,
    what: [r.pre || r.cookiesPre.length ? `Sans choix du visiteur : ${r.preTxt.toLowerCase()}` : null, refuseTested && (r.refuse || r.cookiesRefuse.length) ? `Après refus : ${r.refTxt.toLowerCase()}` : null, r.origin ? `Chargé par ${r.origin}` : null].filter(Boolean).join('. '),
    why: r.category === 'Media' ? 'Lecteur vidéo standard : traceurs déposés dès l\'affichage, sans consentement. Utiliser le mode sans cookie (youtube-nocookie.com) ou bloquer la vidéo avant le choix.' : r.analytics ? 'Une mesure d\'audience peut être exemptée de consentement si elle respecte les conditions CNIL (finalité strictement statistique, données non croisées, durée limitée). À vérifier.'
      : r.category === 'Ads' ? 'Dépôt et lecture de traceurs publicitaires sans consentement : non conforme à l\'article 82 de la loi Informatique et Libertés.'
        : r.category === 'CRM/Email' ? 'Identification du visiteur sans consentement : non conforme, risque élevé (données réutilisées en CRM).'
          : 'Traceur soumis à consentement, actif sans choix du visiteur.',
    level: r.analytics || r.category === 'CRO' || r.category === 'Media' ? 'Moyen' : 'Élevé',
  }));
  // Balises publicitaires dont seul le script se charge sans choix : pas une preuve de collecte, à confirmer
  const loadedOnly = rows1.filter((r) => r.category === 'Ads' && !r.bad && list(tr.preConsentLoadedOnly).some((t) => brand(t) === brand(r.tool)));
  loadedOnly.forEach((r) => attention.push({
    tool: r.tool,
    what: 'Sans choix du visiteur : script chargé, aucun envoi de données observé sur les pages visitées.',
    why: 'Le chargement seul ne prouve pas une collecte. Vérifier que la balise n\'envoie rien et ne dépose rien avant le choix du visiteur.',
    level: 'Moyen',
  }));
  // v0.37.14 : cookie relevé en fin de scénario refus sans aucun envoi observé → à vérifier, jamais « non conforme »
  rows1.filter((r) => r.cookieCheck).forEach((r) => attention.push({
    tool: r.tool,
    what: `Après refus : cookie ${r.cookiesRefuse.slice(0, 2).join(', ')} présent en fin de parcours, sans envoi de données observé.`,
    why: 'Rien ne montre qu\'il a été posé après le clic « Tout refuser » : il peut venir d\'une balise qui ignore le refus, ou d\'un dépôt juste avant le clic. À vérifier en rejouant un refus.',
    level: 'Moyen',
  }));
  // Pings Google sans cookie (Consent Mode Advanced) : à signaler explicitement, souvent non arbitré avec la CNIL / le DPO
  const pingTools = [...new Set([...list(tr.preConsentCookielessPings), ...list(tr.afterRefuseCookielessPings)].map((x) => cleanTool(x.tool)))];
  // v0.37.24 : où partent les pings sans cookie avant le choix / après refus. GA4 vers le relais du site (pas visible au-delà) ≠ envoi direct à Google ;
  // pings /ccm/collect de la balise Google (sans identifiant) vers le domaine publicitaire de Google
  const gBefore = ['preconsent', 'refuse'].flatMap((k) => list(((s.scenarios || {})[k] || {}).googleHits)).filter((h) => /^G1[01]0/.test(h.gcs || ''));
  const gHost = (h) => /google|doubleclick/.test(h.host || '');
  const ga4Relay = [...new Set(gBefore.filter((h) => /^G-/.test(h.tid || '') && !gHost(h)).map((h) => h.host))];
  const ga4Direct = gBefore.some((h) => /^G-/.test(h.tid || '') && gHost(h));
  const relayOnly = ga4Relay.length > 0 && !ga4Direct;
  const ccmBefore = gBefore.some((h) => /\/ccm\/collect/.test(h.path || '') && !h.tid && gHost(h));
  const googlePing = pingTools.filter((t) => !/microsoft/i.test(t));
  const msPing = pingTools.filter((t) => /microsoft/i.test(t));
  if (msPing.length) attention.push({
    tool: join(msPing),
    what: `Envoi à Microsoft sans choix du visiteur${list(tr.afterRefuseCookielessPings).some((x) => /microsoft/i.test(x.tool)) ? ', et après « Tout refuser »' : ''}, avec le consentement publicitaire signalé comme refusé (asc=D).`,
    why: 'Aucun cookie Microsoft n\'a été observé à ce stade, mais des informations sur la page vue sont transmises. À faire valider par le DPO, ou à bloquer jusqu\'au choix du visiteur.',
    level: 'Moyen',
  });
  if (googlePing.length && relayOnly) attention.push({
    tool: join(googlePing),
    what: `Sans choix du visiteur${list(tr.afterRefuseCookielessPings).some((x) => !/microsoft/i.test(x.tool)) ? ', et après « Tout refuser »' : ''}, pings « sans cookie » du Consent Mode Advanced (gcs=G100) : GA4 vers le relais server-side du site (${ga4Relay.join(', ')})${ccmBefore ? ', et balise Google vers le domaine publicitaire de Google (/ccm/collect, page vue)' : ''}.`,
    why: `Aucun cookie n'est lu ni déposé. Les envois GA4 arrivent sur le relais du site : ce qu'il transmet ensuite à Google n'est pas visible depuis le navigateur.${ccmBefore ? ' Les pings de la balise Google arrivent, eux, directement chez Google (adresse de la page, référent, horodatage, navigateur, et l\'adresse IP inhérente à toute requête).' : ''} La CNIL ne s'est pas prononcée sur ce mode : il doit être validé par le DPO, ou remplacé par le mode Basic.`,
    level: 'Moyen',
  });
  else if (googlePing.length) attention.push({
    tool: join(googlePing),
    what: `Envoi à Google dès l'arrivée, sans choix du visiteur${list(tr.afterRefuseCookielessPings).some((x) => !/microsoft/i.test(x.tool)) ? ', et après « Tout refuser »' : ''} : pings « sans cookie » du Consent Mode Advanced (gcs=G100).`,
    why: 'Aucun cookie n\'est lu ni déposé, mais chaque page vue est transmise à Google (adresse de la page, référent, horodatage, navigateur, et l\'adresse IP inhérente à toute requête). La CNIL ne s\'est pas prononcée sur ce mode : il doit être validé par le DPO, ou remplacé par le mode Basic.',
    level: 'Moyen',
  });
  attention.sort((a, b) => (a.level === b.level ? 0 : a.level === 'Élevé' ? -1 : 1));
  const nonConf = rows1.filter((r) => r.verdict === 'Non conforme');
  const level1 = nonConf.some((r) => ['Ads', 'CRM/Email'].includes(r.category)) ? 'Élevé' : rows1.some((r) => r.bad) ? 'Moyen' : 'Faible';

  // ---------- Axe 2 : Consent Mode v2 ----------
  const SIG = { ad_storage: 'Stockage publicitaire', analytics_storage: 'Stockage mesure d\'audience', ad_user_data: 'Envoi de données utilisateur à Google', ad_personalization: 'Personnalisation publicitaire' };
  const DEF = { denied: ['Refusé', 'Conforme'], granted: ['Accordé par défaut', 'Non conforme'], absent: ['Absent', 'Manquant'], 'non défini': ['Non défini', 'Manquant'] };
  const cd = m.consentDefault || null;
  // v0.37.17 : sans aucune balise Google avant le choix (Basic), un signal sans état par défaut mais mis à jour à l'acceptation est transmis à Google, pas « manquant » ;
  // analytics_storage est sans objet quand aucune balise Google Analytics n'est observée
  const basicOnly = m.consentByDestination ? !Object.values(m.consentByDestination.destinations || {}).some((d) => d.pre > 0) : /Basic/.test(String(s.consentMode || ''));
  const noGa4 = !Object.keys((m.consentByDestination || {}).destinations || {}).includes('GA4') && !list(m.ga4Properties).length;
  const sigRows = cd ? Object.entries(SIG).map(([k, label]) => { const d = (cd[k] || {}).default || 'absent'; const [v, st] = k === 'analytics_storage' && noGa4 && !['denied', 'granted'].includes(d) ? ['Non défini', 'Sans objet'] : d === 'absent' && basicOnly ? ['Absent, mis à jour à l\'acceptation', 'Transmis à l\'acceptation'] : DEF[d] || [d, 'À qualifier']; return { signal: k, label, def: v, status: st }; }) : [];
  const missing = sigRows.filter((r) => !['Conforme', 'Transmis à l\'acceptation', 'Sans objet'].includes(r.status));
  const updOnly = sigRows.some((r) => r.status === 'Transmis à l\'acceptation');
  const unsetDest = adSignalsUnset(s);
  const cm = String(s.consentMode || '');
  const mode = /Advanced/.test(cm) ? 'Advanced' : /Basic/.test(cm) ? 'Basic' : /non conditionnés/.test(cm) ? 'non appliqué' : /SANS paramètre gcs/.test(cm) ? 'absent' : /pas de tag Google/.test(cm) ? 'sans objet' : null;
  // Consent Mode en place, sauf une balise Floodlight qui part sans état de consentement
  const floodlightOut = /sauf balise Floodlight/.test(cm);
  const floodlightIds = (cm.match(/sans état de consentement \(([^)]+)\)/) || [])[1] || '';
  const incoh = list((m.consentSequence || {}).incoherent);
  // Consent Mode par balise (GA4, Google Ads, Floodlight) — captures analysées à partir de la v0.32
  const cbd = m.consentByDestination || null;
  const cbdList = cbd ? Object.values(cbd.destinations || {}).filter((d) => d.verdict !== 'not_seen') : [];
  const advDest = cbd ? list(cbd.advanced) : [];
  const basicDest = cbd ? list(cbd.basic) : [];
  const anyAdv = mode === 'Advanced' || advDest.length > 0;
  const mixed = !!(cbd && cbd.mixed && cbdList.length > 1);
  const advName = advDest.length ? join(advDest) : 'Les balises Google';
  const DEST_SEQ = {
    advanced: (d) => `${d} envoie des signaux sans cookie (mode Advanced)`,
    basic: (d) => (d === 'Google Ads' && ccmBefore ? `${d} : la balise de conversion et de remarketing attend le choix, mais la balise Google envoie des pings sans cookie de page vue vers Google (/ccm/collect)` : `${d} n'envoie rien (mode Basic)`),
    advancedRelay: (d) => `${d} envoie des signaux sans cookie au relais server-side du site (mode Advanced)`,
    not_conditioned: (d) => `${d} part sans état de consentement`,
    granted_before: (d) => `${d} part avec un consentement accordé par défaut`,
    none: (d) => `${d} ne transmet aucun état de consentement`,
  };
  const seqTxt = [
    mixed ? `Avant tout choix : ${cbdList.map((d) => { const v = d.verdict === 'advanced' && d.dest === 'GA4' && relayOnly ? 'advancedRelay' : d.verdict; return DEST_SEQ[v] ? DEST_SEQ[v](d.dest) : null; }).filter(Boolean).join(' ; ')}.`
      : mode === 'Advanced' ? 'Avant tout choix, les balises Google envoient des signaux sans cookie (mode Advanced).' : mode === 'Basic' ? 'Avant tout choix, aucune balise Google ne part (mode Basic).' : mode === 'non appliqué' ? 'Des balises Google partent avant tout choix, sans paramètre de consentement.' : mode === 'absent' ? 'Les balises Google ne transmettent aucun état de consentement.' : null,
    floodlightOut ? `Exception : une balise Floodlight (Campaign Manager)${floodlightIds ? ` ${floodlightIds}` : ''} part avant tout choix sans état de consentement défini.` : null,
    incoh.length ? `Après acceptation, ${incoh.length} hit(s) repassent à un état moins permissif (${join(incoh.slice(0, 3).map((x) => `${x.gcs}${x.en ? ` sur ${x.en}` : ''}`))}) : la mise à jour du consentement n'est pas appliquée à toutes les balises.` : null,
  ].filter(Boolean);
  // v0.37.17 : « aucun état par défaut » sans effet en mode Basic quand les signaux sont transmis à l'acceptation
  const cmCheck = checks.consent_mode || {}; const cdCheck = (checks.consent_default || {}).status === 'ko' && basicOnly && updOnly && !missing.length ? { ...checks.consent_default, status: 'partiel' } : checks.consent_default || {};
  const level2 = anyAdv && !(['ko'].includes(cmCheck.status) || ['ko'].includes(cdCheck.status)) ? 'Moyen' : mode === 'sans objet' ? 'Faible' : ['ko'].includes(cmCheck.status) || ['ko'].includes(cdCheck.status) || mode === 'non appliqué' || mode === 'absent' ? 'Élevé' : missing.length || incoh.length || cmCheck.status === 'partiel' ? 'Moyen' : 'Faible';
  const conseq2 = [
    missing.some((r) => /ad_user_data|ad_personalization/.test(r.signal)) ? 'Les signaux ad_user_data et ad_personalization ne sont pas déclarés par défaut : depuis mars 2024, Google Ads limite alors les audiences et la mesure des conversions des visiteurs de l\'Espace économique européen.' : null,
    missing.some((r) => /storage/.test(r.signal)) ? 'Un état de stockage non déclaré par défaut laisse les balises Google décider seules avant le choix du visiteur.' : null,
    incoh.length ? 'Des conversions envoyées sans consentement complet sont perdues ou modélisées, alors que le visiteur a accepté.' : null,
    unsetDest && unsetDest.length ? `Après acceptation, ${join(unsetDest)} ${unsetDest.length > 1 ? 'partent' : 'part'} sans état de consentement (ni ad_user_data ni ad_personalization) : Google ne peut pas utiliser pleinement ces conversions et audiences pour les visiteurs de l'Espace économique européen, alors qu'ils ont accepté.` : null,
    updOnly && basicOnly && !missing.length ? 'Aucun état de consentement n\'est déclaré par défaut : les signaux sont transmis à Google au moment de l\'acceptation. Sans effet tant que les balises Google attendent le choix du visiteur (mode Basic) ; à déclarer si le mode évolue (à étudier avec votre DPO).' : null,
    // Consent Mode absent (v0.33.2) : balises bloquées par la CMP mais aucun état de consentement transmis à Google
    mode === 'absent' ? 'Les balises Google sont bloquées jusqu\'au choix du visiteur, mais ne transmettent aucun état de consentement : depuis mars 2024, Google Ads limite alors les audiences et la mesure des conversions des visiteurs de l\'Espace économique européen, et les refus ne sont pas modélisés. Le point concerne la performance publicitaire, pas la conformité.' : null,
    mode === 'Basic' && !anyAdv ? `Mode Basic : aucune donnée n'est envoyée à Google avant consentement ni après refus, conformément à la règle attendue. Les refus ne sont donc pas modélisés par Google${lossTxt ? ` (${lossTxt})` : ''}.` : null,
    mixed && basicDest.filter((d) => !(d === 'Google Ads' && ccmBefore)).length ? `${join(basicDest.filter((d) => !(d === 'Google Ads' && ccmBefore)))} : aucun envoi sans consentement (mode Basic), conforme à la règle attendue.` : null,
    basicDest.includes('Google Ads') && ccmBefore ? 'Google Ads : conversions et remarketing attendent le choix du visiteur, mais la balise Google envoie dès l\'arrivée des pings sans cookie de page vue vers le domaine publicitaire de Google (/ccm/collect, gcs=G100) : même arbitrage à faire valider par le DPO que le mode Advanced.' : null,
    anyAdv ? `${advName} : mode Advanced, des pings sans cookie partent ${relayOnly && advDest.every((d) => d === 'GA4') ? `vers le relais server-side du site (${ga4Relay.join(', ')}), qui peut les transmettre à Google,` : 'vers Google'} avant consentement et après refus ; Google les utilise pour modéliser les visites refusantes. Est-ce la configuration attendue ? La CNIL ne s'est pas prononcée sur ces envois : le choix doit être validé et documenté par le DPO. À défaut, le mode Basic n'envoie rien avant consentement.` : null,
  ].filter(Boolean);

  // ---------- Axe 3 : collecte server-side ----------
  const STATUS3 = { E: 'En place', D: 'En place', S3: 'En place', S2: 'Optimisable', C: 'Optimisable', B: 'Optimisable', S1: 'Optimisable', A: 'Optimisable' };
  const rows3 = [];
  list(m.collection).filter((c) => c.kind === 'analytics' || c.id === 'meta_capig').forEach((c) => {
    // v0.37.24 : identifiant fictif (G-12345678, G-XXXXXXXX) reconnu aussi sur les scans antérieurs
    const gen = [...new Set([...list(c.genericIds), ...list(c.ids).filter((x) => /^G-(X{4,}|0{6,}|1234567\d{0,3})$/i.test(x))])];
    const ids = list(c.ids).filter((x) => !gen.includes(x));
    rows3.push({ item: `${cleanTool(c.tool)}${ids.length ? ` (${ids.join(', ')})` : ''}`, finding: `Données envoyées à ${c.endpoint} · ${c.scenario === 'A' ? 'domaine tiers' : String(c.label || '').charAt(0).toLowerCase() + String(c.label || '').slice(1)}${c.serverSide === true ? ', relais server-side' : c.serverSide === 'partiel' ? ', relais server-side partiel' : ''}`, status: c.errors ? 'Anomalie à qualifier' : STATUS3[c.scenario] || 'À confirmer' });
    if (c.errors) rows3.push({ item: `Réponses du serveur de collecte ${c.endpoint}`, finding: `${c.errors} envoi(s) sur ${c.hits} rejeté(s) (HTTP ${list(c.errorCodes).join('/')})${list(c.errorEvents).length ? ` : ${list(c.errorEvents).slice(0, 4).join(', ')}` : ''}`, status: 'Anomalie à qualifier' });
    if (gen.length) rows3.push({ item: 'Identifiant de propriété', finding: `Identifiant générique ${gen.join(', ')} dans les envois${c.serverSide === true ? ` vers le relais ${c.endpoint} : la propriété réellement alimentée est renseignée dans le relais, non visible depuis le navigateur` : ' : identifiant masqué par le relais ou non renseigné'}`, status: 'À confirmer', confirm: `Confirmer l'identifiant de propriété réellement utilisé (${gen.join(', ')} dans les envois).` });
  });
  const containers = list((m.tags || {}).containers).filter((c) => c.type === 'GTM');
  if (containers.length) rows3.push({ item: 'Conteneurs de balises', finding: `${containers.length} conteneur(s) : ${containers.map((c) => c.id + (c.loadedBy && /^GTM-/.test(c.loadedBy) ? ` (chargé par ${c.loadedBy})` : '')).join(', ')}`, status: containers.length > 2 ? 'Optimisable' : 'En place' });
  const vid = checks.visitor_id;
  if (vid) rows3.push({ item: 'Durée de l\'identifiant visiteur sur Safari', finding: vid.status === 'ok' ? 'Cookie posé par le serveur depuis le domaine du site : conservé 13 mois' : vid.status === 'à vérifier' ? 'Non vérifiable sur ces captures (cookies absents)' : String(vid.evidence || '').replace(/^[^:]+:\s*/, ''), status: vid.status === 'ok' ? 'En place' : vid.status === 'à vérifier' ? 'À confirmer' : 'Optimisable', confirm: 'Vérifier la durée du cookie visiteur sur Safari (attendu : posé par le serveur du site, 13 mois).' });
  // (rempli plus bas, une fois l'estimation calculée)
  // v0.37.14 : taux d'arrivée (core/arrival.js) : paramètres de campagne à l'arrivée et mesure de la page d'arrivée après acceptation
  const arrival = (() => { try { return require('./arrival').analyzeArrival(s); } catch (_) { return null; } })();
  const tms1 = tmsFirstParty(s);
  if (tms1) rows3.push({ item: 'Chargement du gestionnaire de balises', finding: `${tms1.ids.length ? join(tms1.ids) : 'Conteneur GTM'} servi depuis ${join(tms1.hosts)}${tms1.gtg ? ' (Google Tag Gateway)' : ''} : chargement depuis le domaine du site, moins exposé aux bloqueurs`, status: 'En place' });
  if (arrival && arrival.utm) rows3.push({ item: 'Paramètres de campagne à l\'arrivée', finding: arrival.utm.text, status: arrival.utm.bad ? 'Manquant' : /^ok/.test(arrival.utm.status) ? 'En place' : 'À confirmer' });
  if (arrival && arrival.landing && arrival.landing.status !== 'none') rows3.push({ item: 'Mesure de la page d\'arrivée après acceptation', finding: arrival.landing.text, status: arrival.landing.bad ? 'Manquant' : arrival.landing.status === 'unknown' ? 'À confirmer' : 'En place' });
  const level3 = rows3.some((r) => r.status === 'Anomalie à qualifier') ? 'Élevé' : rows3.some((r) => r.status === 'Optimisable' || r.status === 'Manquant') ? 'Moyen' : rows3.some((r) => r.status === 'À confirmer') ? 'Moyen' : 'Faible';

  // ---------- Axe 4 : signaux publicitaires (si des balises publicitaires sont actives) ----------
  const adsAccepted = rows1.filter((r) => r.category === 'Ads' && r.accept);
  const ids = (id) => list((list(m.collection).find((c) => c.id === id) || {}).ids);
  const gTags = list((m.tags || {}).containers).filter((c) => c.type === 'Google tag').map((c) => c.id);
  const rows4 = [];
  const BENCH = require('./benchmarks');
  const refusal = BENCH.consentRefusal || null;
  if (!adsAccepted.length && angle === 'media') rows4.push({ item: 'Balises publicitaires', finding: 'Aucune balise publicitaire observée sur les pages visitées, même après acceptation', status: 'À confirmer' });
  if (adsAccepted.length) {
    rows4.push({ item: 'Partenaires publicitaires après acceptation', finding: `${adsAccepted.length} : ${join(adsAccepted.map((r) => r.tool))}`, status: adsAccepted.length > 6 ? 'Optimisable' : 'En place' });
    const meta = checks.meta_capi;
    if (meta && meta.status !== 'n/a') rows4.push({ item: 'Meta : déduplication navigateur / serveur', finding: meta.status === 'ok' ? 'Identifiant d\'événement présent ou relais first-party' : /Passerelle/.test(meta.evidence) && /event_id \(eid\) présent/.test(meta.evidence) ? 'Passerelle Conversions API détectée, identifiant d\'événement présent' : /Passerelle/.test(meta.evidence) ? 'Passerelle Conversions API détectée, sans identifiant d\'événement sur le pixel' : /event_id[^.]*présent/.test(meta.evidence) ? 'Identifiant d\'événement (event_id) présent sur le pixel : déduplication possible si l\'API Conversions est en place (non visible depuis le navigateur)' : 'Pixel sans identifiant d\'événement (event_id) : un envoi serveur éventuel ne peut pas être dédupliqué', status: meta.status === 'ok' ? 'En place' : meta.status === 'partiel' ? 'À confirmer' : 'Manquant' });
    const ec0 = checks.enhanced_conversions;
    // Ancien verdict (≤ v0.26) : « ok » sur la seule présence du paramètre em → non vérifié sur une conversion
    const ec = ec0 && ec0.status === 'ok' && /^Paramètre em détecté$/.test(ec0.evidence || '') ? { ...ec0, status: 'partiel' } : ec0;
    if (ec && ec.status !== 'n/a') rows4.push({ item: 'Google Ads : conversions améliorées', finding: ec.status === 'ok' ? 'Données de conversion hachées transmises' : ec.status === 'partiel' ? 'Collecte des données utilisateur activée sur les balises ; envoi sur une conversion non vérifié (aucun formulaire rempli ni achat)' : 'Non visible hors conversion : à vérifier dans le compte Google Ads', status: ec.status === 'ok' ? 'En place' : 'À confirmer' });
    // v0.37.14 : identifiants lus aussi dans les envois (Consent Mode par balise), pas seulement dans les conteneurs ; identifiants masqués écartés
    const cbdIds = cbdList.flatMap((d) => list(d.ids).map((x) => (d.dest === 'Google Ads' && /^\d{6,}$/.test(x) ? `AW-${x}` : x))).filter((x) => !/x{3,}/i.test(x)); // v0.37.24 : identifiant Google Ads lu dans le chemin (viewthroughconversion/<id>/)
    const dc = [...new Set([...gTags, ...cbdIds].filter((x) => /^DC-/.test(x)))]; const aw = [...new Set([...gTags, ...cbdIds].filter((x) => /^AW-\d/.test(x)))];
    const awMasked = !aw.length && cbdList.some((d) => d.dest === 'Google Ads');
    if (dc.length || aw.length || awMasked) rows4.push({ item: 'Balises Google publicitaires', finding: [aw.length ? `Google Ads ${aw.join(', ')}` : awMasked ? 'Google Ads (identifiant masqué)' : null, dc.length ? `Campaign Manager ${dc.join(', ')}` : null].filter(Boolean).join(' · '), status: dc.length + aw.length > 4 ? 'Optimisable' : 'En place' });
    // Angle média : l'effet du Consent Mode sur Google Ads est remonté dans cet axe (détail dans l'axe Consent Mode)
    const adSig = cd ? ['ad_user_data', 'ad_personalization'].filter((k) => ((cd[k] || {}).default || 'absent') !== 'denied') : [];
    if (angle === 'media' && adSig.length && aw.length + dc.length + adsAccepted.filter((r) => /google/i.test(r.tool)).length) rows4.push({ item: 'Google Ads : signaux de consentement', finding: `${adSig.join(' et ')} non déclaré(s) par défaut : Google Ads limite les audiences et la mesure des conversions des visiteurs de l'Espace économique européen (voir axe Consent Mode).`, status: 'Manquant' });
    const ownRefusal = L.calibrated && L.inputs && L.inputs.refusPct != null ? Number(L.inputs.refusPct) : null;
    if (ownRefusal != null || (refusal && refusal.value)) rows4.push({ item: 'Visiteurs qui refusent les cookies', finding: `Les plateformes publicitaires ne reçoivent pas les conversions des visiteurs qui refusent (${ownRefusal != null ? `${Math.round(ownRefusal)} % de refus sur le site, d'après ses statistiques` : `${Math.round(refusal.value * 100)} % de refus en moyenne en France, ${refusal.source.split(' (')[0]}, à recaler avec les statistiques de la CMP`}). Google Ads peut en modéliser une partie selon le mode de Consent Mode ; les autres plateformes ne les voient pas.`, status: ownRefusal != null ? 'Mesuré' : 'À recaler', src: ownRefusal != null ? null : refusal.url });
  }
  const level4 = rows4.some((r) => r.status === 'Manquant') ? 'Moyen' : rows4.some((r) => r.status !== 'En place') ? 'Faible' : 'Faible';

  const vidRow = rows3.find((r) => /Safari/.test(r.item));
  if (vidRow && safariTxt && vidRow.status !== 'En place') vidRow.finding += ` · impact : ${safariTxt}`;

  // ---------- Synthèse ----------
  const preNames = rows1.filter((r) => r.pre || r.cookiesPre.length).map((r) => r.tool);
  const refNames = rows1.filter((r) => r.refuse || (r.cookiesRefuse.length && !r.cookieCheck)).map((r) => r.tool);
  const ssOk = rows3.find((r) => r.status === 'En place' && /relais server-side|même/.test(r.finding));
  // v0.37.14 : relais server-side sur un sous-domaine du site, mais servi depuis une autre infrastructure (S2) : relais en place, pas « envois directs »
  const ssOther = ssOk ? null : list(m.collection).find((c) => c.serverSide && c.scenario === 'S2') || null;
  const synth = [
    { axis: AXN.consent, seen: preNames.length ? `${preNames.length} outil(s) actif(s) sans choix du visiteur (${join(preNames.slice(0, 5))}${preNames.length > 5 ? '…' : ''})${refuseTested ? (refNames.length ? `, ${refNames.length} encore actif(s) après « Tout refuser »` : ', aucun après « Tout refuser »') : ''}` : `Aucun traceur avec cookie avant choix${refuseTested ? (refNames.length ? `, mais ${refNames.length} actif(s) après refus` : ' ni après refus') : ''}${pingTools.length ? ` ; pings sans cookie (${join(pingTools)})` : ''}`, impact: nonConf.length ? 'Collecte sans base légale : exposition à une mise en demeure CNIL' : preNames.length ? 'Exemptions de consentement à justifier' : pingTools.length ? 'Envois avant consentement à faire valider par le DPO' : 'Pas de risque identifié sur ce périmètre', level: level1 },
    { axis: AXN.cm, seen: [mixed ? `Par balise : ${cbd.text}` : mode ? `Mode ${mode}${mode === 'Advanced' ? ' : pings envoyés à Google avant tout choix' : ''}` : 'Non évalué', missing.length ? `${sigRows.filter((r) => r.status !== 'Sans objet').length - missing.length} signal(aux) sur ${sigRows.filter((r) => r.status !== 'Sans objet').length} déclaré(s) par défaut` : updOnly ? 'état par défaut non déclaré, signaux transmis à l\'acceptation' : sigRows.length ? 'signaux déclarés par défaut' : null, unsetDest && unsetDest.length ? `${join(unsetDest)} sans état de consentement après acceptation` : null, floodlightOut ? 'une balise Floodlight sans état de consentement' : null, incoh.length ? 'mise à jour incohérente après acceptation' : null].filter(Boolean).join(', '), impact: [missing.length || incoh.length || (unsetDest && unsetDest.length) ? 'Audiences et conversions Google Ads dégradées' : floodlightOut ? 'Consent Mode en place, balise Floodlight à conditionner' : mode === 'absent' ? 'Aucun état de consentement transmis à Google : audiences et conversions Google Ads limitées en Europe, refus non modélisés' : mode === 'non appliqué' ? 'Balises Google parties avant tout choix, sans état de consentement' : mode === 'sans objet' ? 'Aucune balise Google concernée' : !mode ? 'À confirmer' : 'Signaux transmis correctement', anyAdv ? `mode Advanced (${advName.toLowerCase() === 'les balises google' ? 'balises Google' : advName}) à valider avec le DPO` : null, mode === 'Basic' && !anyAdv && lossTxt ? `sans modélisation des refus : ${lossTxt}` : null].filter(Boolean).join(' ; '), level: level2 },
    { axis: AXN.collect, seen: ssOk ? `Relais first-party en place (${ssOk.item})${rows3.some((r) => r.status === 'Anomalie à qualifier') ? ', anomalies relevées' : ''}` : ssOther ? `Relais server-side en place (${ssOther.endpoint}), servi depuis une autre infrastructure que le site` : 'Envois directs aux éditeurs, sans relais first-party', impact: [ssOk ? (rows3.some((r) => r.status !== 'En place') ? 'Fiabilité à confirmer' : 'Base solide pour la durée de vie des cookies') : ssOther ? 'Relais à rattacher à l\'infrastructure du site' : 'Pertes de mesure avec les bloqueurs', safariTxt, arrival && arrival.utm && arrival.utm.bad ? 'source de campagne perdue à l\'arrivée' : null, arrival && arrival.landing && arrival.landing.bad ? 'page d\'arrivée non mesurée après acceptation' : null].filter(Boolean).join(' ; '), level: level3 },
    ...(rows4.length ? [{ axis: AXN.ads, seen: [adsAccepted.length ? `${adsAccepted.length} partenaire(s) publicitaire(s) après acceptation` : null, ...rows4.filter((r) => r.status === 'Manquant' || r.status === 'À confirmer').map((r) => `${r.item} (${r.status === 'Manquant' ? (/Meta/.test(r.item) ? 'pas de déduplication' : 'manquant') : 'à confirmer'})`)].filter(Boolean).join(' · '), impact: [rows4.some((r) => /signaux de consentement/.test(r.item) && r.status === 'Manquant') ? 'Audiences et conversions Google Ads limitées en Europe' : null, rows4.some((r) => /Meta/.test(r.item) && r.status === 'Manquant') ? 'Conversions Meta comptées en double si un envoi serveur existe' : null].filter(Boolean).join(' ; ') || (rows4.some((r) => r.status === 'À confirmer') ? 'À confirmer dans les comptes publicitaires' : 'Signaux transmis correctement'), level: level4 }] : []),
  ];
  const positives = [
    checks.cmp && checks.cmp.status === 'ok' ? `CMP ${cmp || ''} en place`.trim() : null,
    ssOk ? 'collecte via un sous-domaine du site' : ssOther ? `relais server-side en place (${ssOther.endpoint})` : null,
    checks.collect_reliable && checks.collect_reliable.status === 'ok' ? 'aucun envoi rejeté par le serveur de collecte' : null,
    tms1 ? (tms1.gtg ? `Google Tag Gateway en place (${join(tms1.hosts)})` : `gestionnaire de balises servi depuis ${join(tms1.hosts)}`) : null,
    mode === 'Advanced' || mode === 'Basic' ? `Consent Mode actif (${mixed ? cbd.text : mode})` : null,
  ].filter(Boolean);
  const blocking = [level1, level2, level3].filter((x) => x === 'Élevé').length;

  // ---------- Recommandations ----------
  const recos = [];
  if (nonConf.length) recos.push({ axis: AXN.consent, p: 'P1', action: `Conditionner au consentement ${join(nonConf.slice(0, 4).map((r) => r.tool + (r.origin ? ` (${r.origin})` : '')))}${nonConf.length > 4 ? ' et les autres balises non conformes' : ''} : déclencheurs liés à ${cmp || 'la CMP'}, aucun chargement avant choix.`, owner: 'Équipe tag management' });
  if (msPing.length) recos.push({ axis: AXN.consent, p: 'P2', action: `Faire valider par votre DPO les envois sans cookie vers ${join(msPing)} avant consentement et après refus ; à défaut, bloquer la balise jusqu'au choix du visiteur.`, owner: 'DPO + équipe tag management' });
  if (loadedOnly.length) recos.push({ axis: AXN.consent, p: 'P2', action: `Vérifier que ${join(loadedOnly.map((r) => r.tool))} ${loadedOnly.length > 1 ? 'n\'envoient rien et ne déposent rien' : 'n\'envoie rien et ne dépose rien'} avant le choix du visiteur (script chargé, aucun envoi observé).`, owner: 'Équipe tag management' });
  const ckCheck = rows1.filter((r) => r.cookieCheck);
  if (ckCheck.length) recos.push({ axis: AXN.consent, p: 'P2', action: `Vérifier pourquoi ${join(ckCheck.map((r) => `le cookie ${r.cookiesRefuse[0]} (${r.tool})`))} ${ckCheck.length > 1 ? 'sont présents' : 'est présent'} après « Tout refuser » : rejouer un refus et regarder à quel moment il apparaît.`, owner: 'Équipe tag management' });
  const exemptTools = rows1.filter((r) => r.bad && r.analytics).map((r) => r.tool);
  if (exemptTools.length) recos.push({ axis: AXN.consent, p: nonConf.length ? 'P2' : 'P1', action: `Documenter l'exemption de consentement de ${join(exemptTools)} (configuration, durée des cookies, absence de croisement) ou la conditionner au choix.`, owner: 'DPO + équipe data' });
  if (!refuseTested) recos.push({ axis: AXN.consent, p: 'P2', action: 'Contrôler le comportement des balises après « Tout refuser ».', owner: 'Équipe tag management' });
  // Consent Mode : non systématiquement recommandé (choix de l'annonceur et de son DPO) → « À étudier », jamais P1
  if (unsetDest && unsetDest.length) recos.push({ axis: AXN.cm, p: 'P2', action: `Appliquer l'état de consentement à ${join(unsetDest)} : ${unsetDest.length > 1 ? 'ces balises partent' : 'cette balise part'} après acceptation sans ad_user_data ni ad_personalization (vérifier le réglage de consentement de la balise dans le gestionnaire de balises).`, owner: 'Équipe tag management' });
  if (missing.length) recos.push({ axis: AXN.cm, p: 'À étudier', action: `Étudier avec votre DPO la déclaration des 4 signaux par défaut (manquants : ${missing.map((r) => r.signal).join(', ')}). Si le Consent Mode est retenu, l'état par défaut doit être posé avant tout chargement de balise :`, owner: 'DPO + équipe tag management', code: "gtag('consent', 'default', {\n  ad_storage: 'denied',\n  analytics_storage: 'denied',\n  ad_user_data: 'denied',\n  ad_personalization: 'denied',\n  wait_for_update: 500\n});" });
  if (floodlightOut) recos.push({ axis: AXN.cm, p: 'P2', action: `Le Consent Mode étant déjà en place : appliquer le contrôle du consentement à la balise Floodlight${floodlightIds ? ` ${floodlightIds}` : ''} dans le conteneur.`, owner: 'Équipe tag management' });
  if (incoh.length) recos.push({ axis: AXN.cm, p: 'P2', action: 'Le Consent Mode étant déjà en place : appliquer la mise à jour du consentement à toutes les balises Google (aucune balise ne doit repartir avec un état refusé après acceptation).', owner: 'Équipe tag management' });
  // Advanced : question à poser (configuration attendue ?), validation DPO. Basic : conforme, aucune reco.
  if (anyAdv) recos.push({ axis: AXN.cm, p: 'P2', action: `Vérifier que le mode Advanced ${advDest.length ? `de ${join(advDest)} ` : ''}est la configuration attendue (pings envoyés à Google avant consentement et après refus), le faire valider par votre DPO et documenter la décision ; à défaut, passer en mode Basic, qui n'envoie rien avant consentement.`, owner: 'DPO + équipe data' });
  const r3bad = rows3.filter((r) => r.status === 'Anomalie à qualifier');
  if (r3bad.length) recos.push({ axis: AXN.collect, p: 'P1', action: `Qualifier les anomalies du relais de collecte : ${join(r3bad.map((r) => r.item.toLowerCase()))}.`, owner: 'Équipe data' });
  else if (ssOther) recos.push({ axis: AXN.collect, p: 'P1', action: `Servir le relais existant (${ssOther.endpoint}) depuis la même infrastructure que le site (même adresse IP, par exemple via son CDN ou un chemin du domaine principal), pour que les cookies qu'il pose soient conservés 13 mois sur Safari.`, owner: 'Équipe data + infrastructure' });
  else if (!ssOk) recos.push({ axis: AXN.collect, p: 'P1', action: 'Mettre en place un relais de collecte sur un sous-domaine du site, servi depuis la même infrastructure, pour préserver les cookies sur Safari.', owner: 'Équipe data + infrastructure' });
  if (arrival && arrival.utm && arrival.utm.bad) recos.push({ axis: AXN.collect, p: 'P1', action: arrival.utm.status === 'lost_redirect' ? 'Conserver les paramètres de campagne (utm_*, gclid, fbclid…) dans les redirections de la page d\'arrivée.' : 'Faire partir le premier envoi de mesure avant tout retrait des paramètres de campagne de l\'adresse, ou supprimer ce retrait.', owner: 'Équipe web + équipe data' });
  if (arrival && arrival.landing && arrival.landing.bad) recos.push({ axis: AXN.collect, p: 'P2', action: 'Déclencher la mesure de la page vue dès l\'acceptation (événement de mise à jour du consentement envoyé par la CMP), sans attendre la page suivante.', owner: 'Équipe tag management' });
  rows3.filter((r) => r.status === 'À confirmer' && r.confirm).forEach((r) => recos.push({ axis: AXN.collect, p: 'P2', action: r.confirm, owner: 'Équipe data' }));
  const optim = rows3.filter((r) => r.status === 'Optimisable' && !/Conteneurs/.test(r.item));
  if (ssOk && optim.length) recos.push({ axis: AXN.collect, p: 'P2', action: `Faire passer ${join(optim.map((r) => r.item))} par le même relais que la mesure principale (sous-domaine servi depuis l'infrastructure du site).`, owner: 'Équipe data + infrastructure' });
  if (containers.length > 2) recos.push({ axis: AXN.collect, p: 'P3', action: `Rationaliser les ${containers.length} conteneurs de balises (gouvernance, temps de chargement).`, owner: 'Équipe tag management' });

  if (vid && vid.status === 'ko') recos.push({ axis: AXN.collect, p: ssOk ? 'P1' : 'P2', action: `Faire poser l'identifiant visiteur par le serveur du site (cookie HttpOnly, sous-domaine sur la même infrastructure) pour le conserver 13 mois sur Safari${safariShareTxt ? ` (${safariShareTxt})` : ''}.`, owner: 'Équipe data + infrastructure' });
  rows4.forEach((r) => {
    if (/Meta/.test(r.item) && r.status !== 'En place') recos.push({ axis: AXN.ads, p: r.status === 'Manquant' ? 'P1' : 'P2', action: /identifiant d'événement présent|event_id\) présent/i.test(r.finding) ? 'Vérifier que l\'API Conversions Meta est en place et qu\'elle reprend le même identifiant d\'événement (event_id) que le pixel, pour dédupliquer les conversions.' : 'Ajouter un identifiant d\'événement (event_id) commun au pixel Meta et à l\'API Conversions pour dédupliquer les conversions.', owner: 'Équipe tag management + équipe média' });
    if (/conversions améliorées/.test(r.item) && r.status !== 'En place') recos.push({ axis: AXN.ads, p: 'P2', action: 'Vérifier dans Google Ads que les conversions améliorées sont actives sur les conversions principales.', owner: 'Équipe média' });
    if (/Partenaires/.test(r.item) && r.status === 'Optimisable') recos.push({ axis: AXN.ads, p: 'P3', action: `Revoir l'utilité des ${adsAccepted.length} partenaires publicitaires actifs (contrats en cours, poids des pages, déclaration dans la CMP).`, owner: 'Équipe média + DPO' });
  });
  if (rows1.some((r) => r.category === 'Media' && r.bad)) recos.push({ axis: AXN.consent, p: 'P2', action: 'Passer les vidéos YouTube en mode sans cookie (youtube-nocookie.com) ou les bloquer jusqu\'au consentement.', owner: 'Équipe web' });
  if (list(m.legacyUa).length) recos.push({ axis: AXN.collect, p: 'P2', action: `Supprimer la balise Universal Analytics ${m.legacyUa.join(', ')} : elle ne collecte plus rien depuis juillet 2024 mais dépose encore des cookies.`, owner: 'Équipe tag management' });
  const AX = [AXN.consent, AXN.cm, AXN.ads, AXN.collect];
  const PR = ['P1', 'P2', 'P3', 'À étudier'];
  recos.sort((a, b) => AX.indexOf(a.axis) - AX.indexOf(b.axis) || PR.indexOf(a.p) - PR.indexOf(b.p));

  // ---------- Hors périmètre ----------
  const outside = [
    ...list((m.gaEvents || {}).invalid).slice(0, 3).map((x) => `Événement de mesure au nom invalide « ${x.en || 'vide'} »${x.prev ? ` envoyé après ${x.prev}` : ''}.`),
    ...list(m.collection).filter((c) => c.kind === 'ads' && c.errors).map((c) => `${cleanTool(c.tool)} : ${c.errors} envoi(s) rejeté(s) (HTTP ${list(c.errorCodes).join('/')}).`),
    (() => { const seq = list((m.gaEvents || {}).sequence).map((x) => x.en).filter(Boolean); const names = [...new Set(seq)]; return names.length && names.every((n) => /^(page_view|user_engagement|scroll|session_start|first_visit)$/.test(n)) ? `Seuls des événements de navigation ont été observés (${names.join(', ')}) : aucun événement de conversion sur les pages visitées. Le parcours d'achat ou de réservation reste à contrôler.` : null; })(),
    list(m.legacyUa).length ? `Balise Universal Analytics ${m.legacyUa.join(', ')} toujours active : Google ne traite plus ces données depuis le 1er juillet 2024.` : null,
    list(m.ga4Properties).length > 1 ? ga4PropsTxt(s, m.ga4Properties) : null,
  ].filter(Boolean);

  // ---------- Limites ----------
  const limits = [
    'Diagnostic externe, sans accès aux back-offices, à partir de captures réseau du site dans plusieurs situations de consentement.',
    `Situations observées : ${['sans choix du visiteur', refuseTested ? 'après « Tout refuser »' : null, 'après acceptation'].filter(Boolean).join(', ')}${refuseTested ? '' : ' (refus non testé)'}.`,
    ...list(s.importWarnings).map((w) => w.replace(/ :.*$/, '') + ' : constats partiels.'),
    // Scénarios non vérifiés à la capture (bouton introuvable, choix non enregistré, acceptation sans effet visible)
    ...Object.entries(s.scenarioChecks || {}).filter(([, c]) => c.status !== 'ok').map(([k]) => `La situation ${{ preconsent: 'sans choix du visiteur', refuse: 'après refus des cookies', accept: 'après acceptation des cookies' }[k] || k} n'a pas pu être reproduite de façon fiable : les constats correspondants sont à confirmer.`),
    m.acceptApplied === false && !list(s.importWarnings).length ? 'La situation « après acceptation » n\'a pas pu être reproduite : les constats sur le Consent Mode, la collecte et les signaux publicitaires sont à confirmer.' : null,
    m.harSanitized ? 'Les captures ne contenaient pas les cookies : les constats sur les cookies et la durée de l\'identifiant visiteur sont à confirmer.' : null,
    'Seul le navigateur est observé : les envois faits ensuite par les serveurs (API de conversion, relais server-side) ne sont pas visibles.',
    (() => { const pg = [...new Set(Object.values(s.scenarios || {}).flatMap((x) => list(x.pages)))]; return pg.length <= 1 ? 'Seule la page d\'accueil a été analysée : les constats sur le parcours de conversion (formulaires, réservation, achat) restent à compléter.' : `Pages analysées : ${pg.map((u) => { try { const x = new URL(u); const h = x.hostname.replace(/^www\./, ''); return h === host(s.url) ? x.pathname : h + x.pathname; } catch (_) { return u; } }).join(', ')}.`; })(),
    'Aucun formulaire n\'a été rempli et aucun achat effectué : l\'envoi des leads, des achats et des conversions améliorées n\'est pas vérifié.',
  ].filter(Boolean);

  // ---------- Annexe : preuves observées (requêtes, cookies, points de collecte), pour vérification par les équipes du prospect ----------
  // Chemin sans paramètres d'URL (identifiants possibles) ; horodatage en heure de Paris.
  const reqTxt = (r) => String(r || '').replace(/[?#].*$/, '').slice(0, 90);
  const timeTxt = (t) => { try { return new Date(t).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' }); } catch (_) { return ''; } };
  const sec = (ms) => (ms == null ? '' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
  const annexReq = [
    ...list(tr.preConsent).map((t) => ({ t, when: 'Sans choix du visiteur' })),
    ...list(tr.afterRefuse).map((t) => ({ t, when: 'Après « Tout refuser »' })),
  ].filter((x) => x.t.proof && x.t.proof.request).map(({ t, when }) => ({ tool: cleanTool(t.tool), when, request: reqTxt(t.proof.request), delay: sec(t.proof.afterPageStartMs) + (t.proof.page ? ` · ${t.proof.page}` : ''), status: t.proof.status != null ? String(t.proof.status) : '', time: timeTxt(t.proof.time), calls: (t.calls || 0) + (t.loads || 0) }));
  const annexCookies = [
    ...list(tr.cookiesPreConsent).map((c) => ({ c, when: 'Sans choix du visiteur' })),
    ...list(tr.cookiesAfterRefuse).map((c) => ({ c, when: 'Après « Tout refuser »' })),
  ].map(({ c, when }) => ({ tool: cleanTool(c.tool), when, names: list(c.names).join(', '), domains: join(list(c.domains)) }));
  const annexPings = [
    ...list(tr.preConsentCookielessPings).map((x) => ({ tool: cleanTool(x.tool), when: 'Sans choix du visiteur', n: x.pings })),
    ...list(tr.afterRefuseCookielessPings).map((x) => ({ tool: cleanTool(x.tool), when: 'Après « Tout refuser »', n: x.pings })),
  ];
  const annexIncoh = Object.values(incoh.reduce((acc, x) => { const k = `${x.gcs}|${x.en || ''}`; (acc[k] = acc[k] || { gcs: x.gcs, en: x.en || 'non précisé', n: 0 }).n++; return acc; }, {}));
  const annexCollect = list(m.collection).filter((c) => c.endpoint).map((c) => ({ tool: cleanTool(c.tool), endpoint: `${c.endpoint}${c.path || ''}`, hits: c.hits || 0, events: list(c.events).slice(0, 6).join(', '), errors: c.errors ? `${c.errors} (HTTP ${list(c.errorCodes).join('/')})` : '0', evidence: proofTxt(c.evidence) }));
  // Élément de preuve en langage client (aucune mention de méthode ni d'outil d'analyse)
  function proofTxt(e) {
    e = String(e || '');
    const ip = (e.match(/IP (\d+\.\d+\.\d+\.\d+)/) || [])[1];
    if (/même plage|même IP/i.test(e)) return `Sous-domaine du site, même adresse IP que le site${ip ? ` (${ip})` : ''}`;
    if (/≠|différent/i.test(e) && ip) return `Sous-domaine du site, adresse IP différente du site (${ip}) : infrastructure tierce probable, à confirmer`;
    if (/sous-domaine|1st-party|first-party/i.test(e)) return 'Sous-domaine du site, hébergement à confirmer';
    if (/domaine tiers/i.test(e)) return 'Domaine de l\'éditeur (tiers)';
    return '';
  }
  const annex = { req: annexReq, cookies: annexCookies, pings: annexPings, incoh: annexIncoh, collect: annexCollect };

  // ---------- Constats normalisés (offres, score de prospection, mail d'approche) ----------
  const F = [];
  const add = (id, level, detail) => F.push({ id, level, detail: detail || null });
  const nonConfAds = nonConf.filter((r) => r.category === 'Ads');
  const nonConfCrm = nonConf.filter((r) => r.category === 'CRM/Email');
  // v0.37.13 : Google Analytics actif sans consentement = constat à part (pas d'exemption possible), plus rangé dans « autres traceurs (CRO, vidéo…) »
  const ga4Bad = rows1.filter((r) => r.bad && r.category === 'Analytics' && !r.analytics);
  const nonConfOther = rows1.filter((r) => r.bad && !r.analytics && !['Ads', 'CRM/Email', 'Media', 'Analytics'].includes(r.category));
  if (ga4Bad.length) add('ga4_no_consent', 'Élevé', join(ga4Bad.map((r) => r.tool)));
  if (nonConfAds.length) add('ads_no_consent', 'Élevé', join(nonConfAds.map((r) => r.tool)));
  if (nonConfCrm.length) add('crm_no_consent', 'Élevé', join(nonConfCrm.map((r) => r.tool)));
  if (nonConfOther.length) add('other_no_consent', 'Moyen', join(nonConfOther.map((r) => r.tool)));
  if (exemptTools.length) add('analytics_exemption', 'Moyen', join(exemptTools));
  if (rows1.some((r) => r.category === 'Media' && r.bad)) add('youtube_cookies', 'Faible');
  // v0.37.5 : Consent Mode en place sur une partie des balises Google seulement (détail par balise) → seules les balises fautives sont citées
  const cmBad = cbdList.filter((d) => ['not_conditioned', 'granted_before', 'none'].includes(d.verdict));
  const cmOk = cbdList.filter((d) => ['basic', 'advanced'].includes(d.verdict));
  const cmPages = (dest) => { const t = list(tr.preConsent).concat(list(tr.afterRefuse)).find((x) => brand(x.tool) === brand(dest === 'GA4' ? 'GA4' : dest)); return t && list(t.pages).length ? ` sur ${list(t.pages).slice(0, 2).join(', ')}` : ''; };
  if ((mode === 'non appliqué' || mode === 'absent') && cmBad.length && cmOk.length) add('consent_mode_partial', cmBad.some((d) => d.refuseBad) ? 'Élevé' : 'Moyen', `${cmBad.map((d) => `${d.dest}${list(d.ids).length ? ` ${d.ids[0]}` : ''} : ${d.pre || 0} envoi(s) avant tout choix${d.refuseBad ? `, ${d.refuseBad} après refus` : ''}${cmPages(d.dest)}`).join(' ; ')} ; ${join(cmOk.map((d) => d.dest))} respecte${cmOk.length > 1 ? 'nt' : ''} le choix du visiteur`);
  else if (mode === 'non appliqué' || mode === 'absent') add('consent_mode_absent', 'Élevé', mode === 'absent' ? 'aucun état de consentement transmis' : 'balises Google parties avant tout choix');
  if (missing.some((r) => /ad_user_data|ad_personalization/.test(r.signal))) add('consent_signals_missing', 'Élevé', missing.filter((r) => /ad_/.test(r.signal) && !/storage/.test(r.signal)).map((r) => r.signal).join(', '));
  if (unsetDest && unsetDest.length) add('consent_tags_unset', 'Élevé', join(unsetDest));
  if (missing.some((r) => /storage/.test(r.signal)) || /n'est plus envoyée/.test(String((checks.consent_default || {}).evidence || ''))) add('consent_default_missing', basicOnly ? 'Faible' : 'Moyen');
  if (incoh.length) add('consent_update_incoherent', 'Moyen', `${incoh.length} envoi(s)`);
  if (anyAdv) add('advanced_to_validate', 'Faible', advDest.length ? join(advDest) : null);
  if (ssOther) add('sgtm_other_ip', 'Moyen', ssOther.endpoint);
  else if (!ssOk && list(m.collection).some((c) => c.kind === 'analytics')) add('no_first_party', 'Moyen');
  if (arrival && arrival.utm && arrival.utm.bad) add('utm_lost', 'Moyen');
  if (arrival && arrival.landing && arrival.landing.bad) add('landing_unmeasured', 'Moyen');
  if (vid && vid.status === 'ko') add('safari_id', 'Moyen', safariShareTxt);
  if (r3bad.length) add('collect_errors', 'Élevé', join(r3bad.map((r) => r.item)));
  rows4.forEach((r) => {
    if (/Meta/.test(r.item) && r.status === 'Manquant') add('meta_no_dedup', 'Moyen'); // v0.37.17 : ne compte que si l'API Conversions est utilisée
    else if (/Meta/.test(r.item) && r.status === 'À confirmer') add('meta_capi_unverified', 'Faible');
    if (/conversions améliorées/.test(r.item) && r.status !== 'En place') add('ec_unverified', 'Faible');
    if (/Partenaires/.test(r.item) && r.status === 'Optimisable') add('ads_partners_many', 'Faible', `${adsAccepted.length} partenaires`);
  });
  if (outside.some((x) => /aucun événement de conversion/.test(x))) add('no_conversion_seen', 'Moyen');
  if (list((m.gaEvents || {}).invalid).length) add('invalid_events', 'Faible');
  if (list(m.legacyUa).length) add('legacy_ua', 'Faible', m.legacyUa.join(', '));
  if (containers.length > 2) add('many_containers', 'Faible', `${containers.length} conteneurs`);
  const { FINDINGS, matchOffers } = require('./profile');
  const findings = F.map((f) => ({ ...f, ...FINDINGS[f.id] })).sort((a, b) => (WEIGHT[b.level] - WEIGHT[a.level]) || (b.media - a.media));
  // v0.37.13 : gestionnaire de balises chargé depuis un domaine tiers (bloqué par les bloqueurs : plus aucune balise ne part)
  const tms1pIds = (tmsFirstParty(s) || { ids: [] }).ids;
  const tmsThird = list((m.tags || {}).containers).filter((c) => ['GTM', 'Adobe Launch', 'Commander Act'].includes(c.type) && c.host && !String(c.host).toLowerCase().endsWith(domain.toLowerCase()) && !tms1pIds.includes(c.id));
  if (tmsThird.length && !F.some((f) => f.id === 'tms_third_party')) findings.push({ id: 'tms_third_party', level: 'Faible', detail: [...new Set(tmsThird.map((c) => c.host))].join(', '), ...FINDINGS.tms_third_party });
  findings.sort((a, b) => (WEIGHT[b.level] - WEIGHT[a.level]) || (b.media - a.media));
  const offers = matchOffers(findings, P);
  // Angle média : offres qui traitent des constats « campagnes » d'abord
  if (angle === 'media') { const mw = (o) => o.because.filter((f) => f.media).reduce((t, f) => t + WEIGHT[f.level], 0); offers.sort((a, b) => (a.because.length ? 0 : 1) - (b.because.length ? 0 : 1) || mw(b) - mw(a)); }
  const adsTools = [...new Set(adsAccepted.map((r) => r.tool))];

  // Ordre des axes selon l'angle du profil (les numéros d'axe suivent cet ordre)
  // v0.37.28 : ordre fixe du parcours cible, quel que soit l'angle (l'angle joue sur le mail et le classement des offres)
  const ORDER = [AXN.consent, AXN.cm, AXN.ads, AXN.collect];
  synth.sort((a, b) => ORDER.indexOf(a.axis) - ORDER.indexOf(b.axis));
  if (angle === 'media') synth.forEach((x) => { if (x.axis === AXN.consent && /CNIL/.test(x.impact)) x.impact += ' ; risque de devoir couper des balises en urgence'; });
  recos.sort((a, b) => ORDER.indexOf(a.axis) - ORDER.indexOf(b.axis) || PR.indexOf(a.p) - PR.indexOf(b.p));

  return { domain, date: s.capturedAt, cmp, synth, positives, blocking, famRows, attention, sigRows, seqTxt, conseq2, rows3, rows4, recos, outside, limits, annex, angle, order: ORDER, findings, offers, adsTools, profile: { name: P.name, signature: P.signature } };
}

// v0.37.14 : plusieurs propriétés GA4 → « doublon possible » seulement si elles reçoivent les mêmes événements (page_view, e-commerce…)
function ga4PropsTxt(s, props) {
  const ev = {};
  Object.values(s.scenarios || {}).forEach((sc) => list(sc.googleHits).forEach((h) => { if (!props.includes(h.tid)) return; ev[h.tid] = ev[h.tid] || new Set(); list(h.events).filter(Boolean).forEach((e) => ev[h.tid].add(e)); }));
  const GENERIC = /^(user_engagement|session_start|first_visit)$/;
  const sets = props.map((p) => [p, [...(ev[p] || [])].filter((e) => !GENERIC.test(e))]);
  if (!sets.every(([, l]) => l.length)) return `${props.length} propriétés Google Analytics reçoivent des données (${props.join(', ')}) : vérifier qu'il ne s'agit pas d'un doublon.`;
  const shared = sets[0][1].filter((e) => sets.slice(1).every(([, l]) => l.includes(e)));
  if (shared.length) return `${props.length} propriétés Google Analytics reçoivent les mêmes événements (${shared.slice(0, 4).join(', ')}) : ${props.join(', ')}. Vérifier qu'il ne s'agit pas d'un doublon.`;
  return `${props.length} propriétés Google Analytics reçoivent des événements différents (${sets.map(([p, l]) => `${p} : ${l.slice(0, 3).join(', ')}`).join(' ; ')}) : pas de doublon observé, mais une propriété annexe (application tierce ou autre conteneur) à identifier.`;
}

// Tableau 7 colonnes (outils × consentement) : largeurs fixes pour tenir sur une page A4
const table7 = (table, head, rows) => table(head, rows).replace('<table>', '<table class="t7">');

// Annexe technique : preuves brutes, à destination des équipes techniques du prospect
function annexHtml(a, table) {
  if (!a) return '';
  const parts = [];
  if (a.req.length) parts.push(`<h3>Envois vers les outils sans consentement</h3>
<p class="small">Première requête relevée pour chaque outil ; délai mesuré depuis le début du chargement de la page. Paramètres d'URL retirés.</p>
${table(['Outil', 'Situation', 'Requête', 'Délai', 'Réponse', 'Heure (Paris)', 'Requêtes'], a.req.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.when)}</td><td class="mono">${esc(x.request)}</td><td>${esc(x.delay)}</td><td>${esc(x.status)}</td><td>${esc(x.time)}</td><td>${esc(x.calls)}</td></tr>`))}`);
  if (a.cookies.length) parts.push(`<h3>Cookies déposés sans consentement</h3>
${table(['Outil', 'Situation', 'Cookies', 'Domaines'], a.cookies.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.when)}</td><td class="mono">${esc(x.names)}</td><td class="mono">${esc(x.domains)}</td></tr>`))}`);
  if (a.pings.length) parts.push(`<h3>Envois sans cookie (consentement refusé ou non donné)</h3>
${table(['Balise', 'Situation', 'Envois'], a.pings.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.when)}</td><td>${esc(x.n)}</td></tr>`))}`);
  if (a.incoh.length) parts.push(`<h3>Envois Google après acceptation avec un consentement incomplet</h3>
${table(['État transmis (gcs)', 'Événement', 'Envois'], a.incoh.map((x) => `<tr><td class="mono">${esc(x.gcs)}</td><td>${esc(x.en)}</td><td>${esc(x.n)}</td></tr>`))}`);
  if (a.collect.length) parts.push(`<h3>Points de collecte observés</h3>
${table(['Outil', 'Destination', 'Envois', 'Événements', 'Rejets'], a.collect.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td><span class="mono">${esc(x.endpoint)}</span>${x.evidence ? `<div class="small">${esc(x.evidence)}</div>` : ''}</td><td>${esc(x.hits)}</td><td>${esc(x.events)}</td><td>${esc(x.errors)}</td></tr>`))}`);
  if (!parts.length) return '';
  return `<h2 class="annex">Annexe — Preuves observées</h2>
<p>Éléments relevés dans le navigateur pendant le diagnostic, pour vérification par vos équipes techniques.</p>
<div class="annex-b">${parts.join('\n')}</div>`;
}

function renderReport(r, { author } = {}) {
  author = author || (r.profile && r.profile.signature) || 'Metricmind';
  const d = new Date(r.date || Date.now());
  const dateTxt = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const lvl = (x) => `<span class="lvl lvl-${x === 'Élevé' ? 'h' : x === 'Moyen' ? 'm' : 'l'}">${esc(x)}</span>`;
  const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const axesN = r.synth.length;
  const AXES = {
    [AXN.consent]: () => `<h2>${AXN.consent}</h2>
${r.famRows.length ? table7(table, ['Famille d\'outils', 'À quoi ça sert', 'Outils', 'Sans choix du visiteur', 'Après « Tout refuser »', 'Après acceptation', 'Verdict'], r.famRows.map((f) => `<tr><td><b>${esc(f.family)}</b></td><td>${esc(f.role)}</td><td>${esc(f.tools)}</td><td>${esc(f.pre)}</td><td>${esc(f.ref)}</td><td>${esc(f.acc)}</td><td>${esc(f.verdict)}</td></tr>`)) : '<p>Aucun outil de mesure ou publicitaire observé.</p>'}
${r.attention.length ? `<h3>Points d'attention</h3>${table(['Outil', 'Ce qui se passe', 'Pourquoi c\'est un problème', 'Criticité'], r.attention.map((a) => `<tr><td><b>${esc(a.tool)}</b></td><td>${esc(a.what)}</td><td>${esc(a.why)}</td><td>${lvl(a.level)}</td></tr>`))}` : ''}`,
    [AXN.cm]: () => `<h2>${AXN.cm}</h2>
${r.sigRows.length ? table(['Signal', 'Rôle', 'État par défaut', 'Statut'], r.sigRows.map((x) => `<tr><td class="mono">${esc(x.signal)}</td><td>${esc(x.label)}</td><td>${esc(x.def)}</td><td>${esc(x.status)}</td></tr>`)) : '<p>Aucun état de consentement lisible dans les envois Google.</p>'}
${r.seqTxt.length ? `<h3>Séquence observée</h3><ul>${r.seqTxt.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
${r.conseq2.length ? `<h3>Conséquences</h3><ul>${r.conseq2.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`,
    [AXN.collect]: () => `<h2>${AXN.collect}</h2>
${r.rows3.length ? table(['Élément', 'Constat', 'Statut'], r.rows3.map((x) => `<tr><td><b>${esc(x.item)}</b></td><td>${esc(x.finding)}</td><td>${esc(x.status)}</td></tr>`)) : '<p>Aucun envoi de mesure d\'audience observé.</p>'}`,
    [AXN.ads]: () => (r.rows4.length ? `<h2>${AXN.ads}</h2>
${table(['Élément', 'Constat', 'Statut'], r.rows4.map((x) => `<tr><td><b>${esc(x.item)}</b></td><td>${esc(x.finding)}${x.src ? ` <a href="${esc(x.src)}" target="_blank" rel="noopener">source</a>` : ''}</td><td>${esc(x.status)}</td></tr>`))}` : ''),
  };
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(r.angle === 'media' ? 'Audit signaux publicitaires & tracking' : 'Audit consentement & tracking')} — ${esc(r.domain)}</title>
<style>
:root{--ink:#1C1C2E;--muted:#5d6273;--line:#e3e5ec;--mint:#00A882;--deep:#00775C;--bg:#f6f7f9}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.bar{position:sticky;top:0;background:var(--ink);color:#fff;padding:10px 20px;display:flex;gap:10px;align-items:center;z-index:5;font-size:13px}
.bar button{font:inherit;padding:6px 12px;border-radius:7px;border:0;background:var(--mint);color:#fff;cursor:pointer}.bar span{opacity:.75}
.doc{max-width:900px;margin:24px auto;background:#fff;padding:48px 56px;border-radius:10px;box-shadow:0 2px 14px rgba(0,0,0,.06)}
h1{font-size:26px;margin:0 0 4px}.by{color:var(--muted);margin-bottom:28px}
h2{font-size:19px;margin:34px 0 10px;padding-bottom:6px;border-bottom:2px solid var(--mint)}h3{font-size:15px;margin:20px 0 8px}
table{width:100%;border-collapse:collapse;margin:10px 0 14px;font-size:13px}th{text-align:left;background:var(--bg);color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.02em}
th,td{border:1px solid var(--line);padding:8px 10px;vertical-align:top}
.lvl{display:inline-block;padding:2px 8px;border-radius:10px;font-size:12px;font-weight:600;white-space:nowrap}.lvl-h{background:#fde8e8;color:#b42318}.lvl-m{background:#fff3df;color:#9a5b00}.lvl-l{background:#eef0f4;color:#5d6273}.lvl-ok{background:#e3f6ef;color:var(--deep)}.lvl-na{background:#f6f7f9;color:#9aa0ad}.lvl-x{color:var(--deep)}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}.annex-b .mono{overflow-wrap:anywhere}pre{background:var(--bg);padding:12px 14px;border-radius:8px;font-size:12px;overflow:auto}
select{font:inherit;font-size:12.5px;border:1px solid var(--line);border-radius:6px;padding:2px 4px;background:#fff}
[contenteditable]:focus{outline:2px dashed var(--mint);outline-offset:4px}
.foot{color:var(--muted);font-size:12px;margin-top:30px}
/* v0.37.13 : vue d'ensemble des axes et offres en clair */
.axes{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px}.ax{flex:1;min-width:150px;border-radius:8px;padding:10px 12px;border-left:5px solid}.ax b{display:block;font-size:13px}.ax span{font-size:12.5px}.ax-h{background:#fde8e8;border-color:#d23c3c;color:#8e2a2a}.ax-m{background:#fff3df;border-color:#e29b00;color:#7a4b00}.ax-l{background:#eef0f4;border-color:#9aa0ad;color:#3d4250}.ax-ok{background:#e3f6ef;border-color:#00A882;color:#00594a}.ax-na{background:#f6f7f9;border-color:#d5d8e0;color:#9aa0ad}
.offer2{border:1px solid var(--line);border-left:4px solid var(--mint);border-radius:8px;padding:12px 16px;margin:10px 0;break-inside:avoid}.offer2 h3{margin:0 0 6px}.offer2 p{margin:6px 0 2px;font-size:13.5px}.offer2 ul{margin:0 0 4px;padding-left:20px;font-size:13.5px}
.small{color:var(--muted);font-size:12.5px;margin:4px 0}
@page{size:A4;margin:14mm 0}
@media print{body{background:#fff}.bar{display:none}.doc{box-shadow:none;margin:0;max-width:none;padding:0 15mm;border-radius:0}tr,pre{break-inside:avoid}h2.annex{break-before:page}h2,h3{break-after:avoid;break-inside:avoid}.t7{table-layout:fixed}.t7 td,.t7 th{overflow-wrap:anywhere}.t7 th:nth-child(1){width:16%}.t7 th:nth-child(2){width:16%}.t7 th:nth-child(3){width:15%}.t7 th:nth-child(4),.t7 th:nth-child(5){width:14%}.t7 th:nth-child(6){width:13%}.t7 th:nth-child(7){width:12%}.t7 th{overflow-wrap:normal}table{font-size:11.5px}th,td{padding:6px 7px;hyphens:auto;overflow-wrap:break-word}th{font-size:10.5px}h2::after,h3::after{content:'';display:block;height:90px;margin-bottom:-90px}select{border:0;appearance:none;-webkit-appearance:none;padding:0}}
</style></head><body>
<div class="bar"><button onclick="window.print()">Enregistrer en PDF</button><span>Texte modifiable directement dans la page avant export · les statuts se choisissent dans les menus</span></div>
<article class="doc" contenteditable="true" spellcheck="true">
<h1>${r.angle === 'media' ? 'Audit signaux publicitaires &amp; tracking' : 'Audit consentement &amp; tracking'} — ${esc(r.domain)}</h1>
<div class="by">${esc(dateTxt)} · ${esc(author)}</div>

<h2>Synthèse</h2>
${(() => {
  // v0.37.28 : synthèse = étapes du parcours cible, même statut et même couleur que la page d'audit
  const st = (x) => STATUS[x.status] || STATUS['à vérifier'];
  const names = (k) => r.synth.filter((x) => x.status === k).map((x) => (/^Consent/.test(x.axis) ? `le ${x.axis}` : x.axis.charAt(0).toLowerCase() + x.axis.slice(1)));
  const jn = (a) => a.join(', ').replace(/, ([^,]*)$/, ' et $1');
  const P = names('prioritaire'); const T = names('à traiter'); const V = names('à vérifier');
  const lead = P.length ? `Point${P.length > 1 ? 's' : ''} prioritaire${P.length > 1 ? 's' : ''} : ${jn(P)}${T.length ? ` ; à traiter ensuite : ${jn(T)}` : ''}.`
    : T.length ? `Aucun point prioritaire. À traiter : ${jn(T)}${V.length ? ` ; à vérifier : ${jn(V)}` : ''}.`
    : V.length ? `Aucun point à traiter ; des points restent à vérifier (${jn(V)}).` : 'Les étapes vérifiables de l\'extérieur sont en place.';
  return `<p>${r.angle === 'media' ? 'Ce diagnostic montre ce qui pèse sur la mesure et la performance de vos campagnes. ' : 'Ce diagnostic montre où en sont le consentement et la fiabilité de votre mesure. '}Réalisé de l'extérieur, sans accès à vos outils, il suit ${r.synth.filter((x) => x.axis !== AXN.perf).length} étapes, dans l'ordre où nous les traiterions avec vous${r.synth.some((x) => x.axis === AXN.perf) ? ', complétées par les performances et les tests' : ''}. ${lead}</p>
<div class="axes">${r.synth.map((x, k) => `<div class="ax ax-${st(x)[0]}"><b>${x.axis === AXN.perf ? '' : `${k + 1}. `}${esc(x.axis)}</b><span>${st(x)[1]}</span></div>`).join('')}</div>
${table(['Étape', 'Ce qu\'on a constaté', 'Ce que ça implique', 'Statut'], r.synth.map((x) => `<tr><td><b>${esc(x.axis)}</b></td><td>${esc(x.seen)}</td><td>${esc(x.impact)}</td><td><span class="lvl lvl-${st(x)[0]}">${st(x)[1]}</span></td></tr>`))}`;
})()}
${r.positives.length ? `<p><b>Points positifs :</b> ${esc(r.positives.join(' · '))}.</p>` : ''}

${r.order.map((ax) => AXES[ax] ? AXES[ax]() : '').filter(Boolean).map((h, k) => h.replace('<h2>', `<h2>Axe ${k + 1} — `)).join('\n')}

<h2>Recommandations</h2>
<p>${r.recos.filter((x) => x.p === 'P1').length ? 'Les actions P1 sont à traiter en premier' : 'Pas d\'action bloquante'}${r.recos.some((x) => x.p === 'À étudier') ? ' ; les actions « À étudier » relèvent d\'un choix à faire avec votre DPO' : ''} ; les statuts se mettent à jour au fil du projet.</p>
${table(['Axe', 'Priorité', 'Action', 'Owner', 'Statut'], r.recos.map((x) => `<tr><td>${esc(x.axis)}</td><td><b>${esc(x.p)}</b></td><td>${esc(x.action)}${x.code ? `<pre>${esc(x.code)}</pre>` : ''}</td><td>${esc(x.owner)}</td><td contenteditable="false"><select><option>À faire</option><option>En cours</option><option>Fait</option></select></td></tr>`))}

${(() => { const strong = r.offers.filter((o) => o.because.some((f) => f.level !== 'Faible')).slice(0, 2); return strong.length ? `<h2>Notre accompagnement</h2>
<p>Ce que nous proposons pour traiter les points principaux, à ajuster après un échange sur vos priorités.</p>
${strong.map((o) => `<div class="offer2"><h3>${esc(o.title)}${o.price ? ` <span style="font-weight:400;color:var(--muted)">· ${esc(o.price)}</span>` : ''}</h3><p><b>Ce que nous avons vu</b></p><ul>${o.because.filter((f) => f.level !== 'Faible').map((f) => `<li>${esc(f.label)}</li>`).join('')}</ul><p><b>Ce que nous faisons</b></p><ul>${(o.deliverables || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul><p><b>Ce que vous y gagnez :</b> ${esc(o.promise)}.</p></div>`).join('')}` : ''; })()}

${r.outside.length ? `<h2>Observations hors périmètre</h2><ul>${r.outside.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}

<h2>Périmètre et limites</h2>
<ul>${r.limits.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
${annexHtml(r.annex, table)}
</article></body></html>`;
}

// ---------- Rapport Court / Détaillé (v0.33) ----------
// Une seule page, aucun contenu dupliqué : la bascule de la barre masque les parties détaillées (classe « long »).
// Court : synthèse, constats clés (les mêmes que le mail d'approche), recommandations P1, accompagnement, limites en 3 lignes.
// Détaillé : tout le rapport ; les « Observations hors périmètre » sont rangées dans « Périmètre et limites ».
// Ouverture directe en version courte : ajouter ?mode=court à l'adresse du rapport.
const renderReportFull = renderReport;

// Exécuté dans la page du rapport (injecté tel quel) : marque les parties détaillées et gère la bascule
function reportModesClient() {
  var doc = document.querySelector('article.doc'); if (!doc) return;
  var KEEP = /^(Synthèse|Recommandations|Notre accompagnement|Périmètre et limites)/;
  var keep = true; var sec = ''; var limDone = false;
  Array.prototype.slice.call(doc.children).forEach(function (el) {
    if (el.tagName === 'H2') { sec = el.textContent.trim(); keep = KEEP.test(sec); }
    if (!keep) { el.classList.add('long'); return; }
    if (/^Recommandations/.test(sec) && el.tagName === 'TABLE' && el.tBodies[0]) {
      var n = 0;
      Array.prototype.forEach.call(el.tBodies[0].rows, function (tr) { if (tr.cells[1] && tr.cells[1].textContent.trim() === 'P1') n++; else tr.classList.add('long'); });
      if (!n) el.classList.add('long');
    }
    if (/^Périmètre/.test(sec) && el.tagName !== 'H2') {
      if (el.tagName === 'UL' && !limDone) { limDone = true; Array.prototype.forEach.call(el.children, function (li, i) { if (i > 2) li.classList.add('long'); }); }
      else el.classList.add('long');
    }
  });
  var btns = document.querySelectorAll('.modes button');
  function setMode(m) {
    document.body.classList.toggle('court', m === 'court');
    Array.prototype.forEach.call(btns, function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === m); });
    try { history.replaceState(null, '', location.pathname + (m === 'court' ? '?mode=court' : '')); } catch (e) { /* sans effet */ }
  }
  Array.prototype.forEach.call(btns, function (b) { b.onclick = function () { setMode(b.getAttribute('data-mode')); }; });
  setMode(/[?&]mode=court/.test(location.search) ? 'court' : 'detail');
}

function renderReportModes(r, opts) {
  let html = renderReportFull(r, opts || {});
  // 1) Observations hors périmètre : sous-partie de « Périmètre et limites »
  const out = html.match(/<h2>Observations hors périmètre<\/h2>(<ul>[\s\S]*?<\/ul>)\s*/);
  if (out) {
    const rest = html.replace(out[0], '');
    const i = rest.indexOf('<h2>Périmètre et limites</h2>');
    const j = i < 0 ? -1 : rest.indexOf('</ul>', i);
    if (j > -1) html = `${rest.slice(0, j + 5)}\n<h3>Observations hors périmètre</h3>${out[1]}${rest.slice(j + 5)}`;
  }
  // 2) Constats clés (version courte) : les mêmes que le mail d'approche (prospect.js, chargé ici pour éviter un require circulaire)
  let top;
  top = require('./findings').topFindings(r);
  const lv = (x) => `<span class="lvl lvl-${x === 'Élevé' ? 'h' : x === 'Moyen' ? 'm' : 'l'}">${esc(x)}</span>`;
  const key = list(top).length ? `<div class="court"><h3>Constats clés</h3><ul>${top.map((f) => `<li>${lv(f.level)} <b>${esc(f.label)}</b>${f.detail ? ` (${esc(f.detail)})` : ''}</li>`).join('')}</ul></div>\n\n` : '';
  const k = html.search(/<h2>(Axe 1 — |Recommandations<\/h2>)/);
  if (key && k > -1) html = html.slice(0, k) + key + html.slice(k);
  // 3) Bascule dans la barre, styles et script
  const css = 'body.court .long{display:none!important}body:not(.court) .court{display:none}.court ul{list-style:none;padding:0}.court li{margin:6px 0}'
    + '.modes{display:inline-flex;gap:0;margin-left:4px}.bar .modes button{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:0}'
    + '.bar .modes button:first-child{border-radius:7px 0 0 7px}.bar .modes button:last-child{border-radius:0 7px 7px 0;border-left:0}.bar .modes button.on{background:#fff;color:var(--ink)}';
  const printBtn = '<button onclick="window.print()">Enregistrer en PDF</button>';
  if (!html.includes('</style>') || !html.includes(printBtn) || !html.includes('</body>')) return html; // structure inattendue : rapport détaillé seul
  return html.replace('</style>', `${css}\n</style>`)
    .replace(printBtn, `${printBtn}<div class="modes"><button type="button" data-mode="detail">Détaillé</button><button type="button" data-mode="court">Court</button></div>`)
    .replace('</body>', `<script>(${reportModesClient.toString()})();</script>\n</body>`);
}

// ---------- Outils d'optimisation de la conversion (v0.34, module CRO) ----------
// v0.37 : axe « Performances et capacité à tester » (constats déterministes, recommandations, offre), affiché si le scan apporte des mesures.
// Un outil cité dans la configuration d'un autre n'est jamais présenté comme en place.
const buildReportBase = buildReport;
// v0.37 : axe « Performances et capacité à tester » du rapport. Uniquement des constats déterministes (mesures du scan,
// Core Web Vitals de visiteurs réels, seuils publiés par Google), jamais de jugement sur le design ou les textes.
const PERF_AXIS = AXN.perf;
const CWV_GOOD = { lcpMs: 2500, inpMs: 200, cls: 0.1 }; // seuils « bon » publiés par Google (web.dev/vitals)
function perfFindings(s, cro, measure, perf, psi) {
  const F = []; const recos = []; const add = (id, level, detail) => F.push({ id, level, detail: detail || null });
  const fmt = (k, v) => (k === 'lcpMs' ? `${(v / 1000).toFixed(1).replace('.', ',')} s` : k === 'inpMs' ? `${v} ms` : String(v).replace('.', ','));
  const LBL = { lcpMs: 'affichage du contenu principal (LCP)', inpMs: 'réactivité (INP)', cls: 'stabilité (CLS)' };
  // Core Web Vitals : page d'arrivée sur mobile, données de visiteurs réels (page, sinon site entier)
  const mob = psi ? (psi.results || []).find((x) => !x.error && x.strategy === 'mobile' && (x.page || x.origin)) : null;
  if (mob) {
    const fd = mob.page || mob.origin;
    const bad = Object.keys(CWV_GOOD).filter((k) => fd[k] && fd[k].p75 > CWV_GOOD[k]);
    if (bad.length) {
      add('perf_cwv_poor', bad.some((k) => fd[k].category === 'mauvais') ? 'Élevé' : 'Moyen', bad.map((k) => `${LBL[k]} ${fmt(k, fd[k].p75)}`).join(', '));
      recos.push({ axis: PERF_AXIS, p: 'P2', action: `Améliorer sur mobile ${bad.map((k) => `${LBL[k]} : ${fmt(k, fd[k].p75)} pour vos visiteurs (75e percentile), seuil « bon » de Google ${fmt(k, CWV_GOOD[k])}`).join(' ; ')}.`, owner: 'Équipe web' });
    }
  }
  // Outils tiers chargés avant l'affichage de la page d'arrivée (poids transféré mesuré)
  const acc = perf && perf.scenarios ? perf.scenarios.accept : null;
  // v0.37.4 : gestionnaire de balises et CMP exclus (nécessaires au site et au consentement) ; seules les balises marketing, de test ou d'analyse comptent
  const NEEDED = ['Gestion des balises', 'Gestion du consentement'];
  const before = acc && acc.beforeDisplay ? acc.beforeDisplay.filter((x) => !NEEDED.includes(x.category)) : [];
  const beforeBytes = before.reduce((t, x) => t + (x.bytes || 0), 0);
  if (beforeBytes >= 300 * 1024) {
    const ko = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.round(b / 1024)} Ko`);
    add('perf_heavy_third_party', beforeBytes >= 1048576 ? 'Moyen' : 'Faible', `${ko(beforeBytes)} avant l'affichage (${before.slice(0, 3).map((x) => x.tool).join(', ')})`);
    recos.push({ axis: PERF_AXIS, p: 'P3', action: `Décaler dans le gestionnaire de balises le déclenchement des balises chargées avant l'affichage de la page d'arrivée (${before.slice(0, 4).map((x) => `${x.tool} ${ko(x.bytes)}`).join(', ')}) : après l'affichage de la page ou après le choix du visiteur, et retirer celles qui ne servent plus.`, owner: 'Équipe tag management' });
  }
  // Capacité à tester et échantillon d'analyse (points de mesurabilité de core/cro.js)
  const has = (id) => (measure || []).find((x) => x.id === id);
  const tools = (re) => { const x = has(re); return x ? (x.label.match(/\(([^)]+)\)/) || [])[1] || null : null; };
  if (has('tests_without_consent')) { add('tests_without_consent', 'Moyen', tools('tests_without_consent')); recos.push({ axis: PERF_AXIS, p: 'P2', action: `Conditionner l'outil de test (${tools('tests_without_consent')}) au choix du visiteur, ou faire valider son fonctionnement sans consentement par votre DPO.`, owner: 'DPO + équipe CRO' }); }
  if (has('tests_consent_only')) add('tests_consent_only', 'Faible', tools('tests_consent_only'));
  if (has('safari_reassign')) { add('test_safari_reassign', 'Faible', tools('safari_reassign')); recos.push({ axis: PERF_AXIS, p: 'P2', action: 'Faire poser l\'identifiant d\'affectation des tests par le serveur du site, pour qu\'un visiteur Safari garde la même variante au-delà de 7 jours.', owner: 'Équipe CRO + équipe data' }); }
  if (has('flicker_risk')) { add('test_flicker_risk', 'Faible', tools('flicker_risk')); recos.push({ axis: PERF_AXIS, p: 'P2', action: 'Vérifier en navigation que la page d\'origine ne s\'affiche pas avant la variante ; si c\'est le cas, charger l\'outil de test directement dans la page plutôt que par le gestionnaire de balises.', owner: 'Équipe CRO' }); }
  if (has('replay_consent_only')) add('replay_sample_partial', 'Faible', tools('replay_consent_only'));
  // v0.37.4 : l'absence d'outil de test n'est pas un constat (beaucoup de sites n'en ont pas, à juste titre) : rien n'est recommandé
  return { F, recos };
}
// Conversion attendue (contexte saisi au lancement du scan) : observée ou non dans les envois de mesure. Jamais conclue absente :
// le scan ne remplit aucun formulaire, une conversion qui part à la soumission ne peut pas être vue.
function conversionCheck(s) {
  const c = s.context || {}; const conv = String(c.conversion || '').trim();
  if (!conv) return null;
  if (/[\/.]/.test(conv) && !/^[a-z0-9_]+$/i.test(conv)) return { conv, text: `Page de confirmation indiquée (${conv}) : non visitée par le diagnostic, qui ne soumet aucun formulaire. Le déclenchement de la conversion reste à vérifier sur un parcours complet.` };
  const names = new Set();
  Object.values(s.scenarios || {}).forEach((x) => (x.googleHits || []).forEach((h) => (h.events || []).concat(h.en || []).forEach((e) => e && names.add(String(e)))));
  ((s.measurement || {}).collection || []).forEach((x) => (x.events || []).forEach((e) => names.add(String(e).replace(/×\d+$/, ''))));
  const seen = names.has(conv);
  return { conv, seen, text: seen ? `Conversion « ${conv} » observée dans les envois de mesure pendant le diagnostic.` : `Conversion « ${conv} » non observée sur les pages visitées : elle part sans doute à la validation d'un formulaire, que le diagnostic ne soumet pas. À vérifier sur un parcours complet.` };
}

function buildReportCro(s, profile) {
  const r = buildReportBase(s, profile);
  // Toujours recalculé depuis les signaux du scan : un summary.cro enregistré par une version précédente peut être dépassé
  let cro = null;
  try { cro = require('./cro').analyzeCro(s); } catch (_) { cro = s.cro && !s.cro.error ? s.cro : null; }
  r.cro = cro && (cro.experimentation.length || cro.stack.length || cro.integrationsConfigured.length) ? cro : null;
  try { r.croMeasure = cro ? require('./cro').measurability(s, cro) : null; } catch (_) { r.croMeasure = null; }
  // Poids calculés avant la v0.36.1 (taille décompressée, cache recompté) : ignorés, « Ré-analyser » les recalcule
  r.perf = s.perf && s.perf.method === 'transfer-v2' && s.perf.scenarios && Object.keys(s.perf.scenarios).length ? s.perf : null;
  r.perfStale = !!(s.perf && s.perf.scenarios && s.perf.method !== 'transfer-v2');
  r.psi = s.psi && Array.isArray(s.psi.results) && s.psi.results.length ? s.psi : null;
  r.context = s.context || null;
  r.conversion = conversionCheck(s);
  // Axe affiché seulement si le scan apporte de quoi le remplir (outils CRO, poids mesuré ou Core Web Vitals)
  if (!r.cro && !r.perf && !r.psi) return r;
  const { F, recos } = perfFindings(s, r.cro, r.croMeasure, r.perf, r.psi);
  // v0.37.4 : axe affiché seulement s'il a de la matière : Core Web Vitals mesurés, outil de test ou d'analyse comportementale chargé, ou constat
  const hasTools = !!(r.cro && (r.cro.experimentation.length || r.cro.stack.length));
  if (!r.psi && !hasTools && !F.length) return r;
  const P = profile || require('./profile').load();
  const { FINDINGS, matchOffers } = require('./profile');
  const W = { 'Élevé': 3, Moyen: 2, Faible: 1 };
  const known = new Set(r.findings.map((f) => f.id));
  r.findings = [...r.findings, ...F.filter((f) => !known.has(f.id)).map((f) => ({ ...f, ...(FINDINGS[f.id] || { label: f.id, axis: 'perf', media: false }) }))].sort((a, b) => (W[b.level] - W[a.level]) || ((b.media ? 1 : 0) - (a.media ? 1 : 0)));
  r.offers = matchOffers(r.findings, P);
  // Synthèse
  const lvl = F.some((f) => f.level === 'Élevé') ? 'Élevé' : F.some((f) => f.level === 'Moyen') ? 'Moyen' : 'Faible';
  const mob = r.psi ? (r.psi.results || []).find((x) => !x.error && x.strategy === 'mobile' && (x.page || x.origin)) : null;
  const fd = mob ? mob.page || mob.origin : null;
  const seen = [
    fd && fd.lcpMs ? `Affichage mobile ${(fd.lcpMs.p75 / 1000).toFixed(1).replace('.', ',')} s (${fd.lcpMs.category})` : null,
    r.cro && r.cro.experimentation.length ? `Test : ${r.cro.experimentation.map((x) => x.tool).join(', ')}` : null,
    F.find((f) => f.id === 'perf_heavy_third_party') ? F.find((f) => f.id === 'perf_heavy_third_party').detail : null,
  ].filter(Boolean).join(' · ') || 'Mesures de vitesse et outils de test relevés';
  const impact = [
    F.some((f) => f.id === 'perf_cwv_poor') ? 'Pages lentes pour une partie des visiteurs mobiles' : null,
    F.some((f) => /^tests_|^test_/.test(f.id)) ? 'Résultats de tests à interpréter avec prudence' : null,
    F.some((f) => f.id === 'perf_heavy_third_party' && f.level !== 'Faible') ? 'Balises marketing chargées avant l\'affichage : page d\'arrivée ralentie' : null,
  ].filter(Boolean).join(' ; ') || 'Pas de frein mesuré sur ce périmètre';
  r.synth.push({ axis: PERF_AXIS, seen, impact, level: lvl });
  r.order = [...r.order.filter((x) => x !== PERF_AXIS), PERF_AXIS];
  const PR = ['P1', 'P2', 'P3', 'À étudier'];
  r.recos = [...r.recos, ...recos].sort((a, b) => r.order.indexOf(a.axis) - r.order.indexOf(b.axis) || PR.indexOf(a.p) - PR.indexOf(b.p));
  r.perfAxis = true;
  return r;
}

function croHtml(c, measure, perf) {
  if (!c && !perf) return '';
  c = c || { experimentation: [], stack: [], integrationsConfigured: [] };
  const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const SIT = { collecte: 'Collecte', script: 'Script chargé, sans envoi' };
  const sit = (v) => (v === undefined ? 'Non testé' : SIT[v] || (v ? 'Chargé' : 'Rien'));
  const parts = ['<h2>Outils d\'optimisation de la conversion</h2>'];
  if (c.experimentation.length) {
    parts.push(`<h3>Outils de test et d'expérimentation</h3>${table(['Outil', 'Chargement', 'Affectation des variantes', 'Consentement', 'Tests observés'], c.experimentation.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.loading)}</td><td>${esc(x.assignment === 'serveur' ? 'Par le serveur du site' : x.assignment === 'navigateur' ? 'Dans le navigateur' : x.assignment)}</td><td>${esc(x.waitsConsent === true ? `Attend le consentement${x.consentEvidence ? ` (${x.consentEvidence})` : ''}` : x.waitsConsent === false ? (/^cookie/.test(x.consentEvidence || '') ? `Partiel : ${x.consentEvidence}` : `Actif sans choix du visiteur${x.consentEvidence ? ` (${x.consentEvidence})` : ''}`) : 'À confirmer')}</td><td>${esc(x.experiments && x.experiments.length ? x.experiments.map((e) => `${e.name}${e.group ? ` (groupe ${e.group})` : ''}`).join(', ') : 'Non visibles depuis le navigateur')}</td></tr>`))}`);
    c.experimentation.filter((x) => x.recording && x.recording.allowed).forEach((x) => parts.push(`<p>La configuration de ${esc(x.tool)} autorise l'enregistrement des sessions${x.recording.rate != null ? ` (${Math.round(x.recording.rate * 100)} % des sessions)` : ''}${x.recording.privacy ? `, avec un masquage des saisies « ${esc(x.recording.privacy)} »` : ''}. La configuration montre que l'enregistrement est permis, pas qu'il est actif. La recommandation de la CNIL sur le rejeu de session demande un consentement préalable et le masquage des champs saisis : à vérifier avec vos équipes.</p>`));
  }
  if (c.stack.length) {
    parts.push(`<h3>Analyse, écoute client et performance</h3>${table(['Famille', 'Outil', 'Sans choix du visiteur', 'Après « Tout refuser »', 'Après acceptation'], c.stack.map((x) => `<tr><td>${esc(x.category)}</td><td><b>${esc(x.tool)}</b></td><td>${esc(sit(x.seen.preconsent))}</td><td>${esc(sit(x.seen.refuse))}</td><td>${esc(sit(x.seen.accept))}</td></tr>`))}`);
  }
  if (c.integrationsConfigured.length) {
    parts.push(`<p class="small">Cités dans la configuration ou le code d'un autre outil, sans aucun chargement observé : ${esc(c.integrationsConfigured.map((x) => `${x.tool} (${/^code de /.test(x.via) ? `cité dans le ${x.via}` : `configuration de ${x.via}`})`).join(', '))}. Ces outils ne sont pas comptés comme en place.</p>`);
  }
  measure = (measure || []).filter((x) => x.id !== 'no_test_tool');
  if (measure && measure.length) {
    parts.push(`<h3>Mesurabilité des tests</h3><ul>${measure.map((x) => `<li><b>${esc(x.label)}</b>. ${esc(x.detail)}</li>`).join('')}</ul>`);
  }
  if (perf) {
    const ko = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.round(b / 1024)} Ko`);
    const SIT = [['preconsent', 'Sans choix du visiteur'], ['refuse', 'Après « Tout refuser »'], ['accept', 'Après acceptation']].filter(([k]) => perf.scenarios[k]);
    parts.push(`<h3>Poids des outils tiers</h3>${table(['Situation', 'Requêtes (dont domaines tiers)', 'Scripts d\'outils tiers reconnus', 'Poids de ces scripts', 'Réponse du serveur du site'], SIT.map(([k, label]) => { const x = perf.scenarios[k]; return `<tr><td>${esc(label)}</td><td>${x.requests} (${x.requests3p})</td><td>${x.toolScripts}</td><td>${esc(ko(x.toolBytes))}</td><td>${x.ttfbMs != null ? `${x.ttfbMs} ms` : 'non mesuré'}</td></tr>`; }))}`);
    const acc = perf.scenarios.accept;
    const unk = acc ? acc.categories.find((x) => x.category === 'Domaines non identifiés') : null;
    if (unk && unk.scripts) parts.push(`<p class="small">Non comptés ci-dessus : ${unk.scripts} script(s), ${ko(unk.bytes)}, servis par des domaines non identifiés (${esc(unk.tools.slice(0, 3).join(', '))}) : ressources du site lui-même ou outils non reconnus.</p>`);
    const cats = acc ? acc.categories.filter((x) => x.category !== 'Domaines non identifiés') : [];
    if (cats.length) parts.push(`<p>Après acceptation, par famille : ${esc(cats.map((x) => `${x.category} ${ko(x.bytes)} (${x.tools.slice(0, 3).join(', ')})`).join(' ; '))}.</p>`);
    const top = acc && acc.tools ? acc.tools.slice(0, 8) : [];
    if (top.length) parts.push(`${table(['Outil (après acceptation)', 'Famille', 'Requêtes', 'Poids'], top.map((x) => `<tr><td><b>${esc(x.tool)}</b></td><td>${esc(x.category)}</td><td>${x.requests}</td><td>${esc(ko(x.bytes))}</td></tr>`))}`);
    if (perf.acceptDelta && perf.acceptDelta.toolScripts > 0) parts.push(`<p>L'acceptation ajoute ${perf.acceptDelta.toolScripts} script(s) d'outils tiers, soit ${esc(ko(perf.acceptDelta.toolBytes))} de plus par parcours.</p>`);
    // v0.37.14 : mêmes balises et même total que le constat de synthèse (avant l'affichage, hors gestionnaire de balises et CMP, cités à part)
    const NEED = ['Gestion des balises', 'Gestion du consentement'];
    const before = acc ? (acc.beforeDisplay || []).filter((x) => !NEED.includes(x.category)) : [];
    const beforeNeed = acc ? (acc.beforeDisplay || []).filter((x) => NEED.includes(x.category)) : [];
    if (before.length) parts.push(`<p>Sur la page d'arrivée, balises chargées avant l'affichage de la page, donc susceptibles de la ralentir : ${esc(before.slice(0, 6).map((x) => `${x.tool} (${ko(x.bytes)})`).join(', '))}, soit ${esc(ko(before.reduce((t, x) => t + (x.bytes || 0), 0)))}${beforeNeed.length ? `. S'y ajoutent, nécessaires au site : ${esc(beforeNeed.map((x) => `${x.tool} (${ko(x.bytes)})`).join(', '))}` : ''}${perf.experimentationBeforeDisplay && perf.experimentationBeforeDisplay.length ? `. L'outil de test ${esc(perf.experimentationBeforeDisplay.join(', '))} en fait partie : un masquage de la page en attendant la variante est probable, à vérifier` : ''}.</p>`);
    parts.push(`<p class="small">${esc(perf.limits)}</p>`);
  }
  return parts.join('\n');
}

// Core Web Vitals (scan UX, core/psi.js) : terrain d'abord (visiteurs réels), labo ensuite
function psiHtml(psi) {
  const rows = psi && Array.isArray(psi.results) ? psi.results : [];
  if (!rows.length) return '';
  const table = (head, rs) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rs.join('')}</tbody></table>`;
  const f = (x, unit) => (x ? `${unit === 's' ? (x.p75 / 1000).toFixed(1).replace('.', ',') + ' s' : unit === 'ms' ? `${x.p75} ms` : String(x.p75).replace('.', ',')} (${x.category})` : 'non disponible');
  const path = (u) => { try { return new URL(u).pathname; } catch (_) { return u; } };
  const ok = rows.filter((x) => !x.error);
  const body = ok.map((x) => { const fd = x.page || x.origin; const lvl = x.page ? 'page' : x.origin ? 'site entier' : '';
    return `<tr><td>${esc(path(x.url))}</td><td>${x.strategy === 'mobile' ? 'Mobile' : 'Ordinateur'}</td><td>${esc(fd ? f(fd.lcpMs, 's') : 'trafic insuffisant')}</td><td>${esc(fd ? f(fd.inpMs, 'ms') : '')}</td><td>${esc(fd ? f(fd.cls, '') : '')}</td><td>${esc(lvl)}</td><td>${x.lab && x.lab.performance != null ? x.lab.performance : ''}</td></tr>`; });
  const fails = rows.filter((x) => x.error);
  const tp = (ok.find((x) => x.strategy === 'mobile' && x.lab && x.lab.thirdParty && x.lab.thirdParty.length) || {}).lab;
  return [
    '<h3>Vitesse ressentie par vos visiteurs (Core Web Vitals)</h3>',
    ok.length ? table(['Page', 'Appareil', 'Affichage du contenu principal (LCP)', 'Réactivité (INP)', 'Stabilité (CLS)', 'Données de', 'Score labo /100'], body) : '',
    ok.length ? `<p class="small">Visiteurs réels sur 28 jours (75e percentile, rapport d'expérience utilisateur de Chrome) ; « site entier » quand la page seule n'a pas assez de trafic. Score labo : un test sur un téléphone simulé, indicatif. Mesure du ${esc(String(ok[0].fetchedAt || '').slice(0, 10))}.</p>` : '',
    tp ? `<p>Outils tiers qui ralentissent le plus la page d'arrivée sur mobile (test labo) : ${esc(tp.thirdParty.filter((x) => x.blockingTimeMs > 0).slice(0, 5).map((x) => `${x.entity} (${x.blockingTimeMs} ms de blocage)`).join(', ') || 'aucun blocage notable')}.</p>` : '',
    fails.length ? `<p class="small">Mesure non disponible pour ${fails.length} page(s).</p>` : '',
  ].join('\n');
}

function renderReportCro(r, opts) {
  let html = renderReportModes(r, opts);
  if (!r.perfAxis) return html;
  const table = (head, rs) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rs.join('')}</tbody></table>`;
  const n = (html.match(/<h2>Axe \d+ — /g) || []).length + 1;
  const ctx = r.context && (r.context.objective || r.context.siteType) ? `<p>Objectif principal indiqué : <b>${esc(r.context.objective || 'non précisé')}</b>${r.context.siteType ? ` (${esc(r.context.siteType)})` : ''}.${r.conversion ? ` ${esc(r.conversion.text)}` : ''}</p>` : r.conversion ? `<p>${esc(r.conversion.text)}</p>` : '';
  // Vitesse d'abord (Core Web Vitals, poids), puis capacité à tester (outils, mesurabilité), puis outils d'analyse
  const p1 = psiHtml(r.psi);
  const c1 = croHtml(r.cro, r.croMeasure, r.perf).replace(/<h2>[^<]*<\/h2>\n?/, '');
  const sec = `<h2>Axe ${n} — ${PERF_AXIS}</h2>\n${ctx}\n${p1}\n${c1}`;
  const at = html.indexOf('<h2>Recommandations</h2>');
  if (at > -1) html = `${html.slice(0, at)}${sec}\n\n${html.slice(at)}`;
  return html.replace('les performances et capacité à tester', 'les performances et la capacité à tester');
}

// v0.37.23 : parcours de conversion (core/conversion.js) : constats, recommandations et bloc du rapport, quand un parcours est rattaché à l'audit
const CONV_RECO = {
  conv_not_sent: (f) => `Envoyer les étapes ${f.detail} (déjà préparées dans le dataLayer) à GA4 et aux plateformes publicitaires.`,
  conv_dup: (f) => `Supprimer le double envoi (${f.detail}) : une seule balise par événement et par plateforme.`,
  conv_no_value: (f) => `Compléter les envois du tunnel (${f.detail}) : valeur, devise et liste des produits.`,
  conv_ads_missing: () => 'Envoyer les étapes du tunnel au pixel Meta (AddToCart, InitiateCheckout ou Lead), avec le même event_id que l\'API Conversions si elle est utilisée.',
};
function withConversion(r, s, profile) {
  if (!r || !s || !s.conversionJourney) return r;
  let cv; try { cv = require('./conversion').analyzeConversion(s.conversionJourney, s); } catch (_) { return r; }
  if (!cv) return r;
  r.convJourney = cv;
  const { FINDINGS, matchOffers } = require('./profile'); const W = { 'Élevé': 3, Moyen: 2, Faible: 1 };
  const known = new Set(list(r.findings).map((f) => f.id));
  cv.findings.forEach((f) => { if (!known.has(f.id)) r.findings.push({ ...(FINDINGS[f.id] || { label: f.id, axis: 'ads', media: true }), id: f.id, level: f.level, detail: f.detail }); });
  r.findings.sort((a, b) => (W[b.level] - W[a.level]));
  try { r.offers = matchOffers(r.findings, profile || require('./profile').load()); } catch (_) { /* offres inchangées */ }
  cv.findings.forEach((f) => { if (CONV_RECO[f.id]) r.recos.push({ axis: AXN.ads, p: f.level === 'Élevé' ? 'P1' : 'P2', action: CONV_RECO[f.id](f), owner: 'Équipe tag management' }); });
  return r;
}
function renderConversion(html, r) {
  const cv = r && r.convJourney; if (!cv || !cv.type || typeof html !== 'string') return html;
  const tools = cv.tools.length ? cv.tools : ['GA4'];
  const cell = (st, t) => (!st.done ? '<span class="muted">non testé</span>' : st.sent[t] ? (st.dup.includes(t) ? '<b>oui, en double</b>' : 'oui') : 'non');
  const rows = cv.steps.map((st) => `<tr><td><b>${esc(st.label)}</b>${st.page ? `<div class="small muted">${esc(st.page)}</div>` : ''}</td><td>${st.done ? (st.pushed ? `oui <span class="small muted">${esc(st.pushedName)}</span>` : 'non') : '<span class="muted">non testé</span>'}</td>${tools.map((t) => `<td>${cell(st, t)}</td>`).join('')}<td class="small">${st.done && st.missing.length ? `sans ${esc(st.missing.join(', '))}` : ''}</td></tr>`).join('');
  const block = `<div class="long"><h2>Parcours de conversion</h2>
<p>Parcours ${cv.type === 'ecommerce' ? 'd\'achat' : 'de formulaire'} rejoué dans un navigateur, ${cv.consentless ? '<b>sans consentement donné</b> (les outils qui attendent le choix n\'apparaissent pas)' : 'après acceptation des cookies'} : ce que le site prépare (dataLayer) et ce que chaque outil reçoit, étape par étape.</p>
<table><thead><tr><th>Étape</th><th>dataLayer</th>${tools.map((t) => `<th>${esc(t)}</th>`).join('')}<th>Remarque</th></tr></thead><tbody>${rows}</tbody></table>
<p class="small muted">oui : reçu · en double : reçu deux fois pour une seule action · non : rien reçu · non testé : étape non faite pendant le parcours. Google Ads et Floodlight : envois partis dans les 5 secondes qui suivent l'étape. ${esc(cv.note)}</p></div>
`;
  const at = html.indexOf('<h2>Recommandations</h2>');
  return at > -1 ? html.slice(0, at) + block + html.slice(at) : html.replace('</body>', `${block}</body>`);
}

// v0.37.21 : relecture avant envoi (captures/<id>/review.json) : constats, points d'attention et recommandations écartés retirés du rapport et du mail
function reviewKey(x) { const s = String(x || ''); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function applyReview(r, rv, profile) {
  if (!r || !rv) return r;
  const exF = new Set(list(rv.excludedFindings)); const exA = new Set(list(rv.excludedAttention)); const exR = new Set(list(rv.excludedRecos));
  if (exF.size) { r.findings = list(r.findings).filter((f) => !exF.has(f.id)); try { r.offers = require('./profile').matchOffers(r.findings, profile || require('./profile').load()); } catch (_) { /* offres inchangées */ } }
  if (exA.size) r.attention = list(r.attention).filter((a) => !exA.has(reviewKey(`${a.tool}|${a.what}`)));
  if (exR.size) r.recos = list(r.recos).filter((x) => !exR.has(reviewKey(x.action)));
  if (exF.size) withTarget(r, null); // v0.37.28 : statuts des étapes recalculés sans les constats écartés
  return r;
}

// v0.37.28 : la synthèse du rapport prend le statut des étapes du parcours cible (core/target.js), comme la page d'audit
const STEP_ID = { [AXN.consent]: 'conformite', [AXN.cm]: 'consent_mode', [AXN.ads]: 'signaux', [AXN.collect]: 'first_party' };
function withTarget(r, s) {
  const { computeTarget } = require('./target');
  const t = computeTarget(r, s); r.target = t; r.targetCtx = t.ctx;
  const byLevel = (l) => (l === 'Élevé' ? 'prioritaire' : l === 'Moyen' ? 'à traiter' : 'à vérifier');
  (r.synth || []).forEach((x) => { const st = t.steps.find((y) => y.id === STEP_ID[x.axis]); x.status = st ? st.status : byLevel(x.level); });
  (r.synth || []).sort((a, b) => STEP_ORDER.indexOf(a.axis) - STEP_ORDER.indexOf(b.axis));
  (r.recos || []).sort((a, b) => STEP_ORDER.indexOf(a.axis) - STEP_ORDER.indexOf(b.axis));
  return r;
}

module.exports = { buildReport: (s, p) => withTarget(withConversion(buildReportCro(s, p), s, p), s), renderReport: (r, o) => renderConversion(renderReportCro(r, o), r), renderReportFull, croHtml, psiHtml, conversionCheck, PERF_AXIS, applyReview, reviewKey };
