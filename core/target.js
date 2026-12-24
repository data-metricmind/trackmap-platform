// target.js — Parcours cible (v0.37.27, échelle v0.37.28) : les constats du rapport rangés en 4 étapes, dans l'ordre où on les traite avec le client.
// Statut d'une étape = son pire constat observé : Élevé → « prioritaire », Moyen → « à traiter » ; s'il ne reste que des constats faibles
// ou à confirmer → « à vérifier » ; aucun constat → « en place » ; « sans objet » quand l'étape ne s'applique pas (pas de balise Google, pas de publicité).
// v0.37.43 : « en place » et « sans objet » se prouvent aussi. Si une situation nécessaire à l'étape (needs) n'a pas été observée
// de façon fiable, l'étape est « à vérifier », jamais verte.
// Aucun nouveau verdict ici : tout vient des constats du rapport (registre core/findings.js).
const { REGISTRY } = require('./findings');
const { shownOffers } = require('./profile');

const STEPS = [
  { id: 'conformite', title: 'Conformité', goal: 'Rien ne collecte avant le choix du visiteur ni après un refus ; les outils exemptés sont documentés.',
    axes: ['consent'], also: ['tests_without_consent'], needs: ['preconsent', 'refuse'] },
  { id: 'consent_mode', title: 'Consent Mode', goal: 'Les balises Google reçoivent l\'état de consentement par défaut et sa mise à jour, sur toutes les pages ; le mode retenu est validé par le DPO.',
    axes: ['cm'], applies: (ctx) => ctx.google, needs: ['preconsent', 'accept'] },
  { id: 'signaux', title: 'Signaux de conversion', goal: 'Les conversions arrivent complètes aux plateformes : conversions améliorées Google Ads, API Conversions Meta dédupliquée, étapes du tunnel envoyées.',
    axes: ['ads'], applies: (ctx) => ctx.ads, needs: ['accept'] },
  { id: 'first_party', title: 'Collecte first-party', goal: 'Les données passent par un relais sur un sous-domaine servi par l\'infrastructure du site (reverse proxy ou Google Tag Gateway) : identifiant visiteur conservé 13 mois sur Safari, campagnes rattachées à leur source.',
    axes: ['collect'], needs: ['accept'] },
];

// Situations du scan qui n'ont pas été observées de façon fiable (absentes, ou contrôle de scénario en alerte)
const SITUATION = { preconsent: 'sans choix du visiteur', refuse: 'après un refus', accept: 'après acceptation des cookies' };
function unreliableScenarios(summary) {
  const s = summary || {}; const sc = s.scenarios || {}; const checks = s.scenarioChecks || {};
  return Object.keys(SITUATION).filter((k) => s.valid === false || !sc[k] || (checks[k] && checks[k].status !== 'ok') || (k === 'accept' && (s.measurement || {}).acceptApplied === false));
}

// v0.37.40 (B27) : ce que la collecte first-party / server-side change, et ce qu'elle ne change pas (pas plus de visites)
const COLLECT_NOTE = {
  change: 'des visites mieux comptées et mieux attribuées (un visiteur Safari qui revient reste reconnu), des signaux publicitaires plus complets, une partie des envois bloqués récupérée selon l\'audience',
  noChange: 'les visiteurs qui refusent les cookies restent non mesurés ; le volume de visites n\'augmente pas mécaniquement',
};
// v0.37.40 (B28) : chaque offre est rattachée à une seule étape, celle du premier constat (élevé ou moyen) qui la déclenche
const AXIS_STEP = { consent: 0, cm: 1, ads: 2, collect: 3, perf: 4 };
function offerStep(o) {
  const ix = (o.because || []).filter((f) => f.level !== 'Faible').map((f) => (f.id === 'tests_without_consent' ? 0 : AXIS_STEP[(REGISTRY[f.id] || {}).axis])).filter((x) => x != null && x < STEPS.length);
  return ix.length ? Math.min(...ix) : null;
}

// v0.37.44 : paliers de la collecte (étape 4 du combo cible), lus sur l'envoi de l'outil de mesure principal.
// Le palier 3 est la cible : c'est lui qui garde l'identifiant sur Safari (même adresse IP que le site) ; un sous-domaine servi ailleurs ne suffit pas.
const TIERS = [
  { id: 'tiers', label: 'Domaine tiers', safari: 'Safari : 7 jours' },
  { id: 'sous_domaine', label: 'Sous-domaine du site', safari: 'Safari : 7 jours' },
  { id: 'meme_infra', label: 'Même infrastructure', safari: 'Safari : jusqu\'à 13 mois' },
  { id: 'meme_origine', label: 'Même origine', safari: 'Safari : jusqu\'à 13 mois' },
];
const TARGET_TIER = 3;
const TIER_OF = { A: 1, B: 2, C: 2, D: 3, E: 4, S1: 1, S2: 2, S3: 3 };
const tierOf = (c) => TIER_OF[String(c.clientScenario || c.scenario || '').replace('?', '')] || null;
function collectTier(m) {
  const an = (Array.isArray(m.collection) ? m.collection : []).filter((c) => c.kind === 'analytics' && tierOf(c));
  const byHits = [...an].sort((a, b) => (b.hits || 0) - (a.hits || 0)); const based = (m.loss || {}).basedOn;
  const main = byHits.find((c) => c.tool === based) || byHits[0];
  if (!main) return { tiers: TIERS, current: null, target: TARGET_TIER, tool: null, detail: 'Aucun envoi de mesure d\'audience observé : palier non déterminé', others: [] };
  const current = tierOf(main); const ep = main.endpoint || '';
  const detail = current === 1 ? `${main.tool} envoie directement à ${ep || 'l\'éditeur'}`
    : current === 2 ? `${main.tool} passe par ${ep}, ${String(main.clientScenario || main.scenario).startsWith('B') ? 'qui pointe vers un prestataire' : /IP non disponible/.test(main.evidence || '') ? 'hébergement à vérifier' : 'servi par une autre infrastructure que le site'}`
      : `${main.tool} passe par ${ep}, ${current === 3 ? 'servi par l\'infrastructure du site' : 'le domaine du site lui-même'}`;
  const others = an.filter((c) => c !== main && tierOf(c) !== current).map((c) => ({ tool: c.tool, tier: tierOf(c) })).filter((x, i, l) => l.findIndex((y) => y.tool === x.tool && y.tier === x.tier) === i);
  return { tiers: TIERS, current, target: TARGET_TIER, tool: main.tool, detail, others };
}

