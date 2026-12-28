// overview.js — L'essentiel d'un pré-diagnostic (v0.37.47) : qui est là, que font les outils, que corriger en premier.
// Première page du rapport et haut de la page d'audit. Aucun nouveau verdict : outils et situations de l'étape Conformité,
// priorités tirées des étapes (core/target.js), dans l'ordre décidé le 14/12 (gravité, puis ordre du parcours).
const { byGravity, unreliableScenarios } = require('./target');
const { REGISTRY } = require('./findings');
const { forYou } = require('./sites');
const list = (a) => (Array.isArray(a) ? a : []);
const uniq = (a) => [...new Set(a.filter(Boolean))];

// À la construction du rapport : outils par famille et comportement dans les trois situations
function buildOverview({ s, m, cmp, rows, refuseTested }) {
  const bad = unreliableScenarios(s);
  const families = [];
  const tms = uniq(list((m.tags || {}).containers).filter((c) => ['GTM', 'Adobe Launch', 'Commander Act'].includes(c.type)).map((c) => ({ GTM: 'Google Tag Manager', 'Commander Act': 'Commanders Act' }[c.type] || c.type)));
  if (cmp) families.push({ name: 'Bandeau cookies', tools: [cmp === 'maison' ? 'Bandeau maison' : cmp] });
  if (tms.length) families.push({ name: 'Gestionnaire de balises', tools: tms });
  rows.forEach((r) => { let f = families.find((x) => x.name === r.family.name); if (!f) families.push(f = { name: r.family.name, tools: [] }); if (!f.tools.includes(r.tool)) f.tools.push(r.tool); });
  const active = (on) => rows.filter(on).map((r) => ({ tool: r.tool, justify: !!r.analytics }));
  return {
    families,
    situations: [
      { id: 'preconsent', label: 'Avant le choix du visiteur', seen: !bad.includes('preconsent'), tools: active((r) => r.pre || list(r.cookiesPre).length), cookieless: rows.filter((r) => !r.pre && !list(r.cookiesPre).length && r.ping).map((r) => r.tool) },
      { id: 'refuse', label: 'Après un refus', seen: refuseTested && !bad.includes('refuse'), tools: active((r) => r.refuse || (list(r.cookiesRefuse).length && !r.cookieCheck)), cookieless: rows.filter((r) => !r.refuse && r.pingRefuse).map((r) => r.tool) },
      { id: 'accept', label: 'Après acceptation', seen: !bad.includes('accept'), tools: active((r) => r.accept), cookieless: [] },
    ],
  };
}

// À l'affichage (la relecture avant envoi a pu écarter des constats) : 3 priorités au plus, une par étape à traiter
function priorities(target, words) {
  return byGravity(list((target || {}).steps)).filter((x) => ['prioritaire', 'à traiter'].includes(x.status)).slice(0, 3)
    .map((x) => { const lead = x.lead ? REGISTRY[x.lead] : null; return { step: x.title, status: x.status, label: x.short, impact: lead ? lead.impact : x.impact, action: x.action, forYou: forYou(x.lead, words) }; });
}

// Phrase d'une situation, commune au rapport et à la page d'audit
function situationTxt(x) {
  if (!x.seen) return 'Non observé de façon fiable';
  if (x.id === 'accept') return x.tools.length ? `${x.tools.length} outil${x.tools.length > 1 ? 's' : ''} actif${x.tools.length > 1 ? 's' : ''}` : 'Aucun outil actif observé';
  const parts = [];
  if (x.tools.length) parts.push(`Actif${x.tools.length > 1 ? 's' : ''} : ${x.tools.slice(0, 6).map((t) => `${t.tool}${t.justify ? ' (exemption à justifier)' : ''}`).join(', ')}${x.tools.length > 6 ? ` et ${x.tools.length - 6} autre${x.tools.length > 7 ? 's' : ''}` : ''}`);
  if (x.cookieless.length) parts.push(`Envois sans cookie : ${x.cookieless.join(', ')}`);
  return parts.join(' · ') || (x.removed ? 'Rien à signaler' : 'Aucun outil actif'); // écarté à la relecture : on n'affirme pas l'absence
}

module.exports = { buildOverview, priorities, situationTxt };
