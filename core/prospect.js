// prospect.js — Prospection : score d'opportunité expliqué, ligne de classement et mail d'approche
// Tout part des constats normalisés du rapport (buildReport → findings) : aucun chiffre ni constat ajouté ici.
const { buildReport } = require('./report');
const { load, shownOffers } = require('./profile');

// Poids, phrases du mail et choix des constats du mail : registre unique core/findings.js
const { WEIGHT, EMAIL_TXT, topFindings, REGISTRY } = require('./findings');
const { computeTarget } = require('./target');
const { priorities, situationTxt } = require('./overview');

function score(findings) {
  const pts = (findings || []).reduce((s, f) => s + (WEIGHT[f.level] || 1), 0);
  return { points: pts, level: pts >= 12 ? 'Fort' : pts >= 6 ? 'Moyen' : 'Faible', rule: 'Somme des constats : élevé = 3, moyen = 2, faible = 1. Fort à partir de 12, moyen à partir de 6.' };
}

function emailFor(r, profile) {
  const P = profile || load();
  const top = topFindings(r);
  const media = r.angle === 'media';
  const line = (f) => {
    const t = EMAIL_TXT[f.id] || f.label.toLowerCase();
    return `- ${t.replace('{d}', f.detail ? ` (${f.detail})` : '').replace(/^./, (c) => c.toUpperCase())}.`;
  };
  // Offre qui couvre le plus de constats cités (à égalité : ordre du profil, déjà trié par poids)
  const cover = (o) => o.because.filter((f) => top.some((t) => t.id === f.id)).length;
  // v0.37.43 : seulement une offre présente dans le rapport (à défaut d'offre montrée : la mieux placée)
  const shown = shownOffers(r.offers);
  const offer = [...(shown.length ? shown : r.offers || [])].filter((o) => o.because.length).sort((a, b) => cover(b) - cover(a))[0] || null;
  const intro = String((P.email || {}).intro || '').trim() || `En regardant le site ${r.domain}, nous avons relevé ${top.length > 1 ? 'quelques points' : 'un point'} qui ${media ? 'pèse' + (top.length > 1 ? 'nt' : '') + (r.words ? ` sur la mesure de vos ${r.words.items} et la performance de vos campagnes` : ' sur la mesure et la performance de vos campagnes') : 'concerne' + (top.length > 1 ? 'nt' : '') + ' le consentement et la fiabilité de votre mesure'} :`;
  const closing = String((P.email || {}).closing || '').trim() || 'Nous avons formalisé ces constats dans un court diagnostic, réalisé de l\'extérieur et sans accès à vos outils. Auriez-vous 20 minutes dans les prochains jours pour que nous vous le présentions ?';
  const subject = media ? `${r.domain} : ${top.length} point${top.length > 1 ? 's' : ''} qui pèse${top.length > 1 ? 'nt' : ''} sur la mesure de vos ${r.words ? r.words.items : 'campagnes'}` : `${r.domain} : consentement et mesure, ${top.length} point${top.length > 1 ? 's' : ''} relevé${top.length > 1 ? 's' : ''}`;
  const body = [
    'Bonjour,',
    '',
    intro,
    '',
    ...top.map(line),
    '',
    offer ? `C'est un sujet que nous traitons avec notre accompagnement « ${offer.title} »${offer.promise ? ` : ${offer.promise.charAt(0).toLowerCase()}${offer.promise.slice(1)}` : ''}.` : null,
    offer ? '' : null,
    closing,
    '',
    P.signature,
  ].filter((x) => x !== null).join('\n');
  return { subject, body, findings: top.map((f) => f.id), offer: offer ? offer.id : null };
}

// Ligne de classement pour un audit (lot ou unitaire)
function prospectOf(summary, profile, review) {
  const P = profile || load();
  // v0.37.21 : relecture avant envoi appliquée (constats écartés) quand elle existe
  const r = review ? require('./report').applyReview(buildReport(summary, P), review, P) : buildReport(summary, P);
  const sc = score(r.findings);
  return {
    domain: r.domain,
    cmp: r.cmp,
    valid: summary.valid !== false,
    score: sc.points, potential: sc.level, scoreRule: sc.rule,
    adsTools: r.adsTools,
    findings: r.findings.map((f) => { const g = REGISTRY[f.id] || {}; return { id: f.id, label: f.label, level: f.level, media: f.media, detail: f.detail, axis: g.axis || f.axis || null, proof: g.proof || 'observe', impact: g.impact || null, action: g.action || null }; }),
    target: computeTarget(r, summary), // v0.37.27 : parcours cible en 4 étapes
    top: topFindings(r).map((f) => f.label),
    offers: shownOffers(r.offers).map((o) => o.title), // v0.37.43 : les mêmes que dans le rapport, dans le même ordre
    overview: r.overview ? { families: r.overview.families, situations: r.overview.situations.map((x) => ({ id: x.id, label: x.label, seen: x.seen, active: x.tools.length > 0, text: situationTxt(x) })) } : null, // v0.37.47
    priorities: priorities(r.target, r.words),
    deadlines: r.deadlines || [], // v0.37.45 : jamais dans le mail
    email: emailFor(r, P),
  };
}

module.exports = { score, emailFor, prospectOf, topFindings, EMAIL_TXT };
