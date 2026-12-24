#!/usr/bin/env bash
# scanner.sh : sur le serveur, scanne l'un après l'autre les sites reçus (une ligne par site : adresse, tabulation, pages). Lancé par deploy/gcp.sh scanner.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
export TRACKMAP_HEADLESS=1
n=0
while IFS=$'\t' read -r url pages || [ -n "${url:-}" ]; do
  [ -n "$url" ] || continue
  n=$((n + 1)); echo "▶ $n. $url"
  args=("$url"); [ -n "${pages:-}" ] && args+=(--pages "$pages")
  if timeout 900 node cli/capture.js "${args[@]}" </dev/null >/tmp/trackmap-scan.log 2>&1; then echo "  terminé"; else echo "  échec ou bloqué : $(grep -E '⛔|Error|erreur' /tmp/trackmap-scan.log | head -1)"; fi
done
echo "✔ $n site(s) traité(s)"
