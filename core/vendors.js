// ═══════════════════════════════════════════════════════
// vendors.js — Metricmind Audit Plugin v2.1
// Mapping exhaustif domaine → outil
// Deux couches : user rules (priorité) + base statique
// ═══════════════════════════════════════════════════════

const VENDOR_MAP = [

  // ─── Ajouts TrackMap (retour test macif.fr) — placés en tête : priorité sur les motifs génériques ───
  { patterns: ["fls.doubleclick.net","ad.doubleclick.net/activity","/activityi;","/activity;"], tool:"Floodlight (Campaign Manager)", category:"Ads", label:"DC" },
  { patterns: ["/events?cee="], tool:"Meta Conversions API Gateway", category:"Ads", label:"CAPIG" },
  { patterns: ["zetaglobal.net","zetaglobal.com","rezync.com","lightboxcdn.com","digioh.com"], tool:"Zeta Global", category:"CRM/Email", label:"ZETA" },
  { patterns: ["wizaly","esvid="], tool:"Wizaly (attribution)", category:"Analytics", label:"WZ" },
  { patterns: ["ruxitagentjs","bf.dynatrace.com","dynatrace.com"], tool:"Dynatrace RUM", category:"Technique", label:"DT" },
  // ─── Ajouts retour nausicaa.fr ───
  { patterns: ["creativecdn.com","rtbhouse.com"], tool:"RTB House", category:"Ads", label:"RTB" },
  { patterns: ["sojern.com"], tool:"Sojern", category:"Ads", label:"SOJ" },
  { patterns: ["teads.tv","teads.com"], tool:"Teads", category:"Ads", label:"TEADS" },
  { patterns: ["metaffiliation.com","effiliation.com"], tool:"Effiliation (affiliation)", category:"Ads", label:"EFF" },
  { patterns: ["c.bing.com"], tool:"Microsoft Ads (UET)", category:"Ads", label:"UET" },
  { patterns: ["webyn.ai"], tool:"Webyn (optimisation IA)", category:"CRO", label:"WEBYN" },
  { patterns: ["/event?s=","idclient="], tool:"Piano Analytics", category:"Analytics", label:"PA" },

  // ─── Résolution d'identité (v0.37.45) : transforment un e-mail en identifiant publicitaire. « .ad.gt/ » et non « ad.gt » : load.gtm.site.com contient « ad.gt » ───
  { patterns: ["rlcdn.com","pippio.com"], tool:"LiveRamp", category:"Ads", label:"LR" },
  { patterns: ["id5-sync.com"], tool:"ID5", category:"Ads", label:"ID5" },
  { patterns: [".ad.gt/"], tool:"Audigent", category:"Ads", label:"AUD" },
  { patterns: ["uidapi.com"], tool:"Unified ID 2.0", category:"Ads", label:"UID2" },
  { patterns: ["permutive.com","permutive.app"], tool:"Permutive", category:"Ads", label:"PERM" },

  // ─── CMP ────────────────────────────────────────────────────────────────────
  { patterns: ["commanders1.com","privacy.commander1.com","trustcommander.net","commander1.com"], tool:"Commanders Act", category:"CMP", label:"CA" },
  { patterns: ["/cdp/events","/cdp/","/data/dms","cdn.tagcommander.com"], tool:"Commanders Act CDP", category:"Analytics", label:"CA" },
  { patterns: ["cookielaw.org","onetrust.com","cookiepro.com","cookie-cdn.cookiepro.com","optanon.blob.core.windows.net"], tool:"OneTrust", category:"CMP", label:"OT" },
  { patterns: ["didomi.io","sdk.privacy-center.org","privacy-center.org","notice.didomi.io"], tool:"Didomi", category:"CMP", label:"DI" },
  { patterns: ["axept.io","axeptio.eu","static.axept.io"], tool:"Axeptio", category:"CMP", label:"AX" },
  { patterns: ["cookiebot.com","consentframework.com"], tool:"Cookiebot", category:"CMP", label:"CB" },
  { patterns: ["usercentrics.eu","app.usercentrics.eu","privacy-proxy.usercentrics.eu"], tool:"Usercentrics", category:"CMP", label:"UC" },
  { patterns: ["tarteaucitron.io","tarteaucitron.js"], tool:"Tarteaucitron", category:"CMP", label:"TAC" },
  { patterns: ["cookieyes.com","cdn-cookieyes.com"], tool:"CookieYes", category:"CMP", label:"CY" },
  { patterns: ["complianz.io","cookie-cdn.complianz.io"], tool:"Complianz", category:"CMP", label:"CPZ" },
  { patterns: ["quantcast.mgr.consensu.org","quantcast.com/privacy"], tool:"Quantcast CMP", category:"CMP", label:"QC" },
  { patterns: ["iubenda.com"], tool:"Iubenda", category:"CMP", label:"IUB" },
  { patterns: ["app.termly.io","termly.io"], tool:"Termly", category:"CMP", label:"TRM" },
  { patterns: ["osano.com"], tool:"Osano", category:"CMP", label:"OSN" },
  { patterns: ["global.ketchcdn.com","ketch.com"], tool:"Ketch", category:"CMP", label:"KTC" },
  { patterns: ["consent.trustarc.com","trustarc.com"], tool:"TrustArc", category:"CMP", label:"TA" },
  { patterns: ["borlabs-cookie"], tool:"Borlabs Cookie", category:"CMP", label:"BOR" },
  { patterns: ["cmp.inmobi.com","inmobicrm.com"], tool:"InMobi CMP", category:"CMP", label:"IMC" },
  { patterns: ["cookieinformation.com"], tool:"Cookie Information", category:"CMP", label:"CI" },
  { patterns: ["cookiescript.info","cdn.cookie-script.com"], tool:"CookieScript", category:"CMP", label:"CS" },
  { patterns: ["secure.privacy"], tool:"Secure Privacy", category:"CMP", label:"SP" },

  // ─── TMS ────────────────────────────────────────────────────────────────────
  { patterns: ["googletagmanager.com"], tool:"GTM", category:"TMS", label:"GTM" },
  { patterns: ["adobedtm.com","assets.adobedtm.com"], tool:"Adobe Launch", category:"TMS", label:"Launch" },
  { patterns: ["tiqcdn.com","tags.tiqcdn.com"], tool:"Tealium iQ", category:"TMS", label:"TIQ" },
  { patterns: ["tagcommander.com/js/","tc.js","tc_vars","tC."], tool:"Commanders Act TMS", category:"TMS", label:"CA" },
  { patterns: ["ppms.eu","piwik.pro/tag-manager"], tool:"Piwik PRO TMS", category:"TMS", label:"PPRO" },
  { patterns: ["nexus.ensighten.com","ensighten.com/bootstrap"], tool:"Ensighten", category:"TMS", label:"ENS" },
  { patterns: ["signal.co","s.co/beacon"], tool:"Signal TMS", category:"TMS", label:"SIG" },
  { patterns: ["eulerian.net","kwo.eulerian.net"], tool:"Eulerian TMS", category:"TMS", label:"EUL" },
  { patterns: ["kwo.eulerian.net/col"], tool:"Eulerian Analytics", category:"Analytics", label:"EUL" },
  { patterns: ["tag.aticdn.net"], tool:"Piano TMS", category:"TMS", label:"PNO" },
  { patterns: ["matomo.org/tag-manager","matomo.js"], tool:"Matomo TMS", category:"TMS", label:"MTM" },

  // ─── ANALYTICS ──────────────────────────────────────────────────────────────
  // v0.37.14 : mountain.com = MNTN (publicité TV connectée et reciblage), plus rangé dans GA4
  { patterns: ["mountain.com","mntn.com"], tool:"MNTN", category:"Ads", label:"MNTN" },
  { patterns: ["google-analytics.com","analytics.google.com"], tool:"GA4", category:"Analytics", label:"GA4" },
  { patterns: ["/g/collect","gtag/js","gtm/destination"], tool:"GA4 (proxy)", category:"Analytics", label:"GA4" },
  { patterns: ["omtrdc.net","sc.omtrdc.net","2o7.net","adobedc.net"], tool:"Adobe Analytics", category:"Analytics", label:"AA" },
  { patterns: ["pa-cd.com","piano.io","api.atinternet.io","ati-host.net","aticdn.net","pdatacloud.com","xiti.com","at-internet.com","atinternet-solutions.com","log.xiti.com","piano-analytics.com","/hit.ati"], tool:"Piano Analytics", category:"Analytics", label:"PA" },
  { patterns: ["ppms.eu/ppms.php","piwik.pro/ppms"], tool:"Piwik PRO Analytics", category:"Analytics", label:"PPRO" },
  { patterns: ["matomo.org","piwik.php"], tool:"Matomo", category:"Analytics", label:"MTM" },
  { patterns: ["heap.io","heapanalytics.com"], tool:"Heap", category:"Analytics", label:"HEAP" },
  { patterns: ["mixpanel.com"], tool:"Mixpanel", category:"Analytics", label:"MIX" },
  { patterns: ["amplitude.com"], tool:"Amplitude", category:"Analytics", label:"AMP" },
  { patterns: ["segment.io","segment.com","cdn.segment.com"], tool:"Segment", category:"Analytics", label:"SEG" },
  { patterns: ["quantserve.com"], tool:"Quantcast Measure", category:"Analytics", label:"QM" },
  { patterns: ["parsely.com","pixel.parsely.com"], tool:"Parsely", category:"Analytics", label:"PRS" },

  // ─── ADS ────────────────────────────────────────────────────────────────────
  { patterns: ["doubleclick.net","googleadservices.com","googlesyndication.com"], tool:"Google Ads", category:"Ads", label:"GAds" },
  { patterns: ["bat.bing.com","clarity.ms/bat"], tool:"Bing Ads", category:"Ads", label:"BING" },
  { patterns: ["facebook.net","facebook.com/tr","connect.facebook.net"], tool:"Meta Ads", category:"Ads", label:"META" },
  { patterns: ["snapchat.com/tr","tr.snapchat.com","tr-shadow.snapchat.com","sc-static.net"], tool:"Snapchat Ads", category:"Ads", label:"SNAP" },
  { patterns: ["pinterest.com/ct","ct.pinterest.com","pinimg.com/ct"], tool:"Pinterest Ads", category:"Ads", label:"PIN" },
  { patterns: ["ads.tiktok.com","analytics.tiktok.com"], tool:"TikTok Ads", category:"Ads", label:"TT" },
  { patterns: ["criteo.com","criteo.net","rtax.criteo.com"], tool:"Criteo", category:"Ads", label:"CRT" },
  { patterns: ["thetradedesk.com","adsrvr.org","insight.adsrvr.org"], tool:"The Trade Desk", category:"Ads", label:"TTD" },
  { patterns: ["adform.net","c1.adform.net"], tool:"Adform", category:"Ads", label:"ADF" },
  { patterns: ["demdex.net","dpm.demdex.net"], tool:"Adobe Audience Manager", category:"Ads", label:"AAM" },
  { patterns: ["agkn.com","aa.agkn.com"], tool:"Neustar/Aggregate Knowledge", category:"Ads", label:"AGK" },
  { patterns: ["s.yimg.com","yahoo.com/beacon"], tool:"Yahoo Ads", category:"Ads", label:"YAH" },
  { patterns: ["dis.criteo.com","gum.criteo.com"], tool:"Criteo", category:"Ads", label:"CRT" },
  { patterns: ["zemanta.com"], tool:"Zemanta", category:"Ads", label:"ZEM" },
  { patterns: ["beyable.com"], tool:"BeYable", category:"Ads", label:"BY" },
  { patterns: ["linkedin.com/px","px.ads.linkedin.com","licdn.com/li"], tool:"LinkedIn Ads", category:"Ads", label:"LI" },
  { patterns: ["static.ads-twitter.com","ads-twitter.com"], tool:"X (Twitter) Ads", category:"Ads", label:"TW" },
  { patterns: ["adservice.google.com"], tool:"Google Ads", category:"Ads", label:"GAds" },
  { patterns: ["amazon-adsystem.com","assoc-amazon.com"], tool:"Amazon Ads", category:"Ads", label:"AMZ" },
  { patterns: ["adnxs.com","appnexus.com"], tool:"Xandr", category:"Ads", label:"XDR" },
  { patterns: ["smartadserver.com","sascdn.com"], tool:"Smart AdServer", category:"Ads", label:"SAS" },
  { patterns: ["pubmatic.com"], tool:"PubMatic", category:"Ads", label:"PBM" },
  { patterns: ["rubiconproject.com","rubicon.com"], tool:"Magnite", category:"Ads", label:"MGN" },
  { patterns: ["outbrain.com"], tool:"Outbrain", category:"Ads", label:"OB" },
  { patterns: ["taboola.com"], tool:"Taboola", category:"Ads", label:"TAB" },
  { patterns: ["dwin1.com","dwin2.com","awin1.com","zenaps.com"], tool:"Awin (affiliation)", category:"Ads", label:"AWIN" },
  { patterns: ["tradelab.fr"], tool:"Tradelab", category:"Ads", label:"TDL" },

  // ─── CRM / EMAIL ────────────────────────────────────────────────────────────
  { patterns: ["klaviyo.com","klaviyocdn.com","static.klaviyo.com"], tool:"Klaviyo", category:"CRM/Email", label:"KL" },
  { patterns: ["omnisnippet1.com","omnisnippet.com","omnisend.com","soundestlink.com"], tool:"Omnisend", category:"CRM/Email", label:"OMN" },
  { patterns: ["spawapp.addingwell.com","addingwell.com"], tool:"Addingwell (sGTM)", category:"TMS", label:"AW" },
  { patterns: ["play.gotolstoy.com","gotolstoy.com","cf-apilb.gotolstoy.com","widget.gotolstoy.com"], tool:"GoTolstoy", category:"CRO", label:"TLST" },
  { patterns: ["nowdialogue.com","nowdialogue"], tool:"NowDialogue", category:"CRM/Email", label:"ND" },
  { patterns: ["loyaltylion.com","loyaltylion.net"], tool:"LoyaltyLion", category:"CRM/Email", label:"LL" },
  { patterns: ["yotpo.com","yotpoapi.com"], tool:"Yotpo", category:"CRM/Email", label:"YTP" },
  { patterns: ["mailchimp.com","list-manage.com","mcjs.instrumented.us"], tool:"Mailchimp", category:"CRM/Email", label:"MC" },
  { patterns: ["braze.com","appboy.com","iad.anm.co"], tool:"Braze", category:"CRM/Email", label:"BRZ" },
  { patterns: ["emarsys.com","scarabresearch.com"], tool:"Emarsys", category:"CRM/Email", label:"EM" },
  { patterns: ["nosto.com","api.nosto.com"], tool:"Nosto", category:"CRM/Email", label:"NST" },
  { patterns: ["salesforce.com/beacon","salesforceiq.com"], tool:"Salesforce Marketing", category:"CRM/Email", label:"SF" },
  { patterns: ["hubspot.com","hs-analytics.net","hs-scripts.com"], tool:"HubSpot", category:"CRM/Email", label:"HS" },
  { patterns: ["activecampaign.com"], tool:"ActiveCampaign", category:"CRM/Email", label:"AC" },
  { patterns: ["sendgrid.net"], tool:"SendGrid", category:"CRM/Email", label:"SG" },
  { patterns: ["trustedshops.com"], tool:"Trusted Shops", category:"CRM/Email", label:"TS" },
  { patterns: ["reviews.io"], tool:"Reviews.io", category:"CRM/Email", label:"RV" },
  { patterns: ["stamped.io"], tool:"Stamped", category:"CRM/Email", label:"STM" },
  { patterns: ["youstice.com"], tool:"Youstice", category:"CRM/Email", label:"YS" },
  { patterns: ["cm360.fr","cm360.com","mailing.cm360"], tool:"CM360", category:"CRM/Email", label:"CM" },
  { patterns: ["selligent.com"], tool:"Selligent", category:"CRM/Email", label:"SLG" },
  { patterns: ["oracle.com/eloqua","eloqua.com"], tool:"Oracle Eloqua", category:"CRM/Email", label:"ELQ" },

  // ─── CRO / HEATMAP ──────────────────────────────────────────────────────────
  { patterns: ["contentsquare.net","contentsquare.com"], tool:"ContentSquare", category:"CRO", label:"CS" },
  { patterns: ["hotjar.com","hotjar.io","script.hotjar.com","static.hotjar.com"], tool:"Hotjar", category:"CRO", label:"HJ" },
  { patterns: ["clarity.ms","scripts.clarity.ms","a.clarity.ms"], tool:"MS Clarity", category:"CRO", label:"CLR" },
  { patterns: ["kameleoon.com","kameleoon.eu"], tool:"Kameleoon", category:"CRO", label:"KAM" },
  { patterns: ["abtasty.com"], tool:"AB Tasty", category:"CRO", label:"ABT" },
  { patterns: ["optimizely.com","cdn.optimizely.com","logx.optimizely.com"], tool:"Optimizely", category:"CRO", label:"OPT" },
  { patterns: ["vwo.com","visualwebsiteoptimizer.com"], tool:"VWO", category:"CRO", label:"VWO" },
  { patterns: ["mouseflow.com"], tool:"Mouseflow", category:"CRO", label:"MF" },
  { patterns: ["fullstory.com","rs.fullstory.com"], tool:"FullStory", category:"CRO", label:"FS" },
  { patterns: ["crazyegg.com"], tool:"Crazy Egg", category:"CRO", label:"CE" },
  { patterns: ["luckyorange.com"], tool:"Lucky Orange", category:"CRO", label:"LO" },
  { patterns: ["inspectlet.com"], tool:"Inspectlet", category:"CRO", label:"INS" },

  // ─── PERSONALISATION ────────────────────────────────────────────────────────
  { patterns: ["tt.omtrdc.net","mbox","adobe.com/target"], tool:"Adobe Target", category:"Personalisation", label:"AT" },
  { patterns: ["target.googleplex.com","optimize.google.com"], tool:"Google Optimize", category:"Personalisation", label:"GO" },
  { patterns: ["dynamic.yield.com","dynamicyield.com"], tool:"Dynamic Yield", category:"Personalisation", label:"DY" },
  { patterns: ["monetate.net","monetate.com"], tool:"Monetate", category:"Personalisation", label:"MON" },
  { patterns: ["qubit.com","goqubit.com"], tool:"Qubit", category:"Personalisation", label:"QB" },

  // ─── FINGERPRINT / SÉCURITÉ ─────────────────────────────────────────────────
  { patterns: ["threatmetrix.com","h.online-metrix.net","iesnare.com","mpsnare.iesnare.com"], tool:"ThreatMetrix", category:"Fingerprint", label:"TMX" },
  { patterns: ["datadome.co","ddg-fingerprint"], tool:"DataDome", category:"Security", label:"DD" },
  { patterns: ["perimeterx.com","px-cloud.net"], tool:"PerimeterX", category:"Security", label:"PX" },
  { patterns: ["recaptcha.net","recaptcha.google.com"], tool:"reCAPTCHA", category:"Security", label:"RCP" },
  { patterns: ["cloudflare.com/cdn-cgi","cloudflareinsights.com"], tool:"Cloudflare", category:"Infrastructure", label:"CF" },

  // ─── CHAT / SUPPORT ─────────────────────────────────────────────────────────
  { patterns: ["tawk.to"], tool:"Tawk.to", category:"Chat", label:"TK" },
  { patterns: ["intercom.io","intercomcdn.com","widget.intercom.io"], tool:"Intercom", category:"Chat", label:"IC" },
  { patterns: ["zendesk.com","zdassets.com"], tool:"Zendesk", category:"Chat", label:"ZD" },
  { patterns: ["livechat.com","livechatinc.com"], tool:"LiveChat", category:"Chat", label:"LC" },
  { patterns: ["crisp.chat","client.crisp.chat"], tool:"Crisp", category:"Chat", label:"CRP" },
  { patterns: ["drift.com","js.driftt.com"], tool:"Drift", category:"Chat", label:"DFT" },
];

