# TrackMap — consignes pour travailler dans ce dépôt

Lire d'abord `docs/ARCHITECTURE.md` (modules, flux, règles, ajout d'un constat, tests, livraison) et `README.md`.

## Règles à ne jamais casser

- Pas de preuve, pas de constat. Un script chargé n'est pas une collecte. Une déduction est `proof: 'a_confirmer'` dans `core/findings.js` et ne sort jamais dans le mail.
- Déterministe : aucune IA dans les verdicts.
- Rien d'inventé, aucun score ni méthode (TrackMap, scan, HAR) exposés au prospect.
- Consent Mode : Basic = conforme ; Advanced = « à valider avec votre DPO » ; jamais de recommandation de passer en Advanced.
- Verdict par destination (GA4, Google Ads, Floodlight, Meta…), jamais global.
- Un ancien `summary.json` produit toujours un rapport (rétro-compatibilité).
- Langue : français, langage client dans le rapport et le mail, aucun emoji dans un livrable.

## Avant chaque commit

- `npm test` vert (registre des constats + non-régression sur les scans de test).
- Une erreur relevée sur un vrai site devient un scan de test dans `test/fixtures/` avec l'attente qui l'aurait attrapée.
- `test/holdout/` est un jeu réservé : 5 vrais scans jamais utilisés pour corriger. On ne les ouvre pas pour régler le code et on n'y écrit aucune attente propre au site. Si l'un échoue, on reproduit le problème sur un autre scan (ajouté à `test/fixtures/`), on corrige, puis on remplace le scan réservé.
- Le chiffre à citer est celui des contrôles critiques (constats présents, faux positifs évités, verdicts, scénarios, rapport sans méthode), pas le total.
- `CHANGELOG.md` en tête, en langage clair ; `package.json` version ; `config/versions.json` si le rapport (`report`) ou l'analyse (`analysis`) change pour un même scan.
- Jamais de données client dans le dépôt : `captures/`, `output/`, `config/profile.json`, `config/users.json`, `config/sessions.json`, `config/secrets.json`, fichiers `.har`.

## Livraison

Branche, commit, demande de fusion (pull request) sur `main`, tag `vX.Y.Z` après fusion. L'utilisateur met à jour par `git pull`.
