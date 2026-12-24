#!/usr/bin/env node
// rules.js — Règles de cohérence (v0.37.43), lancées par npm test. Elles valent pour tous les scans de test, plus quelques cas construits.
// 1. Une étape n'est « en place » ou « sans objet » que si les situations dont elle dépend ont été observées de façon fiable.
// 2. Meta : « pas de déduplication » seulement si le pixel et la passerelle sont tous deux visibles, sans identifiant commun.
// 5. Échéances à venir : seulement si observé, jamais dans le mail.
// 4. Combo cible : palier de collecte de l'outil de mesure principal, jamais deviné quand aucun envoi n'est observé.
// 6. L'essentiel : 3 priorités au plus, prouvées, et la relecture avant envoi s'y applique.
// 3. Offres : les mêmes sur la page d'audit, dans le rapport, dans le suivi et dans le mail.
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..'); const FIX = path.join(__dirname, 'fixtures');
const R = require('../core/report'); const { prospectOf } = require('../core/prospect'); const { unreliableScenarios, STEPS } = require('../core/target');
const prof = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'profile.default.json'), 'utf8'));
const P = { ...prof, angle: prof.angle || 'media', email: prof.email || {}, offers: prof.offers || [], custom: false };
const load = (n) => JSON.parse(fs.readFileSync(path.join(FIX, `${n}.summary.json`), 'utf8'));
const textOf = (h) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
let ok = 0; const errs = []; const t = (cond, label) => { if (cond) ok++; else errs.push(label); };
const statusOf = (r) => Object.fromEntries(r.target.steps.map((x) => [x.id, x.status]));

for (const n of fs.readdirSync(FIX).filter((f) => f.endsWith('.summary.json')).map((f) => f.replace('.summary.json', ''))) {
  const s = load(n); const r = R.buildReport(s, P); const html = R.renderReport(r); const p = prospectOf(s, P);
  const bad = unreliableScenarios(s); const st = statusOf(r);
  STEPS.filter((x) => x.needs.some((k) => bad.includes(k))).forEach((x) => t(!['en place', 'sans objet'].includes(st[x.id]), `${n} : ${x.title} « ${st[x.id]} » alors que la situation n'a pas été observée (${bad.join(', ')})`));
  // Titres affichés dans « Notre accompagnement » du rapport
  const sec = (html.split('<h2>Notre accompagnement</h2>')[1] || '').split('<h2>')[0]; const inReport = P.offers.map((o) => o.title).filter((x) => textOf(sec).includes(x));
  t(p.offers.length <= 2 && p.offers.length === inReport.length && p.offers.every((x) => inReport.includes(x)), `${n} : offres du suivi (${p.offers.join(', ')}) différentes du rapport (${inReport.join(', ')})`);
  t(p.target.steps.flatMap((x) => x.offers.map((o) => o.title)).every((x) => inReport.includes(x)), `${n} : la page d'audit cite une offre absente du rapport`);
  if (inReport.length && p.email.offer) t(inReport.includes((P.offers.find((o) => o.id === p.email.offer) || {}).title), `${n} : le mail cite une offre absente du rapport`);
}

// Cofidis : acceptation non enregistrée le 24/11, réussie le 25/11
const cof = R.buildReport(load('cofidis-2026-11-24'), P);
t(statusOf(cof).consent_mode === 'à vérifier' && statusOf(cof).signaux === 'à vérifier', 'Cofidis 24/11 : Consent Mode et Signaux doivent être « à vérifier »');
t(!/En place : Consent Mode/.test(textOf(R.renderReport(cof))), 'Cofidis 24/11 : le rapport annonce Consent Mode en place');
t(statusOf(R.buildReport(load('cofidis-2026-11-25'), P)).consent_mode === 'prioritaire', 'Cofidis 25/11 : Consent Mode doit être prioritaire');
// Relecture avant envoi : écarter un constat ne rend pas verte une étape non observée
const rv = R.applyReview(R.buildReport(load('cofidis-2026-11-24'), P), { excludedFindings: ['safari_id'] }, P);
t(statusOf(rv).consent_mode === 'à vérifier', 'Relecture : une étape non observée redevient « en place »');

