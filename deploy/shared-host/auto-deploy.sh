#!/usr/bin/env bash
# Continuous deployment, pulled by the server: when main has moved on GitHub,
# backs up the database and deploys it (update.sh). A commit that fails the
# lint or the tests stops at the build: the site keeps the previous version.
# Run every 2 minutes by agence-deploy.timer; log: /var/log/agence-deploy.log.
set -euo pipefail
cd "$(dirname "$0")"
git -C ../.. fetch -q origin main
target=$(git -C ../.. rev-parse origin/main)
# The commit last tried, deployed or not: a failing one is not built again every 2 minutes.
last=$(cat .last-deploy 2>/dev/null || git -C ../.. rev-parse HEAD)
[ "$target" = "$last" ] && exit 0
echo "$target" > .last-deploy
echo "$(date '+%F %T') déploiement de ${target:0:7} : $(git -C ../.. log -1 --format=%s "$target")"
if bash backup.sh && bash update.sh; then
  echo "$(date '+%F %T') déployé ${target:0:7}"
else
  echo "$(date '+%F %T') ÉCHEC du déploiement de ${target:0:7} : le site garde la version précédente" >&2
  exit 1
fi
