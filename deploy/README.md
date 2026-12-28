# TrackMap sur un serveur : test

But : savoir si les scans faits depuis un serveur donnent le même résultat que ceux faits depuis ton Mac. Rien d'obligatoire : TrackMap en local ne change pas.

- Machine Google Cloud à Paris, 2 cœurs, 8 Go. Facturée tant qu'elle tourne ; arrêtée chaque nuit à 2 h (Paris). Arrêtée, seul le disque est payé.
- Aucun port ouvert sur Internet : l'accès passe par le tunnel de Google, avec ton compte Google.
- La machine n'a accès à aucune donnée de ton projet Google Cloud.

## Une fois

1. Installer `gcloud` : https://cloud.google.com/sdk/docs/install
2. `gcloud auth login`, puis `gcloud config set project <id du projet>`. Un projet dédié est préférable.
3. `deploy/gcp.sh creer`

## Le test

1. `deploy/gcp.sh scanner` : le serveur refait tout seul tes 10 derniers sites scannés en local, avec les mêmes pages. Laisser le Mac allumé pendant ce temps.
2. En cas d'écart sur un site scanné il y a plus d'une semaine : refaire le scan local, le site a pu changer.
3. `deploy/gcp.sh comparer` : identique, écart ou bloqué, site par site. Critère : au moins 8 sites sur 10 identiques.
4. `deploy/gcp.sh arreter`, ou `supprimer` pour tout effacer.

Mettre à jour le serveur : `git pull`, puis `deploy/gcp.sh envoyer`.

Voir l'interface du serveur : `deploy/gcp.sh ouvrir`, puis http://localhost:3910.

## Limites

- Pas de navigateur visible sur le serveur : les sites protégés et les parcours enregistrés restent à faire en local.
- Pour ouvrir aux consultants, il faudra ajouter une adresse (`trackmap.metricmind.fr`, domaine chez Gandi), le HTTPS et une sauvegarde. Rien de cela n'est fait ici.
- `install.sh` marche sur tout serveur Ubuntu 24.04, y compris chez OVH.
