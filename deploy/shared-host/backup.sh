#!/usr/bin/env bash
# Dumps the database to deploy/shared-host/backups/ and keeps 30 days (nightly
# by agence-backup.timer, and before every deployment).
# Restore: bash restore.sh backups/<file>.sql.gz
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
file="backups/agence-$(date +%F_%H%M%S).sql.gz"
docker compose exec -T db pg_dump -U agenc -d agenc | gzip > "$file"
gzip -t "$file"
find backups -name 'agence-*.sql.gz' -mtime +30 -delete
echo "$(date '+%F %T') sauvegarde : $file"
