// brief.js — Plan de marquage à partir d'un brief et de maquettes (captures, PDF), sans accès au site
//
// Principe : l'IA ne fait QUE la lecture (écrans → signaux, brief → KPIs / secteur / cibles).
// La suite (events par secteur, traduction multi-outils, code dataLayer) reste le moteur déterministe
// du reverse-PDM : même contrat de sortie, mêmes règles, résultat explicable.

const { detectVertical } = require('./classify');
const { proposeEvents, EVENTS } = require('./library');
const { translate } = require('./tools');
const { SCHEMA_VERSION } = require('./reversePdm');

const PAGE_TYPES = ['home', 'category', 'product', 'cart', 'checkout', 'confirmation', 'lead_form', 'article', 'account', 'search_results', 'booking', 'subscription', 'other'];
const VERTICALS = ['ecommerce', 'insurance', 'lead_gen', 'subscription', 'booking', 'content'];

// Sortie forcée via un outil : JSON structuré, pas de texte libre à parser
const TOOL = {
  name: 'record_tracking_inputs',
  description: 'Enregistre ce qui a été lu dans le brief et les maquettes, pour générer un plan de marquage.',
  input_schema: {
    type: 'object',
    required: ['project', 'vertical', 'screens', 'kpis'],
    properties: {
      project: { type: 'string', description: 'Nom court du projet ou du site' },
      vertical: {
        type: 'object', required: ['primary'],
        properties: {
          primary: { type: 'string', enum: VERTICALS },
          secondary: { type: 'array', items: { type: 'string', enum: VERTICALS } },
          reasons: { type: 'array', items: { type: 'string' }, description: 'Indices concrets (en français)' },
        },
      },
      targets: {
        type: 'object',
        properties: {
          tms: { type: ['string', 'null'], enum: ['gtm', 'launch', 'ca', null], description: 'TMS cible si mentionné' },
          tools: { type: 'array', items: { type: 'string', enum: ['ga4', 'adobe_appmeasurement', 'adobe_websdk', 'piano'] } },
          platform: { type: ['string', 'null'], description: 'CMS / plateforme si mentionné (Shopify, Salesforce…)' },
        },
      },
      screens: {
        type: 'array',
        description: 'Un élément par écran de maquette (ou par étape décrite dans le brief si pas de maquette)',
        items: {
          type: 'object', required: ['name', 'type', 'ctas'],
          properties: {
            name: { type: 'string', description: 'Nom de l\'écran (ex. « Fiche produit », « Étape 2 – Livraison »)' },
            source: { type: 'string', description: 'Fichier ou passage du brief d\'où vient l\'écran' },
            type: { type: 'string', enum: PAGE_TYPES },
            ctas: { type: 'array', items: { type: 'string' }, description: 'Libellés EXACTS des boutons et liens d\'action visibles' },
            forms: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  isSearch: { type: 'boolean' },
                  steps: { type: 'integer', description: 'Nombre d\'étapes si formulaire multi-étapes' },
                  fields: { type: 'array', items: { type: 'object', properties: { type: { type: 'string', enum: ['text', 'email', 'tel', 'password', 'select', 'date', 'number', 'checkbox', 'radio', 'textarea'] }, name: { type: 'string' } } } },
                },
              },
            },
            hasLoginLink: { type: 'boolean' },
            hasCartLink: { type: 'boolean' },
            hasVideo: { type: 'boolean' },
            priceCount: { type: 'integer', description: 'Nombre de prix visibles' },
          },
        },
      },
      kpis: {
        type: 'array',
        items: {
          type: 'object', required: ['name'],
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            events: { type: 'array', items: { type: 'string' }, description: 'Events qui alimentent ce KPI : noms de la liste standard fournie, sinon un nom custom snake_case' },
          },
        },
      },
      customEvents: {
        type: 'array',
        description: 'Uniquement les besoins métier SANS équivalent dans la liste standard',
        items: {
          type: 'object', required: ['name', 'trigger'],
          properties: {
            name: { type: 'string', description: 'snake_case, verbe_objet' },
            trigger: { type: 'string' },
            params: { type: 'array', items: { type: 'string' } },
            priority: { type: 'string', enum: ['critical', 'important', 'nice'] },
            screen: { type: 'string' },
          },
        },
      },
      openQuestions: { type: 'array', items: { type: 'string' }, description: 'Points ambigus à faire préciser au client' },
    },
  },
};