// Meta : cas construits à partir d'un vrai scan (preuve au format de core/measurement.js)
const META = [
  ['pixel seul, sans identifiant', 'ko', 'Pixel sans event_id → pas de déduplication CAPI (un envoi serveur éventuel n\'est pas vérifiable en crawl)', 'meta_capi_unverified'],
  ['pixel seul, avec identifiant', 'partiel', 'event_id présent sur le pixel : déduplication possible si l\'API Conversions est en place', 'meta_capi_unverified'],
  ['passerelle et pixel, sans identifiant', 'partiel', 'Passerelle Conversions API détectée (x/events?cee=, 3 requête(s)) : Meta en server-side partiel · pas d\'event_id (eid) sur le pixel : déduplication non vérifiable', 'meta_no_dedup'],
  ['passerelle et pixel, avec identifiant', 'partiel', 'Passerelle Conversions API détectée (x/events?cee=, 3 requête(s)) · event_id (eid) présent sur le pixel : déduplication possible', 'meta_capi_unverified'],
  ['passerelle sans pixel', 'partiel', 'Passerelle Conversions API détectée (x/events?cee=, 3 requête(s)) · aucun hit pixel observé', 'meta_capi_unverified'],
  ['relais first-party', 'ok', 'Pixel relayé en 1st-party', 'meta_capi_unverified'],
  ['acceptation non appliquée', 'à vérifier', 'Acceptation NON appliquée par le script : contrôle impossible. Pixel sans event_id → pas de déduplication CAPI', 'meta_capi_unverified'],
  ['pas de Meta', 'n/a', 'Pas de pixel Meta', null],
];
for (const [name, status, evidence, want] of META) {
  const s = load('thoiry-2026-11-23'); Object.assign(s.measurement.combo.checks.find((c) => c.id === 'meta_capi'), { status, evidence });
  const got = R.buildReport(s, P).findings.filter((f) => /^meta_/.test(f.id)).map((f) => f.id);
  t(want ? got.length === 1 && got[0] === want : !got.length, `Meta, ${name} : attendu ${want || 'aucun constat'}, obtenu ${got.join(', ') || 'aucun'}`);
}

// Combo cible : paliers de la collecte
const TIER = { 'cofidis-2026-11-25': 1, 'thoiry-2026-11-23': 1, 'amex-2026-11-19': 2, 'aesio-2026-12-03': 2, 'mustela-2026-11-24': 2, 'macif-v036': 3, 'perf-cache': null };
for (const [n, want] of Object.entries(TIER)) { const T = R.buildReport(load(n), P).target; t(T.tier.current === want, `Palier ${n} : attendu ${want}, obtenu ${T.tier.current}`); t(T.steps.every((x) => x.short), `Combo ${n} : une étape sans résumé`); }
const macif = R.buildReport(load('macif-v036'), P).target.tier; t(macif.others.some((o) => /Piano/.test(o.tool) && o.tier === 2), 'Palier Macif : Piano au palier 2 doit être signalé à côté de GA4');
const e = load('macif-v036'); e.measurement.collection.forEach((c) => { if (c.id === 'ga4') { c.clientScenario = 'E'; } }); t(R.buildReport(e, P).target.tier.current === 4, 'Palier même origine : attendu 4');
t(R.applyReview(R.buildReport(load('cofidis-2026-11-25'), P), { excludedFindings: ['safari_id'] }, P).target.tier.current === 1, 'Relecture : le palier de collecte est perdu');

