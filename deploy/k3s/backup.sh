#!/usr/bin/env bash
# Dumps the database to deploy/backups/ and keeps 30 days (run nightly by cron).
# Restore: gunzip -c backups/<file>.sql.gz | kubectl -n agence-analyse exec -i deploy/postgres -- psql -U agenc -d agenc
set -euo pipefail
cd "$(dirname "$0")/.."
. k3s/lib.sh
mkdir -p backups
file="backups/agence-$(date +%F_%H%M).sql.gz"
kubectl -n "$NAMESPACE" exec deploy/postgres -- pg_dump -U agenc -d agenc | gzip > "$file"
find backups -name 'agence-*.sql.gz' -mtime +30 -delete
echo "$(date '+%F %T') sauvegarde : $file"