const SYSTEM = `Tu es consultant senior en digital analytics. Tu lis un brief et des maquettes pour préparer un plan de marquage.
Règles :
- Décris uniquement ce qui est visible ou écrit. N'invente ni écran, ni bouton, ni KPI.
- Libellés des CTA : recopie le texte exact affiché.
- Données personnelles : décris le TYPE de champ (email, tel…), jamais une valeur.
- Mappe chaque KPI sur les events standards fournis quand c'est possible ; un event custom seulement si aucun standard ne couvre le besoin.
- Ce qui est ambigu va dans openQuestions.
Réponds uniquement via l'outil record_tracking_inputs.`;

async function callClaude({ apiKey, model, brief, files }) {
  const content = [];
  for (const f of files) {
    if (f.mediaType === 'application/pdf') content.push({ type: 'document', source: { type: 'base64', media_type: f.mediaType, data: f.data }, title: f.name });
    else content.push({ type: 'image', source: { type: 'base64', media_type: f.mediaType, data: f.data } }, { type: 'text', text: `↑ Maquette : ${f.name}` });
  }
  content.push({ type: 'text', text: `Events standards disponibles : ${EVENTS.map((e) => e.name).join(', ')}.\n\nBrief :\n${brief || '(aucun brief, maquettes seules)'}` });
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 8000, system: SYSTEM, tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name }, messages: [{ role: 'user', content }] }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`API Anthropic ${res.status} : ${(json.error && json.error.message) || 'erreur'}`);
  const block = (json.content || []).find((b) => b.type === 'tool_use');
  if (!block) throw new Error('Réponse IA sans données structurées');
  return { input: block.input, usage: json.usage };
}

// Écran de maquette → même forme de signaux qu'une page crawlée (pour réutiliser library.js tel quel)
function screenToPage(sc, i) {
  const forms = (sc.forms || []).map((f) => {
    const fields = (f.fields || []).map((x) => ({ type: x.type || 'text', name: x.name || '', autocomplete: null }));
    return { name: f.name, isSearch: !!f.isSearch, fieldCount: fields.length, fields, steps: f.steps || 1 };
  });
  const type = sc.type;
  return {
    signals: {
      url: null, path: sc.name, title: sc.name, ctas: sc.ctas || [], forms, priceCount: sc.priceCount || 0,
      hasCartLink: !!sc.hasCartLink, hasLoginLink: !!sc.hasLoginLink, hasVideo: !!sc.hasVideo,
      jsonldTypes: [], platform: [], tms: [], dataLayer: { events: [], keys: [] },
    },
    page: { type, reasons: [`maquette « ${sc.name} »${sc.source ? ` (${sc.source})` : ''}`] },
    screenType: sc.type,
  };
}