// Échéances à venir (core/deadlines.js) : seulement si observé, dans le rapport, jamais dans le mail ni dans les constats
const { deadlinesFor, DEADLINES } = require('../core/deadlines'); const SRC = require('../config/sources.json');
const ids = (n, d) => deadlinesFor(load(n), new Date(d || '2026-12-23')).map((x) => x.id).join(',');
t(ids('aesio-2026-12-03') === 'sgtm_ip,ga4_ads_ip', 'Échéances Aesio : relais server-side + GA4 et Google Ads attendus');
t(ids('thoiry-2026-11-23') === 'ga4_ads_ip', 'Échéances Thoiry : pas de relais server-side, seule l\'échéance GA4 / Google Ads attendue');
t(ids('cofidis-2026-11-25') === '' && ids('amex-2026-11-19') === '', 'Échéances : rien sans relais server-side ni Google Analytics');
t(deadlinesFor(load('aesio-2026-12-03'), new Date('2027-01-10'))[0].when === 'À partir du 11 janvier 2027' && deadlinesFor(load('aesio-2026-12-03'), new Date('2027-01-11'))[0].when === 'Depuis le 11 janvier 2027', 'Échéances : passage de « à partir du » à « depuis le »');
t(DEADLINES.every((d) => d.sources.length && d.sources.every((k) => SRC.sources[k])), 'Échéances : une source inconnue');
t(Object.values({ ...SRC.byCheck, ...SRC.byOffer }).flat().every((k) => SRC.sources[k]), 'sources.json : un renvoi vers une source inconnue');
{ const s = load('aesio-2026-12-03'); const p = prospectOf(s, P); t(/Échéances à venir/.test(textOf(R.renderReport(R.buildReport(s, P)))) && !/adresse IP|11 janvier/i.test(p.email.body), 'Échéances : dans le rapport, pas dans le mail'); }
t(!/Échéances à venir/.test(textOf(R.renderReport(R.buildReport(load('cofidis-2026-11-25'), P)))), 'Échéances : section vide affichée');
// Balise Google chargée par gtm.js, et résolution d'identité (sans confondre load.gtm.site.com avec ad.gt)
const { containerOfUrl } = require('../core/measurement'); const { resolveVendor } = require('../core/vendors');
t(containerOfUrl('https://www.googletagmanager.com/gtm.js?id=G-ABC123').loader === 'gtm.js' && !containerOfUrl('https://www.googletagmanager.com/gtag/js?id=G-ABC123').loader, 'Balise Google : installation par gtm.js mal reconnue');
{ const s = load('thoiry-2026-11-23'); s.measurement.tags.containers.push({ id: 'G-ABC123', type: 'Google tag', loader: 'gtm.js' }); t(deadlinesFor(s).some((x) => x.id === 'gtag_unsupported' && x.when === 'Prochainement'), 'Échéances : balise Google chargée par gtm.js non signalée'); }
t(resolveVendor('https://a.ad.gt/api').tool === 'Audigent' && resolveVendor('https://load.gtm.site.fr/gtm.js?id=GTM-A').tool !== 'Audigent', 'Audigent confondu avec un relais load.gtm');

// Serveur et local : même scan = identique ; blocage, écart et scan local douteux distingués
const { comparePlaces } = require('../core/compare'); const cp = (a, b) => comparePlaces(a, b, P).result; const c25 = load('cofidis-2026-11-25');
t(cp(c25, c25) === 'same', 'Serveur : un même scan doit être identique');
t(cp(c25, { ...c25, valid: false }) === 'blocked', 'Serveur : site bloqué non signalé');
t(cp(c25, load('cofidis-2026-11-24')) === 'diff', 'Serveur : acceptation manquée sur le serveur non signalée');
t(cp(load('cofidis-2026-11-24'), c25) === 'skip', 'Serveur : scan local douteux pris pour référence');

