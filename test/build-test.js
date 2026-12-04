// Test hors ligne de l'export : plan proche de la sortie macif.fr (+ cas limites pour les contrôles)
const fs = require('fs');
const path = require('path');
const { translate } = require('../core/tools');
const { buildXlsx } = require('../core/xlsx');

const ev = (event, priority, status, params, existing = { match: 'none' }, extra = {}) => {
  const e = { id: `evt.${event}`, event, priority, status, seenOn: status === 'observed' ? ['/', '/assurance/particuliers/assurance-auto'] : [], trigger: extra.trigger || 'Déclencheur', params, existing, ...extra };
  e.tools = translate(e);
  return e;
};

const plan = {
  url: 'https://www.macif.fr/',
  generatedAt: '2026-10-26T08:55:50.960Z',
  consent: { cmp: 'OneTrust' },
  stack: { platform: [], tms: ['GTM'], tools: ['ga4', 'piano'] },
  vertical: { primary: 'insurance', secondary: ['lead_gen'] },
  pages: [
    { url: 'https://www.macif.fr/', type: 'home' },
    { url: 'https://www.macif.fr/assurance/particuliers/assurance-auto', type: 'product' },
    { url: 'https://www.macif.fr/assurance/la-macif/actualites/mondial-auto-2026', type: 'article' },
  ],
  events: [
    ev('page_view', '🔴', 'observed', ['page.type', 'page.name', 'page.language', 'user.logged_in'], { match: 'exact', name: 'page_view' }, { trigger: 'Chaque chargement de page / route SPA' }),
    ev('login', '🟢', 'proposed', ['method'], { match: 'equivalent', name: 'connexion' }),
    ev('cta_click', '🟡', 'observed', ['cta_text', 'cta_location', 'cta_destination']),
    ev('file_download', '🟢', 'observed', ['file_name', 'file_extension']),
    ev('form_step', '🟡', 'proposed', ['form_name', 'step_number', 'step_name']),
    ev('generate_lead', '🔴', 'proposed', ['form_name', 'lead_type', 'value', 'currency']),
    ev('quote_step', '🟡', 'observed', ['product_name', 'step_number', 'step_name'], { match: 'equivalent', name: 'mcf_lead_parcours' }),
    ev('subscription_complete', '🔴', 'proposed', ['transaction_id', 'plan_name', 'value', 'currency']),
    ev('callback_request', '🔴', 'proposed', ['product_name', 'form_location', 'lead_type'], { match: 'equivalent', name: 'webcallback' }),
    // Cas limites : event métier du brief avec une PII et une variable inconnue
    ev('newsletter_optin', '🟡', 'proposed', ['form_location', 'email', 'optin_source'], { match: 'none' }, { custom: true }),
    ev('purchase', '🔴', 'proposed', ['currency', 'value', 'items[]']),
  ],
  existing: { siteSpecific: [{ name: 'click.action', sources: ['GTM GTM-54W5QSP'], sentOn: [], category: 'interaction', categoryLabel: 'Interaction / clic', suggested: 'keep' }] },
  decisions: { 'evt:form_step': { decision: 'keep' }, 'evt:newsletter_optin': { decision: 'keep' }, 'evt:purchase': { decision: 'keep' } },
  limits: ['Plan de test hors ligne.'],
};

(async () => {
  const out = path.join(__dirname, 'out');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'test_reverse-pdm.json'), JSON.stringify(plan, null, 2));
  const combos = [['gtm', 'ga4'], ['gtm', 'piano'], ['launch', 'adobe_appmeasurement'], ['launch', 'adobe_websdk']];
  for (const [tms, tool] of combos) {
    const buf = await buildXlsx(plan, { tms, tool });
    fs.writeFileSync(path.join(out, `PDM_test_${tms}-${tool}.xlsx`), Buffer.from(buf));
    console.log('✔', tms, tool);
  }
  // Avec grille Adobe client
  const withGrid = { ...plan, adobeGrid: { vars: { 'page.type': 'prop1,eVar1', 'page.name': 'eVar2', form_name: 'eVar20', lead_type: 'eVar21', 'user.logged_in': 'eVar2' }, events: { generate_lead: 'event12', login: 'event13' }, source: 'grille_test.csv' } };
  fs.writeFileSync(path.join(out, 'PDM_test_launch-adobe_appmeasurement_grille.xlsx'), Buffer.from(await buildXlsx(withGrid, { tms: 'launch', tool: 'adobe_appmeasurement' })));
  console.log('✔ launch adobe_appmeasurement + grille');
})().catch((e) => { console.error(e); process.exit(1); });
