#!/usr/bin/env bash
# Replaces the database with a backup: bash restore.sh <file.sql.gz>
# Backs up the current database first, stops the app while the data is
# replaced, then starts it again. The tables are counted at the end.
set -euo pipefail
cd "$(dirname "$0")"
file=${1:?usage: bash restore.sh <file.sql.gz>}
gzip -t "$file"

docker compose up -d --wait db
if docker compose exec -T db psql -U agenc -d agenc -tAc "select 1 from pg_tables where schemaname = 'public' limit 1" | grep -q 1; then
  echo "== Sauvegarde de la base actuelle avant de la remplacer"
  bash backup.sh
fi
docker compose stop app 2>/dev/null || true
echo "== Remplacement de la base par $file"
docker compose exec -T db dropdb -U agenc --if-exists agenc
docker compose exec -T db createdb -U agenc agenc
gunzip -c "$file" | docker compose exec -T db psql -U agenc -d agenc -q -v ON_ERROR_STOP=1 >/dev/null
docker compose up -d --wait app
docker compose exec -T db psql -U agenc -d agenc -tA <<'SQL'
select relname || '=' || (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I', relname), false, true, '')))[1]::text
from pg_class c join pg_namespace s on s.oid = c.relnamespace
where s.nspname = 'public' and c.relkind = 'r' order by relname;
SQL
echo "Restauration terminée."
