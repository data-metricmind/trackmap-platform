// report/conformite.js — Étape 1, Conformité : outils × situations de consentement (sans choix, après refus, après acceptation), points d'attention.
// Extrait de buildReport (core/report.js, v0.37.29) sans changement de comportement : reçoit ce qui a été calculé avant, rend ce qui sert après.
const { list, join, cleanTool, FAMILY, familyOf, COOKIE_CAT, brand } = require('./util');

function conformite(ctx) {
  const { s, m, tr, domain, refuseTested, exemptHint } = ctx;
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
    const { resolveVendor: rv } = require('../vendors');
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
  const { resolveVendor } = require('../vendors');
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
    const verdict = !preBad && !refBad ? (t.ping || t.pingRefuse ? 'Envois sans cookie : à valider avec le DPO' : cookieCheck ? 'Cookie après refus : à vérifier' : refuseTested ? 'Conforme' : 'Conforme sans choix · refus non testé')
      : analytics ? (exemptHint(t.tool) ? 'Exemption probable, à confirmer' : 'Exemption à confirmer')
        : 'Non conforme';
    return { ...t, family: familyOf(t.category), preTxt: !preBad && t.ping ? `Envoi sans cookie (×${t.ping})` : sit(t.pre, t.cookiesPre), refTxt: !refuseTested ? 'Non testé' : !refBad && t.pingRefuse ? `Envoi sans cookie (×${t.pingRefuse})${cookieCheck ? ` · cookie ${t.cookiesRefuse.slice(0, 2).join(', ')} présent en fin de parcours, à vérifier` : ''}` : cookieCheck ? `Cookie présent en fin de parcours (${t.cookiesRefuse.slice(0, 2).join(', ')}) : à vérifier` : sit(t.refuse, t.cookiesRefuse), verdict, bad: preBad || refBad, analytics, cookieCheck };
  });
  const famRows = Object.values(rows1.reduce((acc, r) => {
    const k = r.family.name;
    (acc[k] = acc[k] || { family: r.family, tools: [], pre: [], ref: [], verdicts: new Set() });
    acc[k].tools.push(r.tool); if (r.preTxt !== 'Rien' && !/^Envoi/.test(r.preTxt)) acc[k].pre.push(r.tool); (acc[k].ping = acc[k].ping || []); if (/^Envoi/.test(r.preTxt)) acc[k].ping.push(r.tool);
    (acc[k].refPing = acc[k].refPing || []); if (refuseTested && /^Envoi/.test(r.refTxt)) acc[k].refPing.push(r.tool); else if (refuseTested && r.cookieCheck) (acc[k].refCheck = acc[k].refCheck || []).push(r.tool); else if (refuseTested && r.refTxt !== 'Rien') acc[k].ref.push(r.tool);
    if (refuseTested && r.cookieCheck && /^Envoi/.test(r.refTxt)) (acc[k].refCheck = acc[k].refCheck || []).push(r.tool);
    (acc[k].acc = acc[k].acc || []); if (r.accept) acc[k].acc.push(r.tool);
    acc[k].verdicts.add(r.verdict); return acc;
  }, {})).map((f) => ({
    family: f.family.name, role: f.family.role, tools: join(f.tools),
    pre: [f.pre.length ? `Actif : ${join(f.pre)}` : null, (f.ping || []).length ? `Envoi sans cookie : ${join(f.ping)}` : null].filter(Boolean).join(' · ') || 'Rien',
    ref: !refuseTested ? 'Non testé' : [f.ref.length ? `Actif : ${join(f.ref)}` : null, (f.refPing || []).length ? `Envoi sans cookie : ${join(f.refPing)}` : null, (f.refCheck || []).length ? `Cookie à vérifier : ${join(f.refCheck)}` : null].filter(Boolean).join(' · ') || 'Rien',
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
    what: `Sans choix du visiteur${list(tr.afterRefuseCookielessPings).some((x) => !/microsoft/i.test(x.tool)) ? ', et après « Tout refuser »' : ''}, envois « sans cookie » du Consent Mode Advanced (gcs=G100) : GA4 vers le relais server-side du site (${ga4Relay.join(', ')})${ccmBefore ? ', et balise Google vers le domaine publicitaire de Google (/ccm/collect, page vue)' : ''}.`,
    why: `Aucun cookie n'est lu ni déposé. Les envois GA4 arrivent sur le relais du site : ce qu'il transmet ensuite à Google n'est pas visible depuis le navigateur.${ccmBefore ? ' Les envois de la balise Google arrivent, eux, directement chez Google (adresse de la page, référent, horodatage, navigateur, et l\'adresse IP inhérente à toute requête).' : ''} La CNIL ne s'est pas prononcée sur ce mode : il doit être validé par le DPO, ou remplacé par le mode Basic.`,
    level: 'Moyen',
  });
  else if (googlePing.length) attention.push({
    tool: join(googlePing),
    what: `Envoi à Google dès l'arrivée, sans choix du visiteur${list(tr.afterRefuseCookielessPings).some((x) => !/microsoft/i.test(x.tool)) ? ', et après « Tout refuser »' : ''} : envois « sans cookie » du Consent Mode Advanced (gcs=G100).`,
    why: 'Aucun cookie n\'est lu ni déposé, mais chaque page vue est transmise à Google (adresse de la page, référent, horodatage, navigateur, et l\'adresse IP inhérente à toute requête). La CNIL ne s\'est pas prononcée sur ce mode : il doit être validé par le DPO, ou remplacé par le mode Basic.',
    level: 'Moyen',
  });
  attention.sort((a, b) => (a.level === b.level ? 0 : a.level === 'Élevé' ? -1 : 1));
  const nonConf = rows1.filter((r) => r.verdict === 'Non conforme');
  const level1 = nonConf.some((r) => ['Ads', 'CRM/Email'].includes(r.category)) ? 'Élevé' : rows1.some((r) => r.bad) ? 'Moyen' : 'Faible';

  return { rows1, famRows, attention, loadedOnly, pingTools, ga4Relay, relayOnly, ccmBefore, msPing, nonConf, level1 };
}

module.exports = { conformite };
