#!/bin/sh
# Creates .env for the server, with new random LiveKit keys. Never overwrites one.
set -eu
[ "$#" -eq 2 ] || { echo "Uso: deploy/setup.sh chat.empresa.com turn.empresa.com" >&2; exit 1; }
[ ! -e .env ] || { echo ".env ya existe; no se ha cambiado." >&2; exit 1; }
umask 077
cat > .env <<EOF
DOMAIN=$1
TURN_DOMAIN=$2
LIVEKIT_API_KEY=API$(openssl rand -hex 6)
LIVEKIT_API_SECRET=$(openssl rand -hex 32)
# Dirección que recibe las alertas (webhook de Slack, Discord o Google Chat).
ALERT_WEBHOOK=
MAX_UPLOAD_MB=200
BACKUP_KEEP=14
EOF
echo ".env creado. Añade ALERT_WEBHOOK y sigue con deploy/README.md."