const PRIO = { critical: '🔴', important: '🟡', nice: '🟢' };
const snake = (s) => String(s).trim().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function buildPlan(input, { name } = {}) {
  const pages = (input.screens || []).map(screenToPage);
  const detected = detectVertical(pages);
  const v = input.vertical && input.vertical.primary ? {
    primary: input.vertical.primary,
    secondary: (input.vertical.secondary || []).filter((x) => x !== input.vertical.primary),
    reasons: [...(input.vertical.reasons || []).map((r) => `brief : ${r}`), ...detected.reasons.map((r) => `maquettes : ${r}`)].slice(0, 6),
    scores: detected.scores,
  } : detected;

  const kpis = (input.kpis || []).map((k) => ({ ...k, events: (k.events || []).map(snake) }));
  const kpiOf = (ev) => kpis.filter((k) => k.events.includes(ev)).map((k) => k.name);
  const confirmation = pages.some((p) => p.screenType === 'confirmation');

  const events = proposeEvents(pages, v).map((e) => {
    // Écran de confirmation présent sur les maquettes → purchase / souscription « vus »
    const seenConfirm = confirmation && /^(purchase|subscription_complete)$/.test(e.event);
    const status = e.status === 'observed' || seenConfirm ? 'observed' : 'proposed';
    const seenOn = seenConfirm ? pages.filter((p) => p.screenType === 'confirmation').map((p) => p.signals.path) : e.seenOn;
    return { id: `evt.${e.event}`, ...e, status, seenOn, kpis: kpiOf(e.event), existing: { match: 'none', foundAs: [] }, tools: translate(e) };
  });
  // Standards cités par un KPI mais hors secteur détecté → ajoutés (le brief prime)
  const have = new Set(events.map((e) => e.event));
  for (const k of kpis) for (const n of k.events) {
    const lib = EVENTS.find((x) => x.name === n);
    if (lib && !have.has(n)) {
      const e = { event: n, priority: lib.priority, status: 'proposed', seenOn: [], trigger: lib.trigger, params: lib.params };
      events.push({ id: `evt.${n}`, ...e, kpis: kpiOf(n), fromBrief: true, existing: { match: 'none', foundAs: [] }, tools: translate(e) });
      have.add(n);
    }
  }
  // Events métier du brief sans équivalent standard
  for (const c of input.customEvents || []) {
    const n = snake(c.name);
    if (!n || have.has(n)) continue;
    const e = { event: n, priority: PRIO[c.priority] || '🟡', status: c.screen ? 'observed' : 'proposed', seenOn: c.screen ? [c.screen] : [], trigger: c.trigger, params: (c.params || []).map(snake) };
    events.push({ id: `evt.${n}`, ...e, custom: true, kpis: kpiOf(n), existing: { match: 'none', foundAs: [] }, tools: translate(e) });
    have.add(n);
  }
  const order = { '🔴': 0, '🟡': 1, '🟢': 2 };
  events.sort((a, b) => (order[a.priority] - order[b.priority]));

  const t = input.targets || {};
  return {
    schemaVersion: SCHEMA_VERSION,
    source: 'brief',
    project: input.project || name || 'Projet',
    url: null,
    generatedAt: new Date().toISOString(),
    stack: {
      platform: t.platform ? [t.platform] : [],
      tms: t.tms ? [{ gtm: 'GTM', launch: 'Adobe Launch', ca: 'Commander Act' }[t.tms]] : [],
      tools: t.tools || [],
    },
    vertical: v,
    kpis,
    openQuestions: input.openQuestions || [],
    pageTypes: pages.reduce((acc, p) => ((acc[p.page.type] = (acc[p.page.type] || 0) + 1), acc), {}),
    events,
    existing: { gtm: {}, launch: null, commanderAct: null, acdl: null, dataLayer: { events: [], keys: [] }, notInProposal: [], siteSpecific: [] },
    pages: pages.map((p) => ({ url: null, title: p.signals.title, type: p.page.type, reasons: p.page.reasons, forms: p.signals.forms.length, ctas: p.signals.ctas.slice(0, 8) })),
    limits: [
      'Plan conçu à partir du brief et des maquettes : rien n\'a été vérifié sur un site en production.',
      'Lecture des écrans par IA : relire les écrans et les libellés repris avant diffusion.',
      'Diff avec l\'existant non disponible : à compléter par l\'export du container ou un crawl du site.',
    ],
  };
}

module.exports = { callClaude, buildPlan, screenToPage, TOOL };
