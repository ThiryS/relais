#!/usr/bin/env bash
# Chien de garde : démarre le site de téléchargement de Relais s'il ne répond pas
# (appelé par cron chaque minute, et après chaque envoi d'une version).
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-8500}"
mkdir -p "$DIR/logs" "$DIR/public"
if curl -fs -m 3 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  exit 0
fi
# Le port peut être tenu par un processus bloqué : on le libère avant de relancer (port précisé).
pkill -f "[r]elais/deploy/serveur.py --port $PORT" 2>/dev/null
sleep 1
echo "$(date -Is) démarrage" >> "$DIR/logs/server.log"
nohup python3 "$DIR/deploy/serveur.py" --port "$PORT" >> "$DIR/logs/server.log" 2>&1 &