// ─── CMS DETECTION ──────────────────────────────────────────────────────────
const CMS_PATTERNS = [
  { patterns: ["cdn.shopify.com","shopifycdn.com","monorail-edge.shopifysvc.com","shopifysvc.com","shopify.com/s/files"], cms:"Shopify" },
  { patterns: ["wp-content/","wp-includes/","wp-json/","wp-admin/"], cms:"WordPress" },
  { patterns: ["cdn.prestashop.com","prestashop","modules/ps_","themes/classic/"], cms:"PrestaShop" },
  { patterns: ["magento","mage/","mage-js/"], cms:"Magento" },
  { patterns: ["wixstatic.com","wix.com/_api"], cms:"Wix" },
  { patterns: ["squarespace.com","static.squarespace.com","sqspcdn.com"], cms:"Squarespace" },
  { patterns: ["webflow.com","webflow.io","assets.website-files.com"], cms:"Webflow" },
  { patterns: ["salesforce.com/resource","demandware.net","demandware.edgesuite.net"], cms:"Salesforce Commerce" },
  { patterns: ["drupal.org","drupal.js","sites/default/files"], cms:"Drupal" },
  { patterns: ["cdn.shoptet.cz","shoptet.cz"], cms:"Shoptet" },
];

// ─── CMP TIMING DETECTION PATTERNS ──────────────────────────────────────────
const CMP_DOMAIN_PATTERNS = [
  "commanders1.com","privacy.commander1.com","commander1.com","trustcommander.net",
  "cookielaw.org","onetrust.com","cookiepro.com","cookie-cdn.cookiepro.com",
  "didomi.io","sdk.privacy-center.org","privacy-center.org",
  "axept.io","axeptio.eu",
  "cookiebot.com","consentframework.com",
  "usercentrics.eu","app.usercentrics.eu",
  "tarteaucitron.io",
  "cookieyes.com","cdn-cookieyes.com",
  "complianz.io",
  "quantcast.mgr.consensu.org",
  "iubenda.com",
  "app.termly.io",
  "osano.com",
  "global.ketchcdn.com","ketch.com",
  "consent.trustarc.com",
  "cookieinformation.com",
  "cookiescript.info",
];

