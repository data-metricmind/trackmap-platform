// reference.js — Plan de marquage existant du client (Excel / CSV) : lecture et écarts avec ce que le site envoie
// Lecture tolérante : on cherche dans chaque onglet une colonne « Event » (ou équivalent), et à défaut
// les events écrits dans le code des pushes (event: "xxx"). Aucune IA : chaque event lu est traçable (onglet, ligne).
const ExcelJS = require('exceljs');
const { SYNONYMS, norm } = require('./equivalence');

const EVENT_HEAD = /^(events?|[ée]v[ée]nements?|event ?name|nom (de l'?)?(event|[ée]v[ée]nement)|event datalayer|event dl|[ée]v[ée]nement (ga4|datalayer)|ga4 event|event ga4|event_name)$/i;
const PARAM_HEAD = /^(<?variables?>?|param[eè]tres?|parameters?|params|variables datalayer|dimensions?)$/i;
const TRIGGER_HEAD = /^(trigger|d[ée]clencheur|description|quand|context(e)?)$/i;
const EVENT_RX = /^[A-Za-z][\w.:-]{1,60}$/;
const CODE_EVENT_RX = /['"]?event['"]?\s*:\s*['"]([A-Za-z][\w.:-]{1,60})['"]/g;
// Variables du dataLayer (page.template, user.id, event_info.x…) et objets racine : pas des events
const NOISE = /^(gtm\.|undefined$|null$|n\/a$|na$|tbd$|events?$|page$|user$|ecommerce$|event_info$|items?$)|\./i;

const cellText = (v) => {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.text) return typeof v.text === 'string' ? v.text : cellText(v.text);
    if (v.result !== undefined) return String(v.result);
    if (v.formula) return '';
  }
  return String(v);
};

function rowsFromCsv(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = (lines[0] || '').split(';').length >= (lines[0] || '').split(',').length ? ';' : ',';
  return lines.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim()));
}

