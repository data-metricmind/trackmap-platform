// loss.js — Calcul de la perte de mesure : SOURCE UNIQUE pour l'analyse, le recalage client,
// l'interface (KPI, carte, tableau), l'export JSON et le rapport. UMD : Node (require) + navigateur (window.TMLoss).
// Aucune hypothèse maison : valeurs publiées et sourcées (benchmarks.js) ou chiffres saisis pour le client.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TMLoss = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pct = (x) => `${Math.round(x * 100)} %`;
  const EXPOSURE = { A: 'élevée (domaine tiers présent dans les listes de blocage)', B: 'moyenne (CNAME démasqué par certains bloqueurs)', C: 'faible', D: 'faible', E: 'très faible' };

  // Saisies client normalisées (pourcentages 0–100, null = non saisi)
  function inputsFrom(cal) {
    if (!cal) return null;
    const n = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Math.min(100, Math.max(0, Number(v))));
    const i = { refusPct: n(cal.refusPct ?? cal.refusal), safariPct: n(cal.safariPct ?? cal.safari), bloqueursPct: n(cal.bloqueursPct ?? cal.blockers), source: String(cal.source || '').slice(0, 200) || null, recaleLe: cal.recaleLe || cal.at || null };
    return i.refusPct == null && i.safariPct == null && i.bloqueursPct == null ? null : i;
  }

  /**
   * @param {object} model { consentMode, scenario, safariCapped }
   * @param {object|null} cal saisies client (calibration.json) ou null
   * @param {object} B benchmarks
   * @param {string} basedOn outil analytics principal
   */
  function computeLoss(model, cal, B, basedOn) {
    const m = model || {};
    const sc = m.scenario || 'A';
    const advanced = m.consentMode === 'advanced';
    const inputs = inputsFrom(cal);
    const src = inputs && inputs.source ? inputs.source : 'chiffre client';
    const refusal = inputs && inputs.refusPct != null ? inputs.refusPct / 100 : B.consentRefusal.value;
    const refusalSrc = inputs && inputs.refusPct != null ? src : 'Commanders Act, Privacy Barometer 2025';
    const safari = inputs && inputs.safariPct != null ? inputs.safariPct / 100 : B.browserShare.value.safari;
    const safariSrc = inputs && inputs.safariPct != null ? src : 'StatCounter France';
    const bl = inputs && inputs.bloqueursPct != null ? inputs.bloqueursPct / 100 : null;
    const exposure = EXPOSURE[sc] || EXPOSURE.A;

    // Perte par outil analytics : chacun a son propre comportement face au refus
    // (Consent Mode = tags Google uniquement ; Piano, Adobe, Wizaly… : exemption CNIL ou blocage par la CMP)
    const BEHAVIOR = {
      cookieless: { loss: [0, 0], txt: () => `${pct(refusal)} de refusants envoyés sans cookie (Consent Mode Advanced), comptés dans les rapports seulement si la modélisation de la propriété GA4 est active (à vérifier dans GA4)` },
      blocked: { loss: [refusal, refusal], txt: () => `ne collecte pas après refus : ${pct(refusal)} des visites perdues` },
      collects: { loss: [0, 0], txt: () => 'continue de collecter après refus : les refusants restent comptés (la conformité est traitée à l\'étape Conformité)' },
      unknown: { loss: [0, refusal], txt: () => `comportement après refus non capturé : 0 % si exempté, ${pct(refusal)} sinon` },
    };
    // Aucun outil de mesure d'audience observé : rien à chiffrer (pas de « 22 % sur outil principal »)
    if (Array.isArray(m.tools) && !m.tools.length) {
      return { basedOn: null, calibrated: !!inputs, inputs, assumptions: null, byTool: [], visits: null, cookieless: null,
        visitorId: { share: 0, trafficShare: safari, source: safariSrc, label: 'Pas d\'outil de mesure d\'audience observé', impact: null },
        attribution: null, caveat: 'Aucun outil de mesure d\'audience observé : perte non calculée.', model: { consentMode: m.consentMode || null, scenario: sc, safariCapped: !!m.safariCapped, tools: [], refuseCaptured: m.refuseCaptured ?? null } };
    }
    const legacy = !(m.tools && m.tools.length);
    const tools = (legacy ? [{ tool: basedOn || 'outil principal', scenario: sc, behavior: advanced ? 'cookieless' : 'blocked' }] : m.tools).map((t) => {
      const bh = BEHAVIOR[t.behavior] || BEHAVIOR.unknown;
      const withBl = (x) => (bl != null ? x + (1 - x) * bl : x);
      const range = bh.loss.map(withBl);
      return { tool: t.tool, id: t.id || null, scenario: t.scenario || sc, behavior: t.behavior, hint: t.hint || null, range, exposure: EXPOSURE[t.scenario] || EXPOSURE.A, note: bh.txt(t) };
    });
    const main = tools.find((t) => t.tool === basedOn) || tools[0];
    const fmtR = (r) => (Math.round(r[0] * 100) === Math.round(r[1] * 100) ? pct(r[0]) : `${pct(r[0])} à ${pct(r[1])}`);
    const v = main.range[1];
    const blTxt = bl != null ? `bloqueurs ${pct(bl)} (${src})` : 'bloqueurs non chiffrés';
    const visitsLabel = main.behavior === 'cookieless' && bl == null
      // v0.37.27 : un ping sans cookie n'est pas une visite comptée : on ne dit plus « ≈ 0 % perdu »
      ? `Refusants envoyés sans cookie à ${main.tool} (Consent Mode Advanced) : perte non chiffrable sans accès à la propriété (dépend de la modélisation GA4) · bloqueurs non chiffrés`
      : main.behavior === 'collects' && bl == null
      // v0.37.32 : un outil qui mesure aussi les refusants ne perd pas de visite ; on le dit en clair plutôt que « ≈ 0 % »
      ? `${main.tool} mesure aussi les visiteurs qui refusent : pas de visite perdue par refus · bloqueurs non chiffrés`
      : `≈ ${fmtR(main.range)} de visites ${bl != null ? 'non mesurées (refus + bloqueurs)' : 'perdues par refus'} sur ${main.tool}${main.behavior === 'cookieless' ? ' (Consent Mode Advanced)' : ''}${bl != null ? '' : ' · bloqueurs non chiffrés'}`;

    return {
      basedOn: main.tool,
      calibrated: !!inputs,
      inputs, // saisies client exportées telles quelles (null = moyennes publiées)
      assumptions: inputs
        ? `Hypothèses : refus ${pct(refusal)} (${refusalSrc}) · Safari ${pct(safari)} (${safariSrc}) · ${blTxt}`
        : 'Hypothèses : moyennes France publiées (refus : Commanders Act 2025 · Safari : StatCounter) · bloqueurs non chiffrés',
      byTool: tools.map((t) => ({ ...t, label: `${t.tool} : ≈ ${fmtR(t.range)}`, })),
      visits: {
        value: v, range: main.range, blockersCounted: bl != null, label: visitsLabel,
        detail: [
          `Refus de consentement : ${pct(refusal)} (${refusalSrc}) : effet propre à chaque outil, voir le détail ci-dessous`,
          bl != null ? `Bloqueurs : ${pct(bl)} (${src})` : `Bloqueurs : non chiffrés, aucune source fiable (exposition ${main.exposure})`,
          `Safari / iOS : ${pct(safari)} du trafic (${safariSrc})${m.safariCapped ? ', ID visiteur limité à 7 jours' : ', ID visiteur préservé (cookie serveur même IP)'}`,
        ],
      },
      cookieless: advanced && tools.some((t) => t.behavior === 'cookieless')
        ? { range: [refusal, refusal], label: `≈ ${pct(refusal)} des visites envoyées sans cookie (refusants, ${refusalSrc}) : comptées seulement si la modélisation de la propriété GA4 est active, à vérifier dans GA4` }
        : null,
      visitorId: m.safariCapped
        ? { share: safari, trafficShare: safari, source: safariSrc, label: `≈ ${pct(safari)} du trafic (Safari / iOS, ${safariSrc}) : ID visiteur limité à 7 jours`, impact: 'Nouveaux visiteurs surestimés, revisites et LTV sous-estimées' }
        : { share: 0, trafficShare: safari, source: safariSrc, label: `Safari / iOS = ${pct(safari)} du trafic (${safariSrc}) : ID visiteur posé par le serveur du site, 13 mois préservés`, impact: null },
      attribution: {
        label: m.safariCapped ? 'Fragile : fenêtre d\'attribution ramenée à 7 j sur Safari, click IDs supprimés en navigation privée / liens Mail-Messages' : 'Préservée hors suppression des click IDs (navigation privée Safari, Firefox strict, Brave)',
        impact: 'Hausse du trafic direct / non attribué, ROAS sous-évalué sur les canaux payants',
      },
      caveat: inputs
        ? `Recalé avec les chiffres du client${inputs.source ? ` (${inputs.source})` : ''}${inputs.recaleLe ? ` le ${String(inputs.recaleLe).slice(0, 10)}` : ''}.`
        : 'Moyennes France publiées : à recaler avec les chiffres du client (stats CMP, GA4 navigateurs).',
      model: { consentMode: m.consentMode || null, scenario: sc, blockExposure: exposure, safariCapped: !!m.safariCapped, tools: m.tools || null, refuseCaptured: m.refuseCaptured ?? null },
    };
  }

  // Applique le recalage à un summary.json (mutation) : la perte de measurement est recalculée depuis son modèle
  function applyToSummary(summary, cal, B) {
    const ms = summary && summary.measurement;
    if (!ms || !ms.loss || !ms.loss.model) return summary;
    ms.loss = computeLoss(ms.loss.model, cal, B, ms.loss.basedOn);
    return summary;
  }

  return { computeLoss, applyToSummary, inputsFrom, pct };
});
