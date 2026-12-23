#!/usr/bin/env bash
# install.sh : installe ou met à jour TrackMap sur un serveur Ubuntu 24.04 (GCP, OVH ou autre). À lancer en root sur le serveur.
# Le code est déjà dans /opt/trackmap (envoyé par deploy/gcp.sh). Relançable sans risque : captures, plans et comptes sont conservés.
# L'interface n'écoute que sur 127.0.0.1 : elle n'est joignable que par un tunnel, jamais depuis Internet.
set -euo pipefail
APP=/opt/trackmap
[ "$(id -u)" = 0 ] || { echo "À lancer en root"; exit 1; }
[ -f "$APP/package.json" ] || { echo "Code absent de $APP"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  echo "▶ Node.js 22"
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl gnupg >/dev/null
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs >/dev/null
fi

id trackmap >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/trackmap --shell /usr/sbin/nologin trackmap
mkdir -p "$APP/captures" "$APP/output"
chown -R trackmap:trackmap "$APP"

echo "▶ Dépendances et navigateur"
cd "$APP"
as_app() { runuser -u trackmap -- env HOME=/var/lib/trackmap "$@"; }
as_app npm ci --no-audit --no-fund --silent
"$APP/node_modules/.bin/playwright" install-deps chromium >/dev/null
as_app "$APP/node_modules/.bin/playwright" install chromium >/dev/null

cat > /etc/systemd/system/trackmap.service <<UNIT
[Unit]
Description=TrackMap
After=network-online.target
Wants=network-online.target

[Service]
User=trackmap
WorkingDirectory=$APP
Environment=HOME=/var/lib/trackmap PORT=3000 TRACKMAP_NO_OPEN=1 TRACKMAP_HEADLESS=1 TZ=Europe/Paris
ExecStart=$(command -v node) cli/server.js
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
UNIT

if [ -d /run/systemd/system ]; then
  systemctl daemon-reload
  systemctl enable --quiet trackmap
  systemctl restart trackmap
  sleep 2
  systemctl is-active --quiet trackmap || { journalctl -u trackmap -n 20 --no-pager; exit 1; }
fi
echo "✔ TrackMap $(node -p 'require("/opt/trackmap/package.json").version') installé"