const DISPLAY_CATEGORIES = ["CMP","TMS","Analytics","CRM/Email","Ads","CRO","Fingerprint","Personalisation","Chat","Security"];

const NOISE_PATTERNS = [
  "shopifycdn.com","shopifysvc.com","cdn.shopify","googleapis.com","gstatic.com",
  "typekit.net","fonts.","cloudfront.net","amazonaws.com","eight-cdn","nfcube.com",
  "plyr.io","unpkg.com","ajax.googleapis","otlp-http","jsdelivr.net","bootstrapcdn.com",
  "cdnjs.cloudflare","unpkg.com","fastly.net","akamai","edgekey.net","edgesuite.net",
];

// Google Consent Mode signals — treat as CMP timing reference
const CM_SIGNAL_PATTERNS = ["google.com/ccm/collect", "googletagmanager.com/gtm.js", "googletagmanager.com/gtag"];

function isCMPUrl(url) {
  const lower = url.toLowerCase();
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    const host = parsed.hostname.toLowerCase();

    // Exclure les containers TMS de Commanders Act (tagcommander.com/SITEID/tc_*.js)
    // Ce sont des TMS containers, pas des CMP — ils tirent trop tôt et faussent cmpFirstSeen
    if (host.includes("tagcommander.com") &&
        (/\/\d+\/tc_/.test(path) || path.includes("/measure/") || path.includes("/dms") || path.includes("/engage"))) {
      return false;
    }

    // Détecter les endpoints CMP réels de Commanders Act (Trust Commander)
    if (host.includes("trustcommander.net")) return true;
    if (host.includes("privacy.commander1.com")) return true;
    if (path.includes("/trust/privacy") || path.includes("/privacy-consent")) return true;

    // Match global sur les domaines CMP connus
    if (CMP_DOMAIN_PATTERNS.some(p => lower.includes(p))) return true;

    // Keywords CMP dans le hostname ou path
    const cmpHostKeywords = ["onetrust","cookiepro","didomi","axeptio","cookiebot",
      "tarteaucitron","cookieyes","usercentrics","cookieinformation","complianz",
      "cookiescript","privacy-center","trustcommander"];
    if (cmpHostKeywords.some(k => host.includes(k) || path.includes(k))) return true;
  } catch {}
  return false;
}