// v0.37.47 : l'essentiel (première page du rapport, haut de la page d'audit), sur tous les scans de test
const { priorities, situationTxt } = require('../core/overview'); const { REGISTRY: REG } = require('../core/findings');
fs.readdirSync(path.join(__dirname, 'fixtures')).filter((f) => f.endsWith('.summary.json')).forEach((f) => {
  const n = f.replace('.summary.json', ''); const s = load(n); if (!s.measurement || s.valid === false) return;
  const r = R.buildReport(s, P); const pr = priorities(r.target); const leads = r.target.steps.filter((x) => pr.some((y) => y.step === x.title)).map((x) => x.lead);
  t(pr.length <= 3 && leads.every((x) => x && REG[x].proof !== 'a_confirmer'), `Essentiel ${n} : une priorité sans preuve (${leads.join(', ')})`);
  t(pr.every((x) => x.label && x.impact && x.action), `Essentiel ${n} : priorité incomplète`);
  const txt = textOf(R.renderReport(r)); t(txt.indexOf("L'essentiel") >= 0 && txt.indexOf("L'essentiel") < txt.indexOf('Synthèse'), `Essentiel ${n} : absent du début du rapport`);
});
{ const s = load('cofidis-2026-11-24'); const o = R.buildReport(s, P).overview; t(situationTxt(o.situations.find((x) => x.id === 'accept')) === 'Non observé de façon fiable', 'Essentiel : acceptation douteuse présentée comme observée'); }
{ const s = load('macif-v036'); const r = R.buildReport(s, P); const first = priorities(r.target)[0]; const id = r.target.steps.find((x) => x.title === first.step).lead;
  const after = priorities(R.applyReview(R.buildReport(s, P), { excludedFindings: [id] }, P).target); t(!after.some((x) => x.label === first.label), 'Essentiel : un constat écarté à la relecture reste en première page'); }
{ const s = load('macif-v036'); const r = R.buildReport(s, P); const a = r.attention.find((x) => r.overview.situations[0].tools.some((y) => y.tool === x.tool));
  const x = R.applyReview(R.buildReport(s, P), { excludedAttention: r.attention.filter((y) => y.tool === a.tool).map((y) => R.reviewKey(`${y.tool}|${y.what}`)) }, P);
  t(!x.overview.situations.slice(0, 2).some((y) => y.tools.some((z) => z.tool === a.tool)), 'Essentiel : un point d\'attention écarté reste en première page'); }
{ // Archive .zip : relue par son répertoire central
  const { zip, crc32 } = require('../core/zip'); const z = zip([{ name: 'a.pdf', data: Buffer.from('un') }, { name: 'é.pdf', data: Buffer.from('deux') }]);
  const end = z.length - 22; let o = z.readUInt32LE(end + 16); const got = [];
  for (let i = 0; i < z.readUInt16LE(end + 10); i++) { const len = z.readUInt16LE(o + 28); const at = z.readUInt32LE(o + 42); const size = z.readUInt32LE(o + 24); got.push([z.toString('utf8', o + 46, o + 46 + len), z.toString('utf8', at + 30 + len, at + 30 + len + size)].join('=')); o += 46 + len; }
  t(got.join() === 'a.pdf=un,é.pdf=deux' && o === end && crc32(Buffer.from('123456789')) === 0xcbf43926, 'Archive .zip illisible'); }

