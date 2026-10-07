#!/usr/bin/env bash
# Dumps the database to deploy/backups/ and keeps 30 days (run nightly by cron).
# Restore: gunzip -c backups/<file>.sql.gz | docker compose exec -T db psql -U agenc -d agenc
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
file="backups/agence-$(date +%F_%H%M).sql.gz"
docker compose exec -T db pg_dump -U agenc -d agenc | gzip > "$file"
find backups -name 'agence-*.sql.gz' -mtime +30 -delete
echo "$(date '+%F %T') sauvegarde : $file"
