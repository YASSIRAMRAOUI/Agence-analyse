#!/usr/bin/env bash
# Installs agence-analyse on a host shared with other projects, from the cloned
# repository: bash deploy/shared-host/install.sh
# PostgreSQL and the app run as the Compose project "agence-analyse" (own
# network, CPU and memory limits); the app listens on 127.0.0.1:8201 only
# (agence-analyse's range on the host: 8201-8299), for the host's Caddy (see
# agence.caddy.example). Nothing else on the host is touched: no port 80/443,
# no firewall, no global Docker cleanup. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

if [ ! -f .env ]; then
  echo "== Configuration (.env, mot de passe de la base généré)"
  umask 077
  printf 'POSTGRES_PASSWORD=%s\nAPP_PORT=8201\n' "$(openssl rand -hex 24)" > .env
fi

docker compose up -d --wait db
tag=$(build_image)
release "$tag"
echo "== Sauvegarde chaque nuit à 02:30, déploiement continu toutes les 2 minutes"
install_units

echo
echo "Terminé. L'application répond sur 127.0.0.1:$(grep -oP '^APP_PORT=\K.*' .env || echo 8201)."
echo "Reste : /etc/caddy/sites/agence.caddy (modèle : agence.caddy.example)."