function detectCMS(requests) {
  for (const req of requests) {
    const url = (req.url || "").toLowerCase();
    for (const entry of CMS_PATTERNS) {
      if (entry.patterns.some(p => url.includes(p))) return entry.cms;
    }
  }
  return null;
}

// ─── EXEMPLES DE VENDORS PAR CATÉGORIE (messages "non détecté" nuancés) ──────
function vendorExamples(category, n = 6) {
  if (typeof VENDOR_MAP === "undefined") return { count: 0, examples: [] };
  const names = [...new Set(VENDOR_MAP.filter(v => v.category === category).map(v => v.tool))];
  return { count: names.length, examples: names.slice(0, n) };
}

// ─── EXTRACTION D'ID PAR OUTIL (GTM-XXX, G-XXX, site ID CMP...) ──────────────
// Best-effort : couvre les cas les plus fréquents et les plus utiles pour un
// rapport client (GTM, GA4, OneTrust). Retourne null si pattern inconnu —
// pas d'extraction hasardeuse qui pourrait afficher une fausse info.
function extractToolId(toolName, url) {
  try {
    const u = new URL(url);
    const qs = u.searchParams;
    switch (toolName) {
      case "GTM":
      case "Google Tag Manager": {
        const id = qs.get("id");
        return id && /^GTM-/i.test(id) ? id : null;
      }
      case "GA4":
      case "GA4 (proxy)": {
        const tid = qs.get("tid");
        if (tid && /^G-/i.test(tid)) return tid;
        const id = qs.get("id");
        return id && /^G-/i.test(id) ? id : null;
      }
      case "OneTrust":
        return qs.get("did") || null;
      case "Didomi": {
        // Didomi expose souvent l'ID de notice dans le path (/notice/ID) ou en param
        const m = u.pathname.match(/\/notice\/([a-zA-Z0-9]+)/);
        return m ? m[1] : (qs.get("notice_id") || null);
      }
      default:
        return null;
    }
  } catch { return null; }
}

