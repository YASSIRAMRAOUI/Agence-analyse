#!/usr/bin/env bash
# Deploys the latest version of the code on k3s: bash deploy/k3s/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
. k3s/lib.sh
git -C .. pull --ff-only
IMAGE=$(build_and_import)
kubectl -n "$NAMESPACE" set image deploy/app app="$IMAGE"
kubectl -n "$NAMESPACE" rollout status deploy/app --timeout=300s
remove_old_images "$IMAGE"
echo "Mise à jour terminée."
