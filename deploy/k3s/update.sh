#!/usr/bin/env bash
# Deploys the latest version of the code on k3s: bash deploy/k3s/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
. k3s/lib.sh
git -C .. pull --ff-only
set -a; . ./.env; set +a
# The certificate issuer stays the one install.sh chose.
ISSUER=$(kubectl -n "$NAMESPACE" get ingress app -o jsonpath='{.metadata.annotations.cert-manager\.io/cluster-issuer}')
IMAGE=$(build_and_import)
write_site "$IMAGE"
kubectl apply -k k3s/site
kubectl -n "$NAMESPACE" rollout status deploy/app --timeout=300s
remove_old_images "$IMAGE"
echo "Mise à jour terminée."