// Outils de résolution d'identité, bloqués par Safari 27 (WebKit, 19/10/2026 ; domaines relevés par des tests publiés, liste non publiée par Apple)
const IDENTITY_TOOLS = ['LiveRamp', 'ID5', 'Audigent', 'Unified ID 2.0', 'Permutive'];

function resolveVendor(url, userRules = []) {
  let hostname = "", pathname = "", search = "";
  try {
    const parsed = new URL(url);
    hostname = parsed.hostname.toLowerCase();
    pathname = parsed.pathname.toLowerCase();
    search = parsed.search.toLowerCase();
  } catch { hostname = url.toLowerCase(); }

  const fullUrl = hostname + pathname + search;

  // Couche 1 — user rules (priorité haute)
  for (const rule of userRules) {
    const p = (rule.pattern || "").toLowerCase();
    if (fullUrl.includes(p)) {
      return { tool: rule.tool, category: rule.category || "Inconnu", label: rule.label || rule.tool.slice(0,4), source: "user" };
    }
  }

  // Couche 2 — base statique
  for (const vendor of VENDOR_MAP) {
    const match = vendor.patterns.some(p => {
      if (p.startsWith("/") || p.includes("?") || p.includes("=")) return fullUrl.includes(p);
      return hostname.includes(p) || fullUrl.includes(p);
    });
    if (match) return { tool: vendor.tool, category: vendor.category, label: vendor.label, source: "static" };
  }

  return { tool: hostname, category: "Inconnu", label: "?", source: "fallback" };
}

