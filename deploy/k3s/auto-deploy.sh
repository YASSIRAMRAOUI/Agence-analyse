#!/usr/bin/env bash
# Continuous deployment, pulled by the server: when main has moved on GitHub,
# backs up the database and deploys it (update.sh). The image build runs the
# lint and the tests, so a commit that fails them stops before the rollout.
# Run every 2 minutes by the agence-deploy timer (install.sh sets it up);
# its log: /var/log/agence-deploy.log.
set -euo pipefail
cd "$(dirname "$0")/.."
git -C .. fetch -q origin main
target=$(git -C .. rev-parse origin/main)
# The commit last tried, deployed or not: a failing one is not built again every 2 minutes.
last=$(cat k3s/.last-deploy 2>/dev/null || git -C .. rev-parse HEAD)
[ "$target" = "$last" ] && exit 0
echo "$target" > k3s/.last-deploy
echo "$(date '+%F %T') déploiement de ${target:0:7} : $(git -C .. log -1 --format=%s "$target")"
if bash k3s/backup.sh && bash k3s/update.sh; then
  echo "$(date '+%F %T') déployé ${target:0:7}"
else
  echo "$(date '+%F %T') ÉCHEC du déploiement de ${target:0:7} : le site garde la version précédente" >&2
  exit 1
fi
