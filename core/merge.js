// merge.js — Ajoute au plan des noms d'events trouvés par une autre source (export de container, fichier gtm.js…)
// Même logique que le diff du crawl : exact / variante / alias outil / équivalent ; le reste va dans « propres au site ».

const { matchExisting } = require('./equivalence');
const { aliasesFor } = require('./tools');
const { EVENTS } = require('./library');

function mergeNames(plan, names, source) {
  const set = new Set(names);
  const todo = plan.events.filter((e) => ['none', 'equivalent', 'legacy_ua'].includes(e.existing.match));
  const { matches, used } = matchExisting(todo.map((e) => e.event), set, { aliasesFor, allCanonical: EVENTS.map((x) => x.name) });
  let changed = 0;
  for (const e of todo) {
    const m = matches.get(e.event);
    if (!m || m.match === 'none') continue;
    if (e.existing.match !== 'none' && !['exact', 'variant', 'tool_alias'].includes(m.match)) continue;
    e.existing = { ...m, sources: [...new Set([...(e.existing.sources || []), source])], sentOn: e.existing.sentOn || [] };
    changed++;
  }
  // Sources des events déjà rapprochés
  for (const e of plan.events) for (const n of e.existing.foundAs || []) if (set.has(n)) e.existing.sources = [...new Set([...(e.existing.sources || []), source])];
  addStandardFromSite(plan, set, source);
  const known = new Set(plan.events.flatMap((e) => e.existing.foundAs || []));
  plan.existing.siteSpecific = plan.existing.siteSpecific || [];
  for (const n of set) {
    if (used.has(n) || known.has(n) || plan.events.some((e) => e.event === n)) continue;
    const x = plan.existing.siteSpecific.find((y) => y.name === n);
    if (x) x.sources = [...new Set([...(x.sources || []), source])];
    else plan.existing.siteSpecific.push({ name: n, sources: [source], sentOn: [] });
  }
  return changed;
}

// Un event standard (d'un autre secteur) déjà utilisé par le site est pertinent pour lui : il rejoint le plan, « en place »
function addStandardFromSite(plan, names, source) {
  const { translate } = require('./tools');
  for (const n of names) {
    const lib = EVENTS.find((x) => x.name === n);
    if (!lib || plan.events.some((e) => e.event === n)) continue;
    const e = { event: n, priority: lib.priority, status: 'observed', seenOn: [], trigger: lib.trigger, params: lib.params };
    plan.events.push({ id: `evt.${n}`, ...e, fromSite: true, existing: { match: 'exact', name: n, foundAs: [n], sources: [source], sentOn: [] }, tools: translate(e) });
  }
  if (plan.existing && plan.existing.siteSpecific) plan.existing.siteSpecific = plan.existing.siteSpecific.filter((x) => !plan.events.some((e) => e.event === x.name));
}

function mergeContainer(plan, c) {
  plan.existing = plan.existing || {};
  plan.existing.gtm = plan.existing.gtm || {};
  plan.existing.gtm[c.id] = c;
  const changed = mergeNames(plan, [...(c.ga4Events || []), ...(c.triggerEventCandidates || [])], `GTM ${c.id} (${c.source === 'export' ? 'export' : 'gtm.js'})`);
  plan.containers = [...new Set([...(plan.containers || []), c.id])];
  return changed;
}

// Container importé (GTM, Launch, Commander Act) → existant du plan
function mergeImport(plan, imp) {
  plan.existing = plan.existing || {};
  if (imp.kind === 'gtm') return { id: imp.container.id, changed: mergeContainer(plan, imp.container), issues: (imp.container.issues || []).length };
  if (imp.kind === 'launch') {
    plan.existing.launch = imp.launch;
    const names = imp.launch.rules.flatMap((r) => r.events.map((e) => e.split(':')[1]).filter(Boolean));
    return { id: `Launch « ${imp.launch.property || 'propriété'} »`, changed: mergeNames(plan, names, `Launch « ${imp.launch.property || ''} » (import)`), issues: 0 };
  }
  plan.existing.commanderAct = imp.commanderAct;
  return { id: 'Commander Act', changed: mergeNames(plan, imp.commanderAct.events, 'Commander Act (import)'), issues: 0 };
}

module.exports = { mergeNames, mergeContainer, mergeImport, addStandardFromSite };
