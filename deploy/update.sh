#!/usr/bin/env bash
# Deploys the latest version of the code: bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
cd deploy
docker compose up -d --build
docker image prune -f >/dev/null
echo "Mise à jour terminée."
