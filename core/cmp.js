// cmp.js — Détection CMP + actions accept/refuse
// Stratégie par ordre de fiabilité : 1) API JS de la CMP  2) bouton de la CMP choisi par son libellé
// 3) bouton de la CMP par sélecteur  4) fallback texte générique
// Le libellé du bouton cliqué est renvoyé (label) : il apparaît dans le journal et dans summary.json.

const CMPS = [
  {
    name: 'Didomi',
    detect: () => typeof window.Didomi !== 'undefined' || !!document.querySelector('#didomi-host'),
    api: {
      accept: () => window.Didomi.setUserAgreeToAll(),
      refuse: () => window.Didomi.setUserDisagreeToAll(),
    },
    buttons: {
      accept: ['#didomi-notice-agree-button'],
      refuse: ['#didomi-notice-disagree-button', '.didomi-continue-without-agreeing'],
    },
  },
  {
    name: 'OneTrust',
    detect: () => typeof window.OneTrust !== 'undefined' || !!document.querySelector('#onetrust-banner-sdk'),
    api: {
      accept: () => window.OneTrust.AllowAll(),
      refuse: () => window.OneTrust.RejectAll(),
    },
    buttons: {
      accept: ['#onetrust-accept-btn-handler'],
      refuse: ['#onetrust-reject-all-handler', '.ot-pc-refuse-all-handler'],
    },
  },
  {
    name: 'Usercentrics',
    detect: () => typeof window.UC_UI !== 'undefined' || !!document.querySelector('#usercentrics-root'),
    api: {
      accept: () => window.UC_UI.acceptAllConsents(),
      refuse: () => window.UC_UI.denyAllConsents(),
    },
    buttons: { accept: [], refuse: [] }, // Shadow DOM → API uniquement
  },
  {
    name: 'Cookiebot',
    detect: () => typeof window.Cookiebot !== 'undefined' || !!document.querySelector('#CybotCookiebotDialog'),
    api: {
      accept: () => window.Cookiebot.submitCustomConsent(true, true, true),
      refuse: () => window.Cookiebot.submitCustomConsent(false, false, false),
    },
    buttons: {
      accept: ['#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll', '#CybotCookiebotDialogBodyButtonAccept'],
      refuse: ['#CybotCookiebotDialogBodyButtonDecline'],
    },
  },
  {
    name: 'Axeptio',
    detect: () => typeof window.axeptioSDK !== 'undefined' || !!document.querySelector('#axeptio_overlay'),
    api: null,
    buttons: {
      accept: ['#axeptio_btn_acceptAll'],
      refuse: ['#axeptio_btn_dismiss', '.axeptio_btn_dismiss', '[class*="axeptio_btn_dismiss"]', '#axeptio_overlay :text-matches("continuer sans accepter", "i")'],
    },
  },
  {
    name: 'TrustCommander (Commander Act)',
    detect: () => !!(window.tC && window.tC.privacy) || !!document.querySelector('#popin_tc_privacy, #footer_tc_privacy'),
    api: null, // API tC.privacy variable selon version → on passe par les boutons
    // L'ordre des boutons numérotés (_2, _3…) dépend du paramétrage client : on choisit d'abord par le libellé
    // dans le bandeau, les numéros ne servent qu'en dernier recours (ex. generali.fr : _2 n'était pas « accepter »).
    scope: '#popin_tc_privacy, #footer_tc_privacy, #tc_privacy, [id^="popin_tc_privacy"], [id^="footer_tc_privacy"]',
    buttons: {
      accept: ['#popin_tc_privacy_button_2', '#footer_tc_privacy_button_2'],
      refuse: ['#popin_tc_privacy_button_3', '#footer_tc_privacy_button_3'],
    },
  },
  {
    name: 'Quantcast Choice',
    detect: () => !!document.querySelector('.qc-cmp2-container'),
    api: null,
    buttons: {
      accept: ['.qc-cmp2-summary-buttons button[mode="primary"]'],
      refuse: ['.qc-cmp2-summary-buttons button[mode="secondary"]'],
    },
  },
];

