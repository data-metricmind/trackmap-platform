// decisions.js — Où va chaque event : plan cible, opportunité (pas collecté) ou écarté
// Partagé par l'interface (servi au navigateur) et l'export Excel : une seule règle de tri.
//
// Les mêmes 4 choix sur toutes les lignes :
//   keep  → Garder (event collecté) / Ajouter, à créer (event recommandé absent)
//   link  → Lier à un event de l'autre liste : « c'est la même chose » (recommandé ↔ propre au site)
//   out   → Écarter, avec un motif (pas utile · à retirer du site · bruit technique / CMP)
//   todo  → À qualifier
// Un lien est stocké des deux côtés : decisions['evt:generate_lead'] = { decision:'link', link:'demande_rappel_ok', rename:true }
//                                     decisions['demande_rappel_ok']  = { decision:'link', link:'evt:generate_lead', rename:true }
(function (root) {
  const LABELS = { keep: 'Garder', link: 'Même chose que…', out: 'Écarter', todo: 'À trancher avec le client' };
  const OUT_REASONS = { useless: 'pas utile', remove: 'à retirer du site', technical: 'bruit technique / CMP' };
  // Anciennes décisions (avant le choix unifié) → nouveau format
  const LEGACY = { rename: { decision: 'keep' }, drop: { decision: 'out', reason: 'remove' }, ignore: { decision: 'out', reason: 'technical' }, add: { decision: 'keep' }, skip: { decision: 'out', reason: 'useless' } };
  const norm = (d) => (!d ? null : LEGACY[d.decision] ? { ...d, ...LEGACY[d.decision] } : d);
  const explicit = (plan, key) => norm((plan.decisions || {})[key]);

  // Liens effectifs : explicites (posés par le consultant) puis suggérés (rapprochement automatique,
  // seulement si aucun des deux côtés n'a de décision explicite)
  function linkMap(plan) {
    const map = {};
    const evs = plan.events || [];
    const site = ((plan.existing || {}).siteSpecific) || [];
    Object.entries(plan.decisions || {}).forEach(([k, d0]) => {
      const d = norm(d0);
      if (d && d.decision === 'link' && d.link) map[k] = { key: d.link, rename: d.rename !== false, auto: false };
    });
    site.forEach((x) => {
      if (!x.looksLike || map[x.name] || explicit(plan, x.name)) return;
      const rk = `evt:${x.looksLike}`;
      const e = evs.find((ev) => ev.event === x.looksLike);
      // Suggestion seulement vers un event recommandé non collecté et pas déjà lié / décidé
      if (!e || (e.existing && e.existing.match !== 'none') || map[rk] || explicit(plan, rk)) return;
      map[x.name] = { key: rk, rename: true, auto: true };
      map[rk] = { key: x.name, rename: true, auto: true };
    });
    return map;
  }

  // Items unifiés : events recommandés (clé evt:<nom>) + events propres au site (clé <nom>)
  function items(plan) {
    const evs = plan.events || [];
    const site = ((plan.existing || {}).siteSpecific) || [];
    const links = linkMap(plan);
    const siteName = (k) => (site.find((x) => x.name === k) || {}).name;
    return [
      ...evs.map((e) => {
        const key = `evt:${e.event}`; const l = links[key];
        const link = l && siteName(l.key) ? { key: l.key, name: l.key, rename: l.rename, auto: l.auto } : null;
        return { kind: 'rec', key, e, link, collected: !!((e.existing && e.existing.match !== 'none') || link) };
      }),
      ...site.map((x) => {
        const l = links[x.name];
        const link = l && evs.some((e) => `evt:${e.event}` === l.key) ? { key: l.key, name: l.key.replace(/^evt:/, ''), rename: l.rename, auto: l.auto } : null;
        return { kind: 'site', key: x.name, x, link, collected: true };
      }),
    ];
  }

  function suggested(it, plan) {
    if (it.link) return { decision: 'link', link: it.link.key, rename: it.link.rename, auto: true };
    if (it.kind === 'site') {
      const s = it.x.suggested;
      if (s === 'ignore' || s === 'drop') return { decision: 'out', reason: 'technical', auto: true };
      if (s === 'keep') return { decision: 'keep', auto: true };
      return { decision: 'todo', auto: true };
    }
    if (it.collected) return { decision: 'keep', auto: true };
    if (plan.source === 'brief') return { decision: 'keep', auto: true };
    return { decision: it.e.priority === '🔴' || it.e.status === 'observed' ? 'keep' : 'todo', auto: true };
  }

  // Décision effective (objet) : { decision, link?, rename?, reason?, auto }
  function decisionOf(it, plan) {
    const d = explicit(plan, it.key);
    if (d && d.decision === 'link' && !it.link) return { decision: 'todo', auto: true }; // lien devenu invalide (plan régénéré)
    return d ? { ...d, auto: false } : suggested(it, plan);
  }

  // plan = dans le plan cible · opportunity = recommandé absent, pas encore décidé · out = écarté (archivé, réversible)
  // merged = event du site lié à un event recommandé : affiché sur la ligne de ce dernier
  function placeOf(it, plan) {
    const d = decisionOf(it, plan).decision;
    if (d === 'link') return it.kind === 'site' ? 'merged' : 'plan';
    if (d === 'out') return 'out';
    if (d === 'keep') return 'plan';
    return it.kind === 'site' || (it.e.existing && it.e.existing.match !== 'none') ? 'plan' : 'opportunity';
  }

  // Libellé du choix, selon la ligne (même liste partout, mots adaptés)
  function labelOf(value, it) {
    if (value === 'keep') return it.kind === 'rec' && !(it.e.existing && it.e.existing.match !== 'none') && !it.link ? 'Ajouter (à créer)' : 'Garder dans le plan';
    if (value === 'link') return it.link ? `Même chose que ${it.link.name}` : 'Même chose que…';
    return LABELS[value] || value;
  }

  // Arbitrage en clair : ce qui existe vraiment, sous quel nom, et ce que ça implique
  function arbitrage(it, plan) {
    const dec = plan ? decisionOf(it, plan) : null;
    if (it.kind === 'site') {
      const x = it.x;
      if (it.link) return `Même chose que ${it.link.name}${it.link.rename ? ` → renommer en ${it.link.name}` : ' (nom conservé)'}`;
      if (dec && dec.decision === 'out') return `Écarté : ${OUT_REASONS[dec.reason] || 'non retenu'}`;
      return x.looksLike ? `Propre au site · proche du standard ${x.looksLike}` : `Propre au site (${x.categoryLabel || 'autre'}) · pas d'équivalent standard`;
    }
    const e = it.e; const ex = e.existing || {};
    if (it.link) return `Envoyé aujourd'hui sous « ${it.link.name} »${it.link.auto ? ' (rapprochement suggéré, à valider)' : ''} → ${it.link.rename ? `renommer en ${e.event}` : 'nom conservé, mapper dans le TMS'}`;
    if (dec && dec.decision === 'out') return `Écarté : ${OUT_REASONS[dec.reason] || 'non retenu'}`;
    switch (ex.match) {
      case 'exact': return e.fromSite ? 'Existe sous ce nom (standard utilisé par le site)' : 'Existe sous ce nom';
      case 'variant': return ex.keepName ? `Existe sous ${ex.name} → nom conservé, mapper dans le TMS` : `Existe sous un autre nom : ${ex.name} → harmoniser`;
      case 'tool_alias': return /config|Launch/.test(ex.name || '') ? `Envoyé automatiquement (${ex.name})` : `Existe côté outil : ${ex.name}`;
      case 'equivalent': return `Équivalent probable : ${ex.name} → même besoin ? à valider`;
      case 'partial': return `Mesure partielle : ${ex.name} (${ex.rule || 'ne couvre qu\'une partie du besoin'})`;
      case 'legacy_ua': return `Existe au format Universal Analytics (${ex.name}) → migrer`;
      default: return e.status === 'observed' ? "N'existe pas · déclencheur présent sur le site" : "N'existe pas · non vérifiable sans parcours complet";
    }
  }

  // Event effectif pour l'export : un event recommandé lié prend le nom du site comme existant
  function effectiveEvent(it) {
    if (it.kind !== 'rec' || !it.link) return it.e;
    return { ...it.e, existing: { ...(it.e.existing || {}), match: 'variant', name: it.link.name, foundAs: [it.link.name], linked: true, keepName: !it.link.rename } };
  }

  const api = { LABELS, OUT_REASONS, items, linkMap, suggested, decisionOf, placeOf, labelOf, arbitrage, effectiveEvent, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TrackMapDecisions = api;
})(typeof window !== 'undefined' ? window : globalThis);