// Extrait les events d'une grille (lignes de cellules texte)
function eventsFromGrid(rows, sheet) {
  const out = [];
  let head = null;
  rows.forEach((cells, i) => {
    const hi = cells.findIndex((c) => EVENT_HEAD.test(String(c || '').trim()));
    if (hi >= 0 && (!head || i > head.row)) {
      head = { row: i, ev: hi, params: cells.findIndex((c) => PARAM_HEAD.test(String(c || '').trim())), trig: cells.findIndex((c) => TRIGGER_HEAD.test(String(c || '').trim())) };
      return;
    }
    if (head && i > head.row) {
      const name = String(cells[head.ev] || '').trim();
      if (EVENT_RX.test(name) && !NOISE.test(name)) {
        out.push({ name, sheet, row: i + 1, params: head.params >= 0 ? String(cells[head.params] || '').split(/[\n,;]+/).map((x) => x.trim()).filter((x) => /^[\w.[\]<>-]{2,60}$/.test(x)).slice(0, 30) : [], trigger: head.trig >= 0 ? String(cells[head.trig] || '').slice(0, 160) : '' });
      }
    }
    // Events écrits dans le code des pushes (plans sans colonne Event exploitable)
    cells.forEach((c) => { const t = String(c || ''); if (t.length > 20 && /push\s*\(|event['"]?\s*:/.test(t)) { let m; CODE_EVENT_RX.lastIndex = 0; while ((m = CODE_EVENT_RX.exec(t))) if (!NOISE.test(m[1])) out.push({ name: m[1], sheet, row: i + 1, params: [], trigger: '', fromCode: true }); } });
  });
  return out;
}

async function parseReference(filename, buffer) {
  let events = [];
  if (/\.csv$|\.txt$/i.test(filename)) events = eventsFromGrid(rowsFromCsv(buffer.toString('utf8')), 'CSV');
  else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    wb.eachSheet((ws) => {
      const rows = [];
      ws.eachRow({ includeEmpty: true }, (r) => { rows.push((r.values || []).slice(1).map(cellText)); });
      events.push(...eventsFromGrid(rows, ws.name));
    });
  }
  // Fusion par nom (un event peut apparaître sur plusieurs lignes / onglets)
  const by = new Map();
  for (const e of events) {
    const k = e.name;
    const cur = by.get(k) || { name: k, sheets: new Set(), rows: [], params: new Set(), trigger: '', fromCode: true };
    cur.sheets.add(e.sheet); cur.rows.push(`${e.sheet}!${e.row}`); e.params.forEach((p) => cur.params.add(p));
    if (!cur.trigger && e.trigger) cur.trigger = e.trigger;
    if (!e.fromCode) cur.fromCode = false;
    by.set(k, cur);
  }
  const list = [...by.values()].map((e) => ({ name: e.name, sheets: [...e.sheets], rows: e.rows.slice(0, 5), params: [...e.params], trigger: e.trigger, fromCode: e.fromCode }));
  return { filename, importedAt: new Date().toISOString(), events: list };
}

// Écarts entre le plan du client et ce qu'on a trouvé sur le site
function compareReference(plan) {
  const ref = plan.reference;
  if (!ref) return null;
  const ex = plan.existing || {};
  const siteNames = new Set([
    ...((ex.dataLayer || {}).events || []),
    ...Object.values(ex.gtm || {}).flatMap((g) => [...(g.ga4Events || []), ...(g.triggerEventCandidates || [])]),
    ...((ex.siteSpecific || []).map((x) => x.name)),
    ...(plan.events || []).flatMap((e) => (e.existing && e.existing.match !== 'none' ? [e.existing.name, ...(e.existing.foundAs || [])] : [])).filter(Boolean),
    ...(ex.commanderAct ? ex.commanderAct.events : []),
    ...(ex.acdl ? ex.acdl.events : []),
  ].filter((n) => n && EVENT_RX.test(n) && !NOISE.test(n) && !/^(consent|didomi|axeptio|onetrust)/i.test(n)));
  const sent = new Set(Object.keys((plan.observedHits || {}).ga4 || {}));
  const byNorm = new Map([...siteNames].map((n) => [norm(n), n]));
  const canonOf = (n) => Object.keys(SYNONYMS).find((k) => k === n || SYNONYMS[k].test(norm(n)));

  const found = []; const renamed = []; const missing = [];
  const matchedSite = new Set();
  for (const r of ref.events) {
    if (siteNames.has(r.name)) { found.push({ ...r, site: r.name, sent: sent.has(r.name) }); matchedSite.add(r.name); continue; }
    const n = byNorm.get(norm(r.name));
    if (n) { renamed.push({ ...r, site: n, why: 'même nom, écriture différente', sent: sent.has(n) }); matchedSite.add(n); continue; }
    const canon = canonOf(r.name);
    const syn = canon && [...siteNames].find((s) => !matchedSite.has(s) && (s === canon || (SYNONYMS[canon] && SYNONYMS[canon].test(norm(s)))));
    if (syn) { renamed.push({ ...r, site: syn, why: `même besoin (${canon})`, sent: sent.has(syn) }); matchedSite.add(syn); continue; }
    missing.push(r);
  }
  const refNorm = new Set(ref.events.map((e) => norm(e.name)));
  const unplanned = [...siteNames].filter((n) => !matchedSite.has(n) && !refNorm.has(norm(n))).map((n) => ({ name: n, sent: sent.has(n) }));
  // Events recommandés couverts par le plan du client (nom exact ou synonyme : page_loaded → page_view)
  const coversRecommended = [...new Set(ref.events.map((r) => canonOf(r.name)).filter(Boolean))];
  return { filename: ref.filename, importedAt: ref.importedAt, total: ref.events.length, found, renamed, missing, unplanned, coversRecommended };
}

module.exports = { parseReference, compareReference, eventsFromGrid };
