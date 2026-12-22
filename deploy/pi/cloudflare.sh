#!/usr/bin/env bash
# Expose le site de téléchargement de Relais sur https://relais.tawnygames.com via le tunnel
# cloudflared du Pi. À lancer une fois, avec sudo : sudo bash ~/relais/deploy/cloudflare.sh
# (le nom DNS se crée avant, sans sudo : cloudflared tunnel route dns <id-du-tunnel> relais.tawnygames.com)
set -euo pipefail
CONF=/etc/cloudflared/config.yml
HOST=relais.tawnygames.com
if grep -q "hostname: $HOST" "$CONF"; then
  echo "La règle $HOST existe déjà."
else
  cp "$CONF" "$CONF.avant-relais"
  # Insère la règle juste avant la règle finale « http_status:404 ».
  python3 - "$CONF" "$HOST" <<'PY'
import sys
path, host = sys.argv[1], sys.argv[2]
lines = open(path).read().splitlines()
i = next(k for k, l in enumerate(lines) if "http_status:404" in l)
lines[i:i] = [f"  - hostname: {host}", "    service: http://localhost:8500"]
open(path, "w").write("\n".join(lines) + "\n")
PY
  echo "Règle ajoutée (sauvegarde : $CONF.avant-relais)."
fi
cloudflared tunnel --config "$CONF" ingress validate
systemctl restart cloudflared
sleep 4
systemctl is-active cloudflared
echo "Terminé : https://$HOST"
