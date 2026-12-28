// deadlines.js — Échéances à venir (v0.37.45) : changements annoncés par les éditeurs qui concernent ce site, d'après ce qui y a été observé.
// Ce ne sont pas des constats : rien n'est « non conforme », ils ne comptent ni dans le statut des étapes, ni dans le score, ni dans le mail.
// Chaque entrée a une condition observable (when), une date, sa source, et dit ce qui reste à vérifier avec le client.
// Une date rapportée par la presse (e-mail de l'éditeur, page officielle sans date) est présentée comme telle.
const list = (a) => (Array.isArray(a) ? a : []);
const googleAds = (m) => ((m.consentByDestination || {}).destinations || {})['Google Ads'];

const DEADLINES = [
  {
    id: 'sgtm_ip', date: '2027-01-11', step: 'first_party', sources: ['ppc_sgtm_ip', 'google_sst_ip'],
    title: 'Adresse IP complète transmise aux outils publicitaires de Google par le relais server-side',
    when: (m) => { const c = list(m.collection).find((x) => x.id === 'ga4' && x.serverSide === true); return c ? `un relais server-side est en place (${c.endpoint})` : null; },
    text: 'les balises Google Ads, Display & Video 360, Search Ads 360 et Campaign Manager 360 placées dans un conteneur server-side recevront par défaut l\'adresse IP complète du visiteur. Google Analytics n\'est pas concerné.',
    action: 'Vérifier si votre conteneur server-side alimente ces outils. Si oui, décider avec votre DPO de masquer ou non l\'adresse IP avant cette date (réglage à faire dans le conteneur).',
  },
  {
    id: 'ga4_ads_ip', date: '2027-02-01', step: 'conformite', sources: ['ppc_ga_ip_ads', 'ga_ip_ads_2027'],
    title: 'Adresse IP collectée par Google Analytics utilisable par Google Ads',
    when: (m) => { const a = googleAds(m); return list(m.ga4Properties).length && a && a.verdict !== 'not_seen' ? 'Google Analytics et Google Ads sont tous deux présents sur le site' : null; },
    text: 'en Europe, si votre propriété Google Analytics est liée à un compte Google Ads, Google Ads pourra utiliser l\'adresse IP pour la mesure et la personnalisation des annonces.',
    action: 'Vérifier si les deux comptes sont liés, puis revoir avec votre DPO le texte du bandeau et la politique de confidentialité.',
    extra: (m) => { const d = ((m.consentDefault || {}).ad_storage || {}).default; return d && d !== 'denied' ? 'Le stockage publicitaire n\'est pas déclaré refusé par défaut sur le site : ce point est à régler en premier.' : null; },
  },
  {
    id: 'gtag_unsupported', date: null, step: 'consent_mode', sources: ['google_unsupported_install'],
    title: 'Balise Google installée d\'une façon que Google ne prendra plus en charge',
    when: (m) => { const c = list((m.tags || {}).containers).filter((x) => x.type === 'Google tag' && x.loader === 'gtm.js'); return c.length ? `${c.map((x) => x.id).join(', ')} est chargé par le script de Google Tag Manager` : null; },
    text: 'Google Tag Manager ne lira plus les réglages passés dans la page à une balise Google chargée de cette façon : son comportement peut changer. Google n\'a pas précisé la date.',
    action: 'Vérifier si la page règle cette balise directement ; si oui, l\'installer avec le script Google tag standard ou la déployer dans le conteneur Google Tag Manager.',
  },
];

const dateTxt = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^1 /, '1er ');

// now : date du jour (paramètre pour les tests). Une échéance passée reste signalée, au passé.
function deadlinesFor(summary, now = new Date()) {
  const m = (summary || {}).measurement || {}; const today = now.toISOString().slice(0, 10);
  return DEADLINES.map((d) => {
    const seen = d.when(m); if (!seen) return null;
    const passed = !!d.date && d.date <= today;
    return { id: d.id, step: d.step, date: d.date, passed, when: !d.date ? 'Prochainement' : `${passed ? 'Depuis le' : 'À partir du'} ${dateTxt(d.date)}`, title: d.title, seen, text: d.text, action: d.action, extra: d.extra ? d.extra(m) : null, sources: d.sources, reported: d.sources.some((x) => /^ppc_/.test(x)) };
  }).filter(Boolean).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
}

module.exports = { DEADLINES, deadlinesFor };