// v0.38.0 : tests guidés. Quatre résultats jamais confondus ; « aucun envoi » seulement si l'action est déclarée faite et que rien n'est parti
const { evaluate } = require('../core/guided'); const { parseHit } = require('../core/journey');
const jy = (type, marks, pushes, hits, unread) => ({ guided: { type, marks }, timeline: { pushes: pushes || [], hits: hits || [], unread: unread || [] } });
const res = (j, id) => evaluate(j, null).tests.find((x) => x.id === id); const mk = (id, t) => ({ id, t });
const ga = (event, t, x) => ({ tool: 'GA4', event, t, url: 'https://x.fr/', gcs: 'G111', items: true, currency: 'EUR', value: '20', ...x });
t(res(jy('ecommerce', []), 'add_to_cart').status === 'non_teste', 'Tests guidés : action non faite présentée comme un problème');
t(res(jy('ecommerce', [mk('add_to_cart', 9000)]), 'add_to_cart').status === 'alerte', 'Tests guidés : action faite sans envoi non signalée');
t(res(jy('ecommerce', [mk('add_to_cart', 9000)], [{ t: 8000, event: 'clic_panier' }]), 'add_to_cart').status === 'a_verifier', 'Tests guidés : événement inconnu au même moment, on ne conclut pas');
t(res(jy('ecommerce', [mk('add_to_cart', 9000)], [{ t: 8000, event: 'page_view' }, { t: 8100, event: 'didomi-consent-changed' }]), 'add_to_cart').status === 'alerte', 'Tests guidés : page vue ou bandeau pris pour l\'action');
t(res(jy('ecommerce', [mk('add_to_cart', 9000)], [], [], [{ t: 8000, tool: 'Matomo' }]), 'add_to_cart').status === 'a_verifier', 'Tests guidés : « aucun envoi » alors qu\'un outil non lu a reçu quelque chose');
t(res(jy('ecommerce', [mk('view_item', 5000), mk('add_to_cart', 9000)], [{ t: 4000, event: 'clic_fiche' }]), 'add_to_cart').status === 'alerte', 'Tests guidés : événement d\'une action précédente compté pour la suivante');
t(res(jy('ecommerce', [mk('add_to_cart', 9000)], [], [{ tool: 'Piano Analytics', event: 'product.page_display', t: 8000, url: 'https://x.fr/' }]), 'add_to_cart').status === 'alerte', 'Tests guidés : événement déjà attribué à une autre étape repris pour celle-ci');
t(res(jy('ecommerce', [], [], [ga('add_to_cart', 100)]), 'add_to_cart').status === 'verifie', 'Tests guidés : envoi GA4 complet non vérifié');
t(res(jy('ecommerce', [], [], [ga('add_to_cart', 100), ga('add_to_cart', 400)]), 'add_to_cart').status === 'alerte', 'Tests guidés : double envoi non signalé');
t(res(jy('ecommerce', [], [{ t: 100, event: 'add_to_cart', data: { ecommerce: { currency: 'EUR', value: 2, items: [{}] } } }]), 'add_to_cart').status === 'alerte', 'Tests guidés : préparé mais jamais envoyé');
t(res(jy('ecommerce', [], [], [{ tool: 'Piano Analytics', event: 'product.add_to_cart', t: 100, url: 'https://x.fr/' }]), 'add_to_cart').status === 'verifie', 'Tests guidés : Piano Analytics non reconnu');
t(res(jy('lead', [mk('consent', 100)], [], [ga('page_view', 900, { gcs: 'G100' })]), 'consent').status === 'alerte' && res(jy('lead', [], [], [ga('page_view', 900, { gcs: 'G101' })]), 'consent').status === 'verifie', 'Tests guidés : accord du visiteur mal lu');
t(parseHit({ url: () => 'https://stats.site.fr/event?s=123&idclient=a', postData: () => '{"events":[{"name":"product.add_to_cart"},{"name":"page.display"}]}' }).map((x) => x.event).join() === 'product.add_to_cart,page.display', 'Piano Analytics : envois non lus');
{ const s = load('macif-v036'); s.conversionJourney = jy('lead', [mk('generate_lead', 9000)]); const p = prospectOf(s, P); const f = p.findings.find((x) => x.id === 'conv_absent');
  t(f && !p.top.includes('conv_absent') && !/non mesurée/i.test(p.email.body), 'Tests guidés : étape non mesurée absente du rapport, ou sortie dans le mail'); }
{ const s = load('macif-v036'); s.conversionJourney = jy('lead', [], [], [ga('generate_lead', 100)]); t(!/Aucun formulaire n'a été rempli/.test(textOf(R.renderReport(R.buildReport(s, P)))), 'Rapport : « aucun formulaire rempli » alors qu\'un test l\'a envoyé'); }

// Typologies : chaque test a une étape à contrôler ; les sites déjà faits ne sont jamais devinés ; un site neutre reste « à choisir »
{ const G = { ...require('../core/guided'), ...require('../core/sites') }; const { STEPS } = require('../core/conversion');
  Object.entries(G.TYPES).forEach(([k, x]) => t(x.tests.every((y) => y.id === 'consent' || STEPS[k].some((z) => z.id === y.id)), `Parcours ${k} : un test n'a pas d'étape`));
  Object.entries(G.SITES).forEach(([k, x]) => t([x.main, ...x.also].every((y) => G.TYPES[y]), `Typologie ${k} : parcours inconnu`));
  const at = (url, pages, ctx, saved) => { const r = G.proposeSite({ url, scenarios: { accept: { pages: pages || [] } }, context: ctx }, saved); return r && r.id; };
  t(at('https://www.monabanq.com/fr', ['https://www.monabanq.com/fr/contact']) === 'finance' && at('https://qonto.com/fr', ['https://qonto.com/fr/simulateur']) === 'logiciel', 'Typologie : site déjà classé mal proposé');
  t(at('https://www.exemple.fr/', ['https://www.exemple.fr/contact']) === null, 'Typologie : devinée sur le seul mot « contact »');
  t(at('https://www.exemple.fr/', ['https://www.exemple.fr/panier', 'https://www.exemple.fr/produits/a']) === 'ecommerce', 'Typologie : boutique non reconnue');
  t(at('https://www.macif.fr/', [], null, { 'macif.fr': 'service' }) === 'service', 'Typologie : le choix du consultant ne passe pas en premier'); }