function computeTarget(r, summary) {
  const m = (summary || {}).measurement || {};
  const ctx = r.targetCtx && !summary ? r.targetCtx : {
    google: Object.keys(m.consentByDestination || {}).length > 0 || (Array.isArray(m.consentByDestination) && m.consentByDestination.length > 0) || (r.findings || []).some((f) => (REGISTRY[f.id] || {}).axis === 'cm'),
    ads: (r.adsTools || []).length > 0 || (r.findings || []).some((f) => (REGISTRY[f.id] || {}).axis === 'ads'),
    unreliable: unreliableScenarios(summary),
    tier: collectTier(m),
  };
  const offers = shownOffers(r.offers);
  const steps = STEPS.map((st, idx) => {
    const fs = (r.findings || []).filter((f) => st.axes.includes((REGISTRY[f.id] || {}).axis) || (st.also || []).includes(f.id));
    const strong = fs.filter((f) => f.level !== 'Faible' && (REGISTRY[f.id] || {}).proof !== 'a_confirmer');
    const raw = st.applies && !st.applies(ctx) && !fs.length ? 'sans objet' : strong.some((f) => f.level === 'Élevé') ? 'prioritaire' : strong.length ? 'à traiter' : fs.length ? 'à vérifier' : 'en place';
    const unseen = ['en place', 'sans objet'].includes(raw) ? st.needs.filter((k) => (ctx.unreliable || []).includes(k)) : [];
    const status = unseen.length ? 'à vérifier' : raw;
    const sy = (r.synth || []).find((x) => x.axis === st.title); // v0.37.31 : ce qui a été constaté (synthèse du rapport), distinct de la cible
    const open = status !== 'en place' && status !== 'sans objet';
    // Une ligne par étape : le constat le plus grave (les autres sont dans « Constats par étape »)
    const lead = strong[0] || fs[0];
    const short = unseen.length ? `Non observé de façon fiable ${unseen.map((k) => SITUATION[k]).join(' ni ')}` : lead ? (REGISTRY[lead.id] || {}).label : status === 'sans objet' ? 'Étape non concernée' : 'Rien à signaler';
    return { id: st.id, title: st.title, goal: st.goal, short, lead: !unseen.length && lead ? lead.id : null, more: unseen.length ? 0 : Math.max(0, fs.length - 1), unproven: unseen.length > 0,
      seen: unseen.length ? `Le site n'a pas pu être observé de façon fiable ${unseen.map((k) => SITUATION[k]).join(' ni ')}` : sy ? sy.seen : null,
      impact: unseen.length ? 'Aucune conclusion sur cette étape tant que ce point n\'est pas contrôlé' : sy ? sy.impact : null,
      status, findings: fs.map((f) => f.id), action: unseen.length ? `Contrôler cette étape ${unseen.map((k) => SITUATION[k]).join(' et ')}.` : strong[0] ? (REGISTRY[strong[0].id] || {}).action : fs[0] ? (REGISTRY[fs[0].id] || {}).action : null,
      offers: offers.filter((o) => offerStep(o) === idx).map((o) => ({ id: o.id, title: o.title })),
      note: st.id === 'first_party' && open ? COLLECT_NOTE : null };
  });
  const next = steps.find((x) => x.status === 'prioritaire') || steps.find((x) => x.status === 'à traiter') || steps.find((x) => x.status === 'à vérifier') || null;
  return { ctx, steps, tier: ctx.tier, next: next ? next.id : null, done: steps.filter((x) => x.status === 'en place').length, applicable: steps.filter((x) => x.status !== 'sans objet').length };
}

// Ordre de lecture : la gravité d'abord, l'ordre du parcours à égalité (docs/VOCABULAIRE.md, règle du 14/12)
const RANK = { prioritaire: 0, 'à traiter': 1, 'à vérifier': 2, 'en place': 3, 'sans objet': 4 };
const byGravity = (steps) => steps.map((x, i) => [x, i]).sort((a, b) => (RANK[a[0].status] - RANK[b[0].status]) || (a[1] - b[1])).map((x) => x[0]);

module.exports = { computeTarget, collectTier, TIERS, unreliableScenarios, AXIS_STEP, STEPS, COLLECT_NOTE, byGravity, RANK };