// ─── ADVANCED SETUP DETECTION ───────────────────────────────────────────────
const COLLECT_PATHS = ["/g/collect","/collect","/mp/collect","/b/ss/","/beacon","/ppms.php","/piwik.php","/matomo.php","/cdp/events","/hit.xiti","/data/dms"];
const TMS_FILE_PATTERNS = ["gtm.js","gtag/js","utag.js","utag.sync.js","tagcommander.js","tc.js","launch-EN","satellite.js","bootstrap.js"];
const KNOWN_TMS_DOMAINS = ["googletagmanager.com","tiqcdn.com","tagcommander.com","commanders1.com","adobedtm.com","ppms.eu","ensighten.com"];
const KNOWN_ANALYTICS_DOMAINS = ["google-analytics.com","analytics.google.com","mountain.com","dx.mountain.com","px.mountain.com","omtrdc.net","sc.omtrdc.net","piano.io","pa-cd.com","atinternet.io","tag.aticdn.net","ppms.eu","xiti.com","pdatacloud.com","aticdn.net","ati-host.net","atinternet-solutions.com","commanders1.com","tagcommander.com"];
// Subdomains commonly used for sGTM first-party endpoints
const SGTM_PATH_SIGNALS = ["/g/collect","/healthy","/gtm.js","/collect"];
const GTG_HEALTH_PARAM = "gtg_health";
const SGTM_SUBDOMAIN_KEYWORDS = ["sgtm","gtm","data","collect","metrics","track","analytics","measure","ss","tagging","tag"];