// Libellés de refus sans ambiguïté, cherchés en sous-chaîne (souvent un lien ou un texte avec flèche : "Continuer sans accepter →")
const REFUSE_LOOSE = /continuer sans accepter|tout refuser|refuser tout|je refuse|non merci|^\s*refuser\s*$|reject all|decline all|refuse all|continue without accepting|only necessary|necessary only/i;
// Acceptation en sous-chaîne, mais jamais un libellé de refus (« continuer sans accepter » contient « accepter »)
const ACCEPT_LOOSE = /tout accepter|accepter tout|accepter et (fermer|continuer)|j'accepte|^\s*accepter\s*$|ok pour moi|c'est ok|accept all|allow all|^\s*accept\s*$|i agree/i;
const NOT_A_CHOICE = /personnali|param[eè]tr|g[ée]rer|pr[ée]f[ée]rences|en savoir plus|configur|customi[sz]e|settings|manage/i;
const matchesChoice = (choice, txt) => {
  const t = String(txt || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 80 || NOT_A_CHOICE.test(t)) return false;
  return choice === 'accept' ? ACCEPT_LOOSE.test(t) && !REFUSE_LOOSE.test(t) : REFUSE_LOOSE.test(t);
};

// Fallback texte (FR + EN) si aucune CMP connue
const TEXT_FALLBACK = {
  accept: /^(tout accepter|accepter( et fermer)?|j'accepte|ok pour moi|c'est ok|accept all|accept|allow all|ok, j'accepte)$/i,
  refuse: /^(tout refuser|refuser|refuser tout|continuer sans accepter|je refuse|non merci|reject all|decline|deny all|refuse all|necessary only|only necessary)$/i,
};

async function detectCmp(page) {
  for (const cmp of CMPS) {
    try {
      const found = await page.evaluate(`(${cmp.detect.toString()})()`);
      if (found) return cmp;
    } catch (_) { /* ignore */ }
  }
  return null;
}

const labelOf = async (loc) => String((await loc.innerText({ timeout: 1000 }).catch(() => '')) || (await loc.getAttribute('aria-label').catch(() => '')) || '').replace(/\s+/g, ' ').trim().slice(0, 80);

// Bouton de la CMP choisi par son libellé, dans la zone du bandeau
async function clickByLabel(page, scope, choice) {
  const cands = page.locator(scope).locator('button, [role="button"], a, input[type="button"], input[type="submit"]');
  const n = Math.min(await cands.count().catch(() => 0), 40);
  for (let i = 0; i < n; i++) {
    const el = cands.nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const label = (await labelOf(el)) || String((await el.getAttribute('value').catch(() => '')) || '');
    if (!matchesChoice(choice, label)) continue;
    const id = await el.getAttribute('id').catch(() => null);
    await el.click({ timeout: 5000 });
    return { method: `button:${id ? `#${id}` : 'libellé'}`, label };
  }
  return null;
}

/**
 * Applique le choix de consentement.
 * @returns {Promise<{cmp: string|null, method: string|null, label?: string, ok: boolean}>}
 */
async function applyConsent(page, choice /* 'accept' | 'refuse' */) {
  const cmp = await detectCmp(page);

  if (cmp) {
    // 1) API
    if (cmp.api && cmp.api[choice]) {
      try {
        await page.evaluate(`(${cmp.api[choice].toString()})()`);
        return { cmp: cmp.name, method: 'api', ok: true };
      } catch (_) { /* on tente les boutons */ }
    }
    // 2) Bouton de la CMP reconnu par son libellé (ordre des boutons propre à chaque client)
    if (cmp.scope) {
      const r = await clickByLabel(page, cmp.scope, choice).catch(() => null);
      if (r) return { cmp: cmp.name, ...r, ok: true };
    }
    // 3) Boutons par sélecteur : on refuse un bouton dont le libellé dit le contraire du choix voulu
    for (const sel of cmp.buttons[choice]) {
      const btn = page.locator(sel).first();
      if (await btn.isVisible().catch(() => false)) {
        const label = await labelOf(btn);
        const other = choice === 'accept' ? 'refuse' : 'accept';
        if (label && (matchesChoice(other, label) || NOT_A_CHOICE.test(label))) continue;
        await btn.click({ timeout: 5000 });
        return { cmp: cmp.name, method: `button:${sel}`, label, ok: true };
      }
    }
  }

  // 4) Fallback texte (y compris dans les iframes CMP)
  for (const frame of page.frames()) {
    const candidates = [frame.getByRole('button', { name: TEXT_FALLBACK[choice] }).first()];
    if (choice === 'refuse') {
      // Refus : aussi les liens et textes cliquables, en sous-chaîne
      candidates.push(frame.getByRole('button', { name: REFUSE_LOOSE }).first(), frame.getByRole('link', { name: REFUSE_LOOSE }).first(), frame.getByText(REFUSE_LOOSE).first());
    }
    for (const btn of candidates) {
      if (await btn.isVisible().catch(() => false)) {
        const label = await labelOf(btn);
        await btn.click({ timeout: 5000 });
        return { cmp: cmp ? cmp.name : 'unknown', method: 'text-fallback', label, ok: true };
      }
    }
  }

  return { cmp: cmp ? cmp.name : null, method: null, ok: false };
}

/**
 * Bannière encore affichée ? (boutons connus de la CMP détectée ou bouton texte "accepter" visible)
 */
async function bannerVisible(page) {
  const cmp = await detectCmp(page);
  const sels = cmp ? [...cmp.buttons.accept, ...cmp.buttons.refuse] : [];
  for (const sel of sels) if (await page.locator(sel).first().isVisible().catch(() => false)) return true;
  for (const frame of page.frames()) {
    if (await frame.getByRole('button', { name: TEXT_FALLBACK.accept }).first().isVisible().catch(() => false)) return true;
  }
  return false;
}

/**
 * Attente d'un clic MANUEL de l'utilisateur (mode --headed).
 * v0.37.6 : la bannière doit avoir disparu ET le site doit avoir enregistré un choix (nouveau cookie ou nouvelle clé de stockage,
 * ou valeur modifiée d'un cookie de consentement). Avant : bannière non reconnue = « choix enregistré » au bout de 2 s, sans clic (Cofidis).
 */
const CONSENT_NAME = /consent|cookie|didomi|optanon|axeptio|tarteaucitron|cmp|privacy|gdpr|rgpd|choice|euconsent|tc_priv/i;
async function consentState(page) {
  const ck = await page.context().cookies().catch(() => []);
  const ls = await page.evaluate(() => { try { return Object.keys(localStorage).map((k) => [k, String(localStorage.getItem(k)).slice(0, 300)]); } catch (_) { return []; } }).catch(() => []);
  return new Map([...ck.map((c) => [`c:${c.name}`, c.value]), ...ls.map(([k, v]) => [`s:${k}`, v])]);
}
function choiceSaved(before, now) {
  for (const [k, v] of now) {
    if (!before.has(k)) return true; // nouveau cookie ou nouvelle clé de stockage
    if (CONSENT_NAME.test(k) && before.get(k) !== v) return true; // choix mis à jour dans un cookie de consentement existant
  }
  return false;
}
async function waitForManualConsent(page, timeoutMs = 120000) {
  const t0 = Date.now();
  const before = await consentState(page);
  let hiddenStreak = 0; let warned = false;
  while (Date.now() - t0 < timeoutMs) {
    await new Promise((r) => setTimeout(r, 1000));
    hiddenStreak = (await bannerVisible(page)) ? 0 : hiddenStreak + 1;
    if (hiddenStreak < 2) continue;
    if (choiceSaved(before, await consentState(page))) return true;
    if (!warned && hiddenStreak >= 8) { warned = true; console.log('  👉 Aucun choix enregistré par le site pour l\'instant : clique sur le bouton du bandeau lui-même (pas sur la croix ni à côté), en attendant que le bandeau soit complètement affiché'); }
  }
  return false;
}

module.exports = { detectCmp, applyConsent, bannerVisible, waitForManualConsent, matchesChoice, choiceSaved };