t(res(jy('quote', [], [{ t: 1, event: 'wcb_entree' }], [ga('quote_complete', 100)]), 'quote_complete').status === 'verifie', 'Devis : tarif affiché non reconnu');
t(res(jy('booking', [], [], [ga('add_to_cart', 100, { items: false, currency: null, value: null })]), 'add_to_cart').status === 'alerte', 'Réservation : envoi incomplet non signalé');
t(res(jy('signup', [], [], [ga('sign_up', 100)]), 'sign_up').status === 'verifie' && res(jy('content', [mk('outbound_click', 900)], [], []), 'outbound_click').status === 'alerte', 'Compte ou marque : résultat faux');
{ const s = load('macif-v036'); s.conversionJourneys = [jy('quote', [mk('quote_complete', 9000)]), jy('lead', [mk('generate_lead', 9000)])]; const r = R.buildReport(s, P); const x = textOf(R.renderReport(r)); const f = r.findings.filter((y) => y.id === 'conv_absent');
  t(/Parcours de conversion : devis/.test(x) && /Parcours de conversion : demande de contact/.test(x) && f.length === 1 && /tarif/.test(f[0].detail) && /formulaire/.test(f[0].detail), 'Deux parcours testés : un seul dans le rapport, ou constat en double'); }

// v0.38.1 : mots par type de site. Les constats ne bougent pas ; un type deviné n'écrit rien ; « Pour vous » ne donne aucun chiffre inventé
{ const S = require('../core/sites'); const base = load('macif-v036'); const as = (x) => ({ ...JSON.parse(JSON.stringify(base)), siteType: x });
  const f = prospectOf(as('finance'), P); const v = prospectOf(as('tourisme'), P); const m = prospectOf(as('marque'), P);
  t(JSON.stringify(f.findings) === JSON.stringify(v.findings) && JSON.stringify(f.target) === JSON.stringify(m.target), 'Type de site : un constat ou un statut change');
  const facts = (x) => x.email.body.split('\n').filter((l) => l.startsWith('- ')).join(); t(facts(f) === facts(v) && facts(f) === facts(m), 'Type de site : un fait du mail change');
  t(/demandes et souscriptions/.test(f.email.subject) && /réservations/.test(v.email.subject) && /campagnes$/.test(m.email.subject), 'Type de site : objet du mail non adapté');
  t(/Pour vous/.test(textOf(R.renderReport(R.buildReport(as('tourisme'), P)))) && !/Pour vous/.test(textOf(R.renderReport(R.buildReport(as('marque'), P)))), 'Type de site : « Pour vous » absent, ou écrit pour une marque');
  t(S.wordsFor({ url: 'https://www.exemple.fr/', scenarios: { accept: { pages: ['https://www.exemple.fr/panier'] } } }) === null, 'Type de site : un type deviné sert dans un texte client');
  Object.values(S.WORDS).forEach((w) => Object.keys(REG).forEach((id) => { const x = S.forYou(id, w); t(!x || !/\d+ ?%|—|–/.test(x), `Pour vous ${id} : chiffre ou tiret long`); })); }
{ // Un nouveau scan reprend les tests de moins de 30 jours du même site, jamais ceux d'un autre, ni par-dessus un test déjà fait
  const os = require('os'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-')); const put = (dir, f, o) => { fs.mkdirSync(path.join(d, dir), { recursive: true }); fs.writeFileSync(path.join(d, dir, f), JSON.stringify(o)); };
  put('a', 'summary.json', {}); put('a', 'journey-lead.json', { url: 'https://www.x.fr/', recordedAt: '2026-12-10T00:00:00Z' }); put('a', 'journey-quote.json', { url: 'https://x.fr/', recordedAt: '2026-10-01T00:00:00Z' }); put('b', 'journey-booking.json', { url: 'https://y.fr/', recordedAt: '2026-12-10T00:00:00Z' });
  put('n', 'summary.json', { url: 'https://x.fr/', capturedAt: '2026-12-20T00:00:00Z' }); const { carryTests } = require('../core/carry');
  t(carryTests(path.join(d, 'n')).join() === 'journey-lead.json' && carryTests(path.join(d, 'n')).length === 0, 'Nouveau scan : tests guidés mal repris'); fs.rmSync(d, { recursive: true, force: true }); }

errs.forEach((e) => console.log(`   ✗ ${e}`));
console.log(`${errs.length ? '✗' : '✓'} Règles de cohérence : ${ok} OK, ${errs.length} en échec`);
process.exit(errs.length ? 1 : 0);