function detectAdvancedSetup(requests, siteDomain, consentMode) {
  const baseDomain = (siteDomain||"").replace(/^www\./,"").split(".").slice(-2).join(".");

  let serverSideFound = false, serverSideExample = "";
  let firstPartyFound = false, firstPartyExample = "";
  let reverseProxyFound = false, reverseProxyExample = "";

  for (const req of requests) {
    const url = req.url || "";
    let hostname = "", pathname = "";
    try { const p = new URL(url); hostname = p.hostname.toLowerCase(); pathname = p.pathname.toLowerCase(); }
    catch { continue; }

    const isOwnDomain = baseDomain && hostname.endsWith(baseDomain);
    const isKnownTMSDomain = KNOWN_TMS_DOMAINS.some(d => hostname.includes(d));
    const isKnownAnalyticsDomain = KNOWN_ANALYTICS_DOMAINS.some(d => hostname.includes(d));
    const isCollectPath = COLLECT_PATHS.some(p => pathname.includes(p));
    const isTMSFile = TMS_FILE_PATTERNS.some(f => pathname.includes(f));

    // Reverse Proxy: TMS file loaded from own domain (not from known TMS domain)
    if (isOwnDomain && !isKnownTMSDomain && isTMSFile) {
      reverseProxyFound = true;
      if (!reverseProxyExample) reverseProxyExample = hostname + pathname.slice(0,50);
    }

    // First Party Collection: collect hit to own subdomain with known collect path
    // Strict: must be a subdomain + real collect endpoint path (not images, JS, CSS, uploads)
    if (isOwnDomain && !isKnownAnalyticsDomain && isCollectPath) {
      const isSubdomain = hostname !== baseDomain && hostname !== "www."+baseDomain;
      const isNotAsset = !pathname.match(/\.(jpg|jpeg|png|gif|svg|css|woff|ico|mp4|pdf|zip)/);
      const isNotUpload = !pathname.includes("/wp-content/uploads") && !pathname.includes("/uploads/") && !pathname.includes("/_/service_worker");
      if (isSubdomain && isNotAsset && isNotUpload) {
        firstPartyFound = true;
        if (!firstPartyExample) firstPartyExample = hostname + pathname.slice(0,50);
      }
    }

    // Server-Side: collect hit to own subdomain with collect path
    // Must be OWN domain (first-party subdomain) + collect path = sGTM
    // Third-party collect endpoints (clarity, hotjar etc) are NOT server-side
    if (isOwnDomain && isCollectPath && !isKnownAnalyticsDomain) {
      serverSideFound = true;
      if (!serverSideExample) serverSideExample = hostname + pathname.slice(0,50);
    }
    // Fallback: custom sGTM paths (ex: /x6oktm) — détection par params GA4
    // Si le domaine est first-party + tid=G-* + v=2 → c'est un collect sGTM rewrite
    if (isOwnDomain && !isKnownAnalyticsDomain && !serverSideFound) {
      try {
        const u = new URL(url);
        const tid = u.searchParams.get("tid") || "";
        const v   = u.searchParams.get("v")   || "";
        if (tid.startsWith("G-") && v === "2") {
          serverSideFound = true;
          firstPartyFound = true;
          if (!serverSideExample) serverSideExample = hostname + pathname.slice(0,50) + " (sGTM path custom)";
          if (!firstPartyExample) firstPartyExample = hostname + pathname.slice(0,50);
        }
      } catch {}
    }
  }

  const cmDetected = consentMode?.detected;
  const cmMode = consentMode?.mode;

  // Si server-side est détecté sur un sous-domaine propriétaire → first-party est aussi vrai
  // (les deux sont vrais simultanément, pas redondants)
  if (serverSideFound && !firstPartyFound) {
    // Vérifier si le server-side endpoint est sur un sous-domaine propre
    try {
      const ssHost = serverSideExample.split("/")[0];
      if (ssHost.endsWith(baseDomain) && ssHost !== baseDomain && ssHost !== "www."+baseDomain) {
        firstPartyFound = true;
        firstPartyExample = serverSideExample;
      }
    } catch {}
  }

  return [
    {
      key: "consent-mode",
      label: "Google Consent Mode V2",
      detected: cmDetected,
      type: cmDetected ? (cmMode === "Advanced" ? "ok" : "blue") : "warn",
      detail: cmDetected ? `Détecté — mode ${cmMode}.` : "Non détecté dans les requêtes de collecte.",
      implication: cmDetected
        ? cmMode === "Advanced"
          ? "Advanced Consent Mode actif. Modélisation des conversions activée. Vérifier que les signaux gcs/gcd sont corrects dans les collect calls."
          : "Basic Consent Mode actif. Les hits ne sont pas envoyés sans consentement mais la modélisation est limitée. Le mode Advanced récupère davantage de données, mais n'est pas recommandé par défaut : à étudier seulement si le DPO le valide."
        : "Sans Consent Mode V2, Google Ads ne peut pas modéliser les conversions manquantes. Impact direct sur le ROAS rapporté et la qualité du bidding automatique."
    },
    {
      key: "server-side",
      label: "Server-Side",
      detected: serverSideFound,
      type: serverSideFound ? "blue" : "neutral",
      detail: serverSideFound
        ? `Collecte server-side détectée : ${serverSideExample}`
        : (reverseProxyFound
            ? `Aucun hit de collecte server-side observé dans cette capture — mais l'infrastructure reverse-proxy est active (script TMS chargé en first-party). Soit la collecte transite ailleurs, soit elle est bloquée pré-consentement (normal). À vérifier sur le HAR post-consentement.`
            : "Aucune collecte server-side identifiée."),
      implication: serverSideFound
        ? "Des hits transitent via un serveur intermédiaire (sGTM). La collecte est améliorée : moins de perte ad-blockers, cookies persistants. Vérifier la configuration du consentement côté serveur."
        : "Toute la collecte est client-side. Envisager le server-side tagging (sGTM) pour améliorer la qualité : résistance ad-blockers, cookies long-lived, meilleur contrôle des données."
    },
    {
      key: "first-party",
      label: "First Party Collection",
      detected: firstPartyFound,
      type: firstPartyFound ? "blue" : "neutral",
      detail: firstPartyFound
        ? `Collecte first-party détectée : ${firstPartyExample}`
        : (reverseProxyFound
            ? `Aucun hit de collecte observé sur le sous-domaine propriétaire dans cette capture — le script TMS y est bien chargé (reverse-proxy actif), mais sans hit de données pour confirmer la collecte. À vérifier sur le HAR post-consentement.`
            : "Aucune collecte first-party identifiée."),
      implication: firstPartyFound
        ? "Des requêtes transitent via un sous-domaine propriétaire — probable proxy first-party. Vérifier que les cookies sont bien posés en 1st party (durée max 13 mois CNIL) et que le consentement est respecté côté proxy."
        : "Aucun sous-domaine propriétaire détecté pour la collecte. Les cookies analytiques sont probablement third-party. Risque de perte sur Safari/ITP (durée limitée à 7 jours). Le first-party tracking améliore la qualité de collecte."
    },
    {
      key: "reverse-proxy",
      label: "Reverse Proxy TMS",
      detected: reverseProxyFound,
      type: reverseProxyFound ? "blue" : "neutral",
      detail: reverseProxyFound ? `Fichier TMS chargé via domaine propriétaire : ${reverseProxyExample}` : "TMS chargé depuis domaine éditeur standard.",
      implication: reverseProxyFound
        ? "Le fichier TMS est servi via le domaine propriétaire — contourne les ad-blockers (uBlock, Brave, Safari). Vérifier la synchronisation automatique de la version du TMS pour éviter les décalages."
        : "TMS chargé depuis son domaine éditeur (ex: googletagmanager.com). Potentiellement bloqué par les ad-blockers. Un reverse proxy peut améliorer le taux de collecte de 5 à 20% selon les audiences."
    },
    // ── Google Tag Gateway (GTG) ────────────────────────────────────────────
    (() => {
      const gtgHit = requests.find(r => {
        try { return new URL(r.url).searchParams.get("gtg_health") === "1"; } catch { return false; }
      });
      const gtgHost = gtgHit ? (() => { try { return new URL(gtgHit.url).hostname; } catch { return ""; }})() : "";
      return {
        key: "gtg-health",
        label: "Google Tag Gateway (GTG)",
        detected: !!gtgHit,
        type: gtgHit ? "blue" : "neutral",
        detail: gtgHit
          ? `GTG actif — health check détecté sur ${gtgHost}. Le container GTM est servi via Google Tag Gateway, permettant le chargement first-party.`
          : "Aucun health check GTG détecté (gtg_health=1).",
        implication: gtgHit
          ? "Google Tag Gateway est la solution native Google pour servir GTM en first-party sans infrastructure sGTM custom. Les cookies _ga sont en first-party, les ad-blockers contournés sur le script GTM."
          : "GTG non détecté. Le container GTM est chargé en third-party depuis googletagmanager.com."
      };
    })()
  ];
}

// ─── Export Node (TrackMap CLI) — même base que l'extension DevTools ─────────
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { IDENTITY_TOOLS, VENDOR_MAP, CMS_PATTERNS, resolveVendor, isCMPUrl, detectCMS, extractToolId, NOISE_PATTERNS };
}
