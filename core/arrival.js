// arrival.js — Taux d'arrivée (v0.37.14) : ce qui empêche une visite d'être mesurée avec sa source, observé dans le scénario « après acceptation ».
// 1. Paramètres de campagne : capture.js ouvre la page d'arrivée avec des UTM de contrôle (utm_source=audit_test). On regarde s'ils
//    survivent aux redirections, au chargement de la page, et s'ils figurent dans l'adresse transmise par le premier envoi Google Analytics.
// 2. Mesure de la page d'arrivée après acceptation : délai entre le clic « accepter » et le premier envoi Google Analytics autorisé,
//    et envoi fait sur la page d'arrivée elle-même (avant le rechargement) ou seulement à la page suivante.
// Tout est lu dans summary.json (googleHits, consentAt, reloadAt, landing*) : rien n'est estimé. Scans antérieurs : contrôles partiels.

const MARK = 'utm_source=audit_test'; // v0.37.16 : valeur neutre ; les scans faits avec utm_source=trackmap restent lus
const hasMark = (u) => /[?&]utm_source=(audit_test|trackmap)(&|#|$)/.test(String(u || ''));
const isGa4 = (h) => /^G-[A-Z0-9]+$/.test(h.tid || '') && (/\/g\/collect/.test(h.path || '') || !/google|doubleclick/.test(h.host || ''));
// Autorisation de mesure : gcs=G1x1 (analytics_storage accordé), ou pas de Consent Mode du tout (gcs absent)
const granted = (h) => (h.gcs ? /^G1[01]1$/.test(h.gcs) : true);
const list = (x) => (Array.isArray(x) ? x : []);
const sec = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const path = (u) => { try { const x = new URL(u); return x.hostname + x.pathname; } catch (_) { return String(u || ''); } };

function analyzeArrival(s) {
  const a = ((s || {}).scenarios || {}).accept;
  if (!a || !(a.consent && a.consent.ok)) return null;
  const hits = (a.googleHits || []).filter(isGa4).sort((x, y) => String(x.time).localeCompare(String(y.time)));
  const out = { utm: null, landing: null };

  // ---------- 1. Paramètres de campagne ----------
  if (a.landingRequested && hasMark(a.landingRequested)) {
    const redirects = Array.isArray(a.landingRedirects) ? a.landingRedirects : [];
    const afterRedirect = a.landingFinal || null;
    const afterLoad = a.landingAfterLoad || afterRedirect;
    const firstHit = hits.find((h) => typeof h.dlUtm === 'boolean');
    let status; let text;
    if (afterRedirect && !hasMark(afterRedirect)) {
      status = 'lost_redirect';
      // v0.37.17 : redirection de l'adresse d'accueil : seules les campagnes qui pointent vers elle sont concernées
      const root = (() => { try { return new URL(a.landingRequested).pathname === '/'; } catch (_) { return false; } })();
      text = `Paramètres de campagne perdus à la redirection${root ? ' de l\'adresse d\'accueil' : ''}${redirects.length ? ` (${redirects.map(path).join(' → ')} → ${path(afterRedirect)})` : ` vers ${path(afterRedirect)}`} : ${root ? 'une campagne qui pointe vers cette adresse arrive sans sa source' : 'la visite arrive sans sa source'}`;
    } else if (afterLoad && !hasMark(afterLoad)) {
      status = 'lost_page';
      text = 'Paramètres de campagne retirés de l\'adresse par un script de la page après son chargement';
      if (firstHit && firstHit.dlUtm === false) text += ' : le premier envoi Google Analytics part sans eux';
      else if (firstHit && firstHit.dlUtm === true) { status = 'ok_late_strip'; text += ', après le premier envoi Google Analytics, qui les a bien transmis'; }
    } else if (firstHit && firstHit.dlUtm === false) {
      status = 'lost_before_measure';
      text = 'Paramètres de campagne présents dans l\'adresse, mais absents de l\'adresse transmise par le premier envoi Google Analytics';
    } else if (firstHit) {
      status = 'ok';
      text = `Paramètres de campagne conservés${redirects.length ? ' malgré la redirection' : ''} et transmis par le premier envoi Google Analytics`;
    } else {
      status = hits.length ? 'unknown' : 'no_ga4';
      text = hits.length ? 'Paramètres de campagne conservés dans l\'adresse ; leur transmission à Google Analytics n\'est pas lisible sur ce scan' : 'Paramètres de campagne conservés dans l\'adresse ; aucun envoi Google Analytics observé';
    }
    out.utm = { status, text, redirects: redirects.length, bad: /^lost_/.test(status) };
  }

  // ---------- 2. Mesure de la page d'arrivée après acceptation ----------
  if (a.consentAt && hits.length) {
    const t0 = Date.parse(a.consentAt);
    const first = hits.find((h) => Date.parse(h.time) >= t0 && granted(h));
    if (first) {
      const delay = Math.max(0, Date.parse(first.time) - t0);
      const reload = a.reloadAt ? Date.parse(a.reloadAt) : null;
      const onLanding = reload ? Date.parse(first.time) < reload : null;
      out.landing = {
        delayMs: delay, onLanding,
        status: onLanding === false ? 'next_page' : onLanding === true ? 'ok' : delay <= 2000 ? 'ok_old' : 'unknown',
        text: onLanding === false
          ? 'Après l\'acceptation, aucun envoi Google Analytics sur la page d\'arrivée : la mesure ne démarre qu\'à la page suivante. Un visiteur qui accepte puis repart sans changer de page n\'est pas compté, et la source de sa visite peut être perdue'
          : `Premier envoi Google Analytics ${sec(delay)} après l'acceptation${onLanding ? ', sur la page d\'arrivée' : ''}${delay > 3000 && onLanding ? ' : délai long, une partie des visiteurs pressés peut repartir avant' : ''}`,
        bad: onLanding === false,
      };
    } else {
      out.landing = { delayMs: null, onLanding: null, status: 'none', text: 'Aucun envoi Google Analytics autorisé observé après l\'acceptation', bad: false };
    }
  }
  // v0.37.19 : sans Google Analytics, même contrôle sur l'outil de mesure d'audience du site (Piano, Adobe, Matomo), relevé par capture.js
  if (!out.landing && a.consentAt && !hits.length && list(a.measureHits).length) {
    const mh = list(a.measureHits).slice().sort((x, y) => String(x.time).localeCompare(String(y.time)));
    const tool = mh[0].tool; const t0 = Date.parse(a.consentAt);
    const before = mh.filter((h) => Date.parse(h.time) < t0);
    const first = mh.find((h) => Date.parse(h.time) >= t0);
    const reload = a.reloadAt ? Date.parse(a.reloadAt) : null;
    if (before.length) out.landing = { delayMs: 0, onLanding: true, status: 'ok', text: `${tool} mesure la page d'arrivée dès le chargement, avant le choix du visiteur (mode exempté de consentement)`, bad: false };
    else if (first) {
      const delay = Math.max(0, Date.parse(first.time) - t0); const onLanding = reload ? Date.parse(first.time) < reload : null;
      out.landing = {
        delayMs: delay, onLanding, status: onLanding === false ? 'next_page' : onLanding === true ? 'ok' : delay <= 2000 ? 'ok_old' : 'unknown',
        text: onLanding === false ? `Après l'acceptation, aucun envoi ${tool} sur la page d'arrivée : la mesure ne démarre qu'à la page suivante. Un visiteur qui accepte puis repart sans changer de page n'est pas compté, et la source de sa visite peut être perdue` : `Premier envoi ${tool} ${sec(delay)} après l'acceptation${onLanding ? ', sur la page d\'arrivée' : ''}`,
        bad: onLanding === false,
      };
    }
  }
  return out.utm || out.landing ? out : null;
}

module.exports = { analyzeArrival, MARK };
