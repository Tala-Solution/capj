#!/usr/bin/env bash
# =============================================================================
# Sauvegarde de la base CapJ (à lancer chaque nuit par cron sur le VPS) :
#   30 3 * * * $HOME/capj/deploy/backup.sh >> $HOME/capj/backups/sauvegardes.log 2>&1
# Garde 30 jours de sauvegardes dans ~/capj/backups. Restauration : doc/DEPLOIEMENT.md.
# =============================================================================
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PG_CONTAINER="$(grep -E '^PG_CONTAINER=' "$DIR/.env" | cut -d= -f2 | tr -d '\r')"
PG_SUPERUSER="${PG_SUPERUSER:-postgres}"
: "${PG_CONTAINER:?PG_CONTAINER manque dans ~/capj/.env}"
mkdir -p "$DIR/backups"
FILE="$DIR/backups/capj-$(date +%Y-%m-%d_%H%M).dump"
# Format « custom » de pg_dump : compressé, restaurable table par table.
docker exec "$PG_CONTAINER" pg_dump -U "$PG_SUPERUSER" -Fc capj > "$FILE"
# Une sauvegarde vide ou minuscule signale un problème : on s'arrête en erreur.
if [ "$(stat -c %s "$FILE")" -lt 1024 ]; then echo "❌ $(date) Sauvegarde suspecte : $FILE"; exit 1; fi
find "$DIR/backups" -name 'capj-*.dump' -mtime +30 -delete
echo "✅ $(date) Sauvegarde : $FILE ($(du -h "$FILE" | cut -f1))"
