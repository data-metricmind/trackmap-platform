# TrackMap — Architecture

État au 6 décembre 2026 (v0.37.30). Vocabulaire, étapes et échelle : `docs/VOCABULAIRE.md`. Ce document décrit le code tel qu'il est. La structure cible et les chantiers de rangement sont en fin de document.

## 1. Vue d'ensemble

Application Node.js locale, sans framework ni étape de build. Deux dépendances : `playwright` (navigateur des scans) et `exceljs` (export Excel des plans de marquage).

```
                   ┌───────────────────────────── cli/server.js (comptes, core/auth.js)
Navigateur ──HTTP──┤
                   └── cli/ui.js : API /api/* + fichiers de ui/ (index.html = toute l'interface)
                              │ lance en tâche de fond
                              ▼
 cli/capture.js ──► captures/<site>_<date>/  preconsent|refuse|accept .har + summary.json
 cli/journey.js ──► captures/<id>/journey.json (parcours de conversion)
                              │ lu à chaque affichage
                              ▼
 core/report.js  buildReport(summary, profil) ─► constats, axes, points d'attention, recos, offres
                 applyReview(review.json)     ─► ce que Malick a écarté avant envoi
                 renderReport                  ─► HTML du rapport client (imprimé en PDF)
 core/prospect.js  topFindings + mail d'approche
```

Principe : **la capture enregistre, l'analyse établit les faits, le rapport les formule.** Le rapport se recalcule à chaque affichage à partir du `summary.json` : corriger une règle du rapport ne demande pas de refaire les scans.

## 2. Les modules

### 2.1 Pré-diagnostic (le moteur utilisé tous les jours)

| Étape | Fichier | Rôle |
|---|---|---|
| Capture | `cli/capture.js` | Playwright : 3 situations, pages supplémentaires, UTM de contrôle, HAR, initiateurs réseau ; écrit `summary.json` (dont `trackmapVersion`, `analyzedAt`) |
| | `core/cmp.js` | Détection de la CMP, clic accepter / refuser, vérification que le choix est enregistré |
| | `core/antibot.js` | Pages de challenge (DataDome, Cloudflare, PerimeterX, hCaptcha) : aucun verdict si non résolu |
| | `core/vendors.js` | Base de 120+ outils : domaines, cookies, catégorie |
| Analyse | `core/measurement.js` | Mode de collecte (tiers, CNAME, même IP, server-side), contrôles, outils avant choix / après refus, combo |
| | `core/consent.js` | Consent Mode v2 : décodage gcs / gcd, verdict par destination Google |
| | `core/arrival.js` | Taux d'arrivée : UTM conservés, page d'arrivée mesurée après acceptation |
| | `core/perf.js`, `core/psi.js` | Poids des balises tierces ; Core Web Vitals (PageSpeed Insights) |
| | `core/cro.js`, `core/uxpack.js` | Outils de test et de personnalisation ; matière UX / CRO |
| | `core/loss.js`, `core/benchmarks.js` | Perte de mesure estimée, hypothèses de marché sourcées et datées |
| Rapport | `core/report.js` | Enchaînement du rapport : `buildCore` (4 étapes, synthèse, recommandations, limites, annexe, constats normalisés) → performances et tests → parcours de conversion → statut des étapes ; `renderReport` |
| | `core/report/` | `util.js` (outils partagés, étapes `AXN`, échelle `STATUS`), `conformite.js`, `consent-mode.js`, `signaux.js`, `collecte.js` (une étape chacun), `perf.js`, `parcours.js`, `statuts.js`, `render.js` (HTML, Court / Détaillé), `review.js` (relecture avant envoi) |
| | `core/conversion.js` | Bloc « Parcours de conversion » à partir de `journey.json` |
| | `core/compare.js` | Évolution entre deux audits d'un même site |
| | `core/croprep.js` | Page interne « Préparer le rendez-vous » (jamais envoyée) : parcours cible, questions par étape, questions CRO si un outil de test est en place |
| Commercial | `core/findings.js` | **Registre unique des constats** : libellé client, axe, poids média, niveau de preuve (`observe` / `a_confirmer`), phrase du mail ; choix des constats du mail (`topFindings`) |
| | `core/target.js` | Parcours cible en 4 étapes (conformité, Consent Mode, signaux de conversion, collecte first-party) à partir des constats ; prochaine étape |
| | `core/deadlines.js` | « Échéances à venir » : changements annoncés par les éditeurs, avec condition observable, date et sources. Information seulement : ni constat, ni mail. À compléter à chaque veille |
| | `core/profile.js` | Profil agence, offres et déclencheurs (lit le registre) |
| | `core/prospect.js` | Score d'opportunité, ligne de suivi, mail d'approche (lit le registre) |
| | `core/objectives.js` | « Ce que le site mesure » par objectif business |
| Parcours | `cli/journey.js`, `core/journey.js` | Fenêtre visible, le consultant navigue ; chronologie des poussées dataLayer et des envois |

