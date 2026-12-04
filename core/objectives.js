// objectives.js — « Ce que le site mesure » par objectif business (bloc client de l'audit)
// Partagé navigateur (window.TMObjectives) / Node. Ne fait que lire le plan reconstruit et les hits observés :
// aucune hypothèse, chaque verdict renvoie à un event et à sa preuve.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TMObjectives = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Objectifs par secteur : events recommandés + catégories d'events propres au site qui y contribuent
  const AUDIENCE = { id: 'audience', label: 'Audience et sources de trafic', events: ['page_view'], cats: [] };
  const SEARCH = { id: 'search', label: 'Recherche sur le site', events: ['search'], cats: ['search'] };
  const DOWNLOAD = { id: 'download', label: 'Téléchargements', events: ['file_download'], cats: ['download'] };
  const VIDEO = { id: 'video', label: 'Vidéos', events: ['video_start'], cats: ['video'] };
  const ACCOUNT = { id: 'account', label: 'Compte client', events: ['login', 'sign_up'], cats: ['account'] };
  const OBJECTIVES = {
    content: [
      { id: 'reading', label: 'Lecture des contenus', events: ['page_view', 'article_view', 'scroll_depth'], cats: ['engagement'] },
      SEARCH, DOWNLOAD,
      { id: 'contact', label: 'Contacts (téléphone, e-mail, formulaire)', events: ['contact_click', 'generate_lead'], cats: ['form'] },
      VIDEO,
      { id: 'outbound', label: 'Clics vers les partenaires (où acheter)', events: ['outbound_click'], cats: [] },
    ],
    ecommerce: [
      AUDIENCE,
      { id: 'catalog', label: 'Consultation du catalogue', events: ['view_item_list', 'view_item', 'select_item'], cats: [] },
      { id: 'cart', label: 'Panier', events: ['add_to_cart', 'view_cart', 'remove_from_cart'], cats: [] },
      { id: 'checkout', label: 'Tunnel de commande', events: ['begin_checkout', 'add_shipping_info', 'add_payment_info'], cats: [] },
      { id: 'purchase', label: 'Achats et chiffre d\'affaires', events: ['purchase'], cats: [] },
      SEARCH, ACCOUNT,
    ],
    insurance: [
      AUDIENCE,
      { id: 'quote', label: 'Devis et simulations', events: ['quote_start', 'quote_step', 'quote_complete'], cats: [] },
      { id: 'subscribe', label: 'Souscription en ligne', events: ['select_plan', 'subscription_complete'], cats: [] },
      { id: 'contact', label: 'Rappels, rendez-vous et contacts', events: ['callback_request', 'appointment_request', 'generate_lead', 'contact_click'], cats: ['form'] },
      { id: 'agency', label: 'Recherche d\'agence', events: ['agency_search'], cats: [] },
      { id: 'client', label: 'Espace client et sinistres', events: ['login', 'claim_start'], cats: ['account'] },
      SEARCH,
    ],
    lead_gen: [
      AUDIENCE,
      { id: 'lead', label: 'Leads (formulaires)', events: ['generate_lead', 'form_start', 'form_step', 'form_error'], cats: ['form'] },
      { id: 'contact', label: 'Contacts directs', events: ['contact_click', 'cta_click'], cats: [] },
      DOWNLOAD, SEARCH,
    ],
    subscription: [
      AUDIENCE,
      { id: 'quote', label: 'Simulations et devis', events: ['quote_start', 'quote_complete'], cats: [] },
      { id: 'subscribe', label: 'Souscription', events: ['select_plan', 'subscription_complete'], cats: [] },
      { id: 'lead', label: 'Leads (formulaires)', events: ['generate_lead', 'form_start'], cats: ['form'] },
      ACCOUNT,
    ],
    booking: [
      AUDIENCE,
      { id: 'offer', label: 'Consultation des offres', events: ['view_item_list', 'view_item', 'select_date'], cats: [] },
      { id: 'booking', label: 'Réservation', events: ['add_to_cart', 'begin_checkout', 'add_payment_info'], cats: [] },
      { id: 'purchase', label: 'Réservations confirmées et chiffre d\'affaires', events: ['purchase'], cats: [] },
      SEARCH, VIDEO,
    ],
  };
  // Verdicts, du meilleur au moins bon
  const VERDICT = {
    sent: { rank: 0, label: 'Envoi vu vers GA4', cls: 'ok', note: 'hit observé pendant le scan' },
    present: { rank: 1, label: 'Prévu, envoi non vu', cls: 'warn', note: 'présent dans le container ou le dataLayer' },
    other: { rank: 2, label: 'Event proche, à valider', cls: 'warn', note: 'même besoin à confirmer' },
    partial: { rank: 3, label: 'Partiel', cls: 'warn', note: 'ne couvre qu\'une partie du besoin' },
    absent: { rank: 4, label: 'Rien observé', cls: 'na', note: 'élément présent, aucun event trouvé (la mesure peut exister autrement)' },
    unknown: { rank: 5, label: 'Non vérifiable', cls: 'na', note: 'page concernée non visitée' },
  };

  /**
   * @param {object} plan  plan reconstruit (reverse-PDM)
   * @param {Set<string>|string[]} hits  noms d'events vus partir vers GA4 (audit + parcours)
   */
  function objectivesFor(plan, hits) {
    const sent = new Set(hits || []);
    Object.keys((plan.observedHits || {}).ga4 || {}).forEach((n) => sent.add(n));
    const evs = plan.events || [];
    const site = ((plan.existing || {}).siteSpecific) || [];
    const decisions = plan.decisions || {};
    const linkOf = (key) => { const d = decisions[key]; return d && d.decision === 'link' ? d.link : null; };
    const vertical = (plan.vertical || {}).primary;
    const defs = OBJECTIVES[vertical] || OBJECTIVES.content;

    const levelOfRec = (e) => {
      const ex = e.existing || {};
      const site = linkOf(`evt:${e.event}`);
      if (site) return { level: sent.has(site) ? 'sent' : 'other', name: site };
      const names = [e.event, ex.name, ...(ex.foundAs || [])].filter(Boolean);
      if (ex.match === 'partial') return { level: sent.has(ex.name) ? 'partial' : 'partial', name: ex.name, rule: ex.rule };
      if (['equivalent', 'legacy_ua'].includes(ex.match)) return { level: sent.has(ex.name) ? 'sent' : 'other', name: ex.name };
      if (ex.match && ex.match !== 'none') return { level: ex.hitSeen || names.some((n) => sent.has(n)) || (e.event === 'page_view' && sent.has('page_view')) ? 'sent' : 'present', name: ex.name && !/config|Launch/.test(ex.name) ? ex.name : e.event };
      return { level: e.status === 'observed' ? 'absent' : 'unknown', name: null };
    };

    const rows = defs.map((o) => {
      const recs = o.events.map((n) => evs.find((e) => e.event === n)).filter(Boolean);
      const siteEvs = site.filter((x) => o.cats.includes(x.category) && !linkOf(x.name));
      if (!recs.length && !siteEvs.length) return null;
      const parts = [
        ...recs.map((e) => ({ event: e.event, ...levelOfRec(e), priority: e.priority })),
        ...siteEvs.map((x) => ({ event: null, name: x.name, level: sent.has(x.name) ? 'sent' : 'present', siteOnly: true })),
      ];
      const best = parts.reduce((a, b) => (VERDICT[b.level].rank < VERDICT[a.level].rank ? b : a), parts[0]);
      const measuredBy = parts.filter((x) => x.name && ['sent', 'other', 'present', 'partial'].includes(x.level));
      const missing = recs.filter((e) => ['absent', 'unknown'].includes(levelOfRec(e).level)).map((e) => e.event);
      return {
        id: o.id, label: o.label, verdict: best.level, verdictLabel: VERDICT[best.level].label, cls: VERDICT[best.level].cls,
        measuredBy: measuredBy.map((x) => ({ name: x.name, sent: x.level === 'sent', partial: x.level === 'partial', rule: x.rule || null })),
        sentToGa4: measuredBy.some((x) => x.level === 'sent') ? 'oui' : measuredBy.length ? 'non vu' : null,
        missing, critical: recs.some((e) => e.priority === '🔴'),
      };
    }).filter(Boolean);

    const count = (lv) => rows.filter((r) => lv.includes(r.verdict)).length;
    const noise = site.filter((x) => ['consent', 'technical'].includes(x.category)).map((x) => x.name);
    return {
      vertical, rows,
      summary: { total: rows.length, measured: count(['sent']), pending: count(['present', 'other']), partial: count(['partial']), missing: count(['absent']), unknown: count(['unknown']) },
      noise,
    };
  }

  return { OBJECTIVES, VERDICT, objectivesFor };
});
