#!/usr/bin/env bash
# gcp.sh : TrackMap sur une machine Google Cloud à Paris, pour tester la version en ligne. À lancer depuis le dossier trackmap, sur ton Mac.
# Aucun port ouvert sur Internet : on se connecte par le tunnel de Google (IAP), avec ton compte Google. Voir deploy/README.md.
set -euo pipefail
cd "$(dirname "$0")/.."
VM=${TRACKMAP_VM:-trackmap-test}; ZONE=${TRACKMAP_ZONE:-europe-west9-a}; TYPE=${TRACKMAP_TYPE:-e2-standard-2}
NET=trackmap-net; RULE=trackmap-iap-ssh; LPORT=${TRACKMAP_PORT_LOCAL:-3910}

aide() { cat <<TXT
Usage : deploy/gcp.sh <commande>
  creer      crée la machine (payante tant qu'elle tourne) et installe TrackMap
  envoyer    envoie la version du dossier (dernier commit) et met à jour le serveur
  ouvrir     ouvre l'accès : http://localhost:$LPORT (Ctrl+C pour fermer)
  scanner    refait sur le serveur tes 10 derniers sites scannés en local (ou : scanner 5), avec les mêmes pages
  comparer   rapatrie les résultats du serveur et les compare à tes scans locaux
  arreter    arrête la machine (il ne reste que le disque à payer)
  demarrer   la redémarre
  etat       affiche son état
  supprimer  supprime la machine, ses données et son réseau
TXT
}
command -v gcloud >/dev/null || { echo "gcloud manque sur ton Mac : https://cloud.google.com/sdk/docs/install"; exit 1; }
PROJET=${TRACKMAP_PROJET:-$(gcloud config get-value project 2>/dev/null || true)}
[ -n "$PROJET" ] && [ "$PROJET" != "(unset)" ] || { echo "Aucun projet Google Cloud choisi : gcloud config set project <id du projet>"; exit 1; }
g() { gcloud --project="$PROJET" "$@"; }
ssh_vm() { g compute ssh "$VM" --zone="$ZONE" --tunnel-through-iap --quiet "$@"; }
confirme() { printf '%s [oui/non] ' "$1"; read -r r; [ "$r" = oui ] || { echo "Annulé."; exit 1; }; }

envoyer() {
  [ -z "$(git status --porcelain --untracked-files=no)" ] || echo "Attention : seules les modifications déjà enregistrées dans Git (commit) sont envoyées."
  echo "▶ Envoi de $(git log -1 --format='%h %s')"
  # Le code est remplacé ; captures/, output/ et les comptes (config/*.json hors Git) restent en place
  git archive --format=tar.gz HEAD | ssh_vm --command='set -e; sudo mkdir -p /opt/trackmap; cd /opt/trackmap; sudo rm -rf cli core ui test docs deploy schema; sudo tar xzf - --no-same-owner; sudo bash deploy/install.sh'
}

case "${1:-}" in
  creer)
    echo "Projet : $PROJET · machine $VM ($TYPE) · zone $ZONE"
    confirme "Créer cette machine ? Elle est facturée tant qu'elle tourne."
    g services enable compute.googleapis.com iap.googleapis.com
    g compute networks describe "$NET" >/dev/null 2>&1 || g compute networks create "$NET" --subnet-mode=auto
    # Seule entrée autorisée : SSH depuis le tunnel de Google (plage d'adresses IAP)
    g compute firewall-rules describe "$RULE" >/dev/null 2>&1 || g compute firewall-rules create "$RULE" --network="$NET" --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20
    # Aucun compte de service : la machine n'a accès à aucune donnée de ton projet Google Cloud
    g compute instances create "$VM" --zone="$ZONE" --machine-type="$TYPE" --network="$NET" \
      --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud --boot-disk-size=30GB --boot-disk-type=pd-balanced \
      --no-service-account --no-scopes --shielded-secure-boot --metadata=enable-oslogin=TRUE
    echo "▶ Attente de la connexion"
    ok=; for _ in $(seq 1 20); do if ssh_vm --command=true >/dev/null 2>&1; then ok=1; break; fi; sleep 10; done
    [ -n "$ok" ] || { echo "Connexion impossible pour l'instant. Réessaie dans quelques minutes : deploy/gcp.sh envoyer"; exit 1; }
    # Arrêt automatique chaque nuit à 2 h (heure de Paris), pour ne pas payer une machine oubliée
    ssh_vm --command="sudo timedatectl set-timezone Europe/Paris; echo '0 2 * * * root /sbin/shutdown -h now' | sudo tee /etc/cron.d/trackmap-arret >/dev/null"
    envoyer
    echo "✔ Prêt. Ensuite : deploy/gcp.sh ouvrir" ;;
  envoyer) envoyer ;;
  ouvrir)
    echo "TrackMap (serveur) : http://localhost:$LPORT · Ctrl+C pour fermer"
    ssh_vm -- -N -L "$LPORT:127.0.0.1:3000" -o ExitOnForwardFailure=yes ;;
  scanner)
    N=${2:-10}; case "$N" in *[!0-9]*|"") echo "Nombre attendu : deploy/gcp.sh scanner 10"; exit 1 ;; esac
    LISTE=$(node cli/compare-serveur.js --sites captures "$N")
    [ -n "$LISTE" ] || { echo "Aucun scan local fiable dans captures/"; exit 1; }
    printf 'Sites :\n%s\n' "$(printf '%s\n' "$LISTE" | cut -f1)"
    echo "Compte quelques minutes par site. Laisse le Mac allumé jusqu'à la fin."
    printf '%s\n' "$LISTE" | ssh_vm --command='sudo -u trackmap env HOME=/var/lib/trackmap bash /opt/trackmap/deploy/scanner.sh'
    echo "Ensuite : deploy/gcp.sh comparer" ;;
  comparer)
    rm -rf output/serveur; mkdir -p output/serveur
    # summary.json seulement : ni HAR ni captures d'écran
    ssh_vm --command='cd /opt/trackmap && sudo find captures -name summary.json -print0 | sudo tar czf - --null -T -' | tar xzf - -C output/serveur
    node cli/compare-serveur.js captures output/serveur/captures ;;
  arreter) g compute instances stop "$VM" --zone="$ZONE" ;;
  demarrer) g compute instances start "$VM" --zone="$ZONE" ;;
  etat) g compute instances describe "$VM" --zone="$ZONE" --format='value(name,status,machineType.basename())' ;;
  supprimer)
    confirme "Supprimer $VM et TOUTES ses données dans le projet $PROJET ? Irréversible."
    g compute instances delete "$VM" --zone="$ZONE" --quiet
    g compute firewall-rules delete "$RULE" --quiet
    g compute networks delete "$NET" --quiet ;;
  *) aide ;;
esac