### 2.2 Plans de marquage

| Fichier | Rôle |
|---|---|
| `cli/reverse-pdm.js`, `core/reversePdm.js` | Pipeline : découverte des pages → extraction → typage → vertical → events proposés → écart avec l'existant |
| `core/extract.js`, `core/classify.js` | Signaux d'une page, type de page et vertical (règles, sans IA) |
| `core/library.js`, `core/tools.js`, `core/snippets.js`, `core/properties.js` | Events par vertical, traduction par outil (GA4, Adobe AppMeasurement / Web SDK, Commander Act, Piano), code cible, dictionnaire des variables |
| `core/equivalence.js`, `core/merge.js`, `core/categorize.js`, `core/decisions.js` | Rapprochement avec ce que le site envoie, events propres au site, arbitrage |
| `core/tms.js`, `core/gtmExport.js`, `core/containerImport.js` | Lecture des TMS publiés et des conteneurs importés |
| `core/reference.js` | Plan existant du client (Excel / CSV) |
| `core/checks.js`, `core/xlsx.js` | Contrôles avant export, Excel au format PDM Metricmind |
| `cli/brief-pdm.js`, `core/brief.js` | Plan depuis brief + maquettes (seul endroit où l'IA lit des entrées ; elle ne produit aucun verdict) |
| `cli/adobe-grid.js` | Grille Adobe du client (eVar / prop / events) |
| `schema/` | Contrat de sortie versionné du plan (`tracking-spec.schema.json`) et exemple |

### 2.3 Application

| Fichier | Rôle |
|---|---|
| `cli/server.js` | Point d'entrée `npm run ui` : passe chaque requête par `core/auth.js`, puis par `cli/ui.js` |
| `core/auth.js`, `ui/login.html`, `ui/auth-ui.js` | Comptes (admin / consultant), mots de passe scrypt, session en cookie HttpOnly |
| `cli/ui.js` | Serveur HTTP sans framework : 59 routes `/api/*`, file des scans (un à la fois), suivi des sites, validation avant envoi, import CSV, ré-analyse |
| `ui/index.html` | Toute l'interface : styles, routeur par `#hash`, écrans `view*` (suivi, nouvel audit = scan ou import, audit, valider, parcours, plan, brief, profil, lot). Menu à plat : Pré-diagnostic (sites, nouveau pré-diagnostic), Audit (tests guidés), À venir (constante `SOON` : une fonction livrée en sort), Outils (plans de marquage sans nouveau développement, agence et offres, utilisateurs). Charte d'écran : docs/VOCABULAIRE.md. La page d'audit est une seule vue : l'essentiel (qui est là, que font-ils, que corriger en premier), combo cible (statut des 4 étapes, paliers de la collecte), constats (observé · impact · action), puis « Aller plus loin » (accompagnement, visiteurs qui refusent et Safari, évolution, conteneurs, preuves détaillées) |
| `core/guided.js` | Tests guidés : liste par type de site, et résultat de chaque test (vérifié, alerte, à vérifier, non testé) calculé à la lecture depuis `journey.json` (`guided.marks` = « C'est fait »). Analyse des envois : `core/conversion.js` ; fenêtre et suivi en direct : `cli/journey.js --guided` |
| `core/sites.js`, `config/typologies.json` | Type de site : parcours à tester, mots du rapport et du mail (« Pour vous »). Choix du consultant : `output/typologies.json` |
| `core/carry.js` | Un nouveau scan reprend les tests guidés du même site (30 jours au plus) |
| `core/overview.js` | L'essentiel : outils présents, comportement par situation, 3 priorités prouvées au plus. Première page du rapport et haut de la page d'audit |
| `core/pdf.js`, `core/zip.js` | Rapports cochés dans le suivi : PDF par le navigateur des scans, archive .zip sans dépendance (`POST /api/reports/pdf`) |

### 2.4 Configuration

| Fichier | Contenu |
|---|---|
| `config/profile.default.json` | Profil agence par défaut : offres, déclencheurs (ids de constats), mail type |
| `config/policy.json` | `consentModeTarget: "basic"` (politique Consent Mode) |
| `config/sources.json` | Sources datées citées dans les rapports (alerte au-delà de 90 jours) |
| `config/versions.json` | `{ analysis, report }` : version minimale d'analyse et de rapport ; plus ancien = « à ré-analyser » / « à régénérer » |
| `config/offers.json` | Ancien catalogue (checklist « combo » de `measurement.js`) ; les offres du rapport viennent du profil |
| `config/suivi.seed.json` | Sites de départ du suivi au premier lancement |

Variables d'environnement : `PORT`, `TRACKMAP_AUTH=off`, `TRACKMAP_NO_OPEN`, `TRACKMAP_CHROMIUM_ARGS`, `TRACKMAP_BATCH_TIMEOUT`, `TRACKMAP_PSI_KEY`, `TRACKMAP_MODEL`, `TRACKMAP_BRIEF_MOCK`.

## 3. Règles à ne jamais casser

1. **Pas de preuve, pas de constat.** Un constat naît d'une requête, d'un cookie ou d'un paramètre lu dans le `summary.json`. Un script chargé n'est pas une collecte. Une déduction s'écrit « à vérifier » et n'entre pas dans le mail.
2. **Déterministe** : le code établit les constats et leur niveau. Aucune IA dans les verdicts.
3. **Rien d'inventé** : aucun chiffre sans source datée ou fourni par le client ; aucun score ni méthode exposés au prospect (ni TrackMap, ni scan, ni HAR).
4. **Consent Mode** : Basic = conforme ; Advanced = « à valider avec votre DPO » ; jamais de recommandation de passer en Advanced.
5. **Verdict par destination** (GA4, Google Ads, Floodlight, Meta…), jamais global.
6. **Rétro-compatibilité** : un ancien `summary.json` produit toujours un rapport (champ absent = contrôle partiel, jamais une erreur).
7. Langage client dans le rapport et le mail ; identifiants techniques seulement dans les tableaux de détail.

Ces règles viennent du socle Metricmind (skill `metricmind-foundation`) : en cas de doute, il fait foi.

## 4. Ajouter ou modifier un constat

1. **Une entrée dans `core/findings.js`** : id en snake_case, libellé client, axe, `media`, `proof`, `mail`, `impact` et `action` (une phrase chacun, lisible par un non-expert).
   - `proof: 'observe'` seulement si le constat repose sur une requête, un cookie ou un paramètre relevé pendant le scan.
   - `proof: 'a_confirmer'` pour une déduction ou ce que le navigateur ne voit pas (API Conversions, conversions améliorées, absence d'événement sur les pages vues) : `mail: null`, le constat reste dans le rapport mais ne sort jamais dans le mail.
2. **Le calcul** dans `core/report.js` (ou le module de son axe) : quand le constat est relevé, son niveau (Élevé / Moyen / Faible) et son `detail` (la preuve, en clair).
3. **Les offres** qu'il déclenche : `triggers` dans `config/profile.default.json`.
4. **Deux scans de test** : un qui le déclenche, un qui ne doit pas le déclencher (`test/expected.json`).

`npm test` vérifie le registre (`test/registry.js`) : entrées complètes, déclencheurs d'offres connus, chaque constat produit présent dans le registre, aucun constat à confirmer dans le mail.

## 5. Tests

`npm test` tourne aussi sur GitHub à chaque demande de fusion (`.github/workflows/test.yml`). Il lance `test/registry.js` (cohérence du registre des constats), `test/rules.js` (étapes jamais vertes sans preuve, règle Meta, mêmes offres partout), `test/holdout.js` (jeu réservé) et `test/regression.js` sur les scans de `test/fixtures/*.summary.json`, avec les attentes de `test/expected.json` : `findings`, `notFindings`, `detailHas`, `htmlHas`, `htmlHasNot`, `recoHas`, et une `note` qui explique le cas.

**Chaque erreur relevée sur un vrai site devient un scan de test**, avec l'attente qui l'aurait attrapée. Rien ne part tant que tout n'est pas vert. Au 4 décembre : 360 contrôles sur 24 scans.

Non couvert par les tests : la capture elle-même (Playwright) et l'interface.

## 6. Livrer une version

1. Une branche ou des commits clairs ; une version = un thème.
2. `npm test` vert.
3. `CHANGELOG.md` : en tête, en langage clair (ce que l'utilisateur voit changer).
4. `package.json` : version.
5. `config/versions.json` : monter `report` si le rapport change pour un même scan, `analysis` si le `summary.json` produit change.
6. Commit, tag `vX.Y.Z`, push. Les utilisateurs font `git pull`.

Jusqu'à la v0.37.24, les versions étaient livrées par scripts `apply-vX.Y.Z.js` (modifications ciblées, copies dans `backup-*`). Ils sont archivés hors du dépôt ; Git les remplace.

## 7. Dette connue et structure cible

| Dette | Effet | Chantier |
|---|---|---|
| `ui/index.html` : 2 300 lignes, 229 Ko | Difficile à reprendre | Un fichier CSS, un fichier par écran |
| `cli/ui.js` : 1 000 lignes, 59 routes | Idem | Routes par sujet (suivi, audits, validation, plans) |
| Deux catalogues d'offres (`config/offers.json`, profil) | Confusion | Un seul catalogue |

Structure visée, atteinte par étapes sans changer les résultats (tests verts à chaque étape) :

```
trackmap/
  app/        serveur, comptes, routes par sujet
  ui/         index.html léger, css/, js/views/
  audit/      capture/, analyse/, constats/ (un fichier par axe + registre), rapport/
  missions/   reverse-PDM, brief, conteneurs, Excel
  config/  test/  docs/
```
