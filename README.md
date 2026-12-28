# TrackMap

Plateforme locale de pré-audit consentement, tracking et signaux publicitaires, par Metricmind.
On donne l'adresse d'un site ; TrackMap le scanne dans trois situations (sans choix, après « Tout refuser », après « Tout accepter »), établit des constats prouvés et produit un rapport client (PDF) et un mail d'approche.

Usage secondaire (« Plans de marquage ») : plan de marquage à partir du site (reverse-PDM), d'un conteneur importé, d'un parcours enregistré ou d'un brief.

## Installation

Prérequis : Node.js 20 ou plus récent, Git.

```bash
git clone <adresse du dépôt> trackmap
cd trackmap
npm run setup          # dépendances + navigateur Chromium de Playwright
```

## Lancer

```bash
npm run ui                   # interface avec comptes : http://localhost:3000
npm run ui:sans-connexion    # même interface, sans connexion (usage seul sur son poste)
```

Premier lancement avec comptes : créer le compte administrateur depuis la page de connexion.

En ligne de commande :

```bash
node cli/capture.js https://www.site.fr --headed     # scan (fenêtre visible : anti-bot, bandeau à cliquer)
node cli/capture.js --from captures/<dossier>        # ré-analyse d'un scan sans le refaire
node cli/journey.js https://www.site.fr --for <id>   # parcours de conversion rattaché à un audit
npm test                                             # non-régression (doit être vert avant toute livraison)
```

## Mettre à jour

```bash
git pull
npm install            # seulement si package.json a changé
```

Puis relancer l'interface. Les scans déjà faits restent ; l'interface signale les audits « à ré-analyser » et les rapports « à régénérer » (`config/versions.json`).

## Où sont les données

Rien de ce qui concerne les clients n'est dans le dépôt Git :

| Dossier / fichier | Contenu |
|---|---|
| `captures/<site>_<date>/` | Un scan : HAR des 3 situations, `summary.json`, et selon les cas `review.json` (validation), `journey.json` (parcours), conteneurs |
| `output/suivi.json` | Suivi des sites : statut commercial, contact, envoi |
| `output/*_reverse-pdm.json`, `output/batches/` | Plans de marquage, lots |
| `config/profile.json` | Profil agence modifié dans l'interface (sinon `profile.default.json`) |
| `config/users.json`, `config/sessions.json` | Comptes et sessions |
| `config/secrets.json` | Clés API (Anthropic, PageSpeed) |

Ces dossiers sont à sauvegarder à part (Time Machine, copie régulière).

## Documentation

- `docs/ARCHITECTURE.md` : modules, flux, règles à ne jamais casser, comment ajouter un constat, tests, livraison.
- `CHANGELOG.md` : ce qui a changé à chaque version, en langage clair.
