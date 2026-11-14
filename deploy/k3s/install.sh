#!/usr/bin/env bash
# Installs the app on a server running k3s, from the cloned repository:
#   bash deploy/k3s/install.sh
# The app and its PostgreSQL run in the "agence-analyse" namespace. The
# cluster's Traefik serves https://$DOMAIN behind a login; cert-manager
# provides the certificate (installed with a Let's Encrypt issuer if the
# cluster has none). BuildKit builds the image. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
. k3s/lib.sh

bash configure.sh
set -a; . ./.env; set +a

# A previous standalone install (deploy/install.sh) is not needed alongside k3s.
if docker compose ps -q 2>/dev/null | grep -q .; then
  echo "== Arrêt de l'installation Docker Compose précédente"
  docker compose down
fi

install_buildkit
install_cert_manager
ISSUER=${ISSUER:-$(kubectl get clusterissuer -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}' | grep -i prod | head -n1 || true)}
ISSUER=${ISSUER:-$(kubectl get clusterissuer -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true)}
if [ -z "$ISSUER" ]; then
  echo "Aucun ClusterIssuer cert-manager trouvé (kubectl get clusterissuer)." >&2
  exit 1
fi
# grep reads everything (no -q): stopping early would fail kubectl, and the pipe with it (pipefail).
if ! kubectl api-resources --api-group=traefik.io -o name | grep '^middlewares' >/dev/null; then
  echo "Traefik (API traefik.io) introuvable : il faut k3s 1.27 ou plus récent." >&2
  exit 1
fi
echo "== Certificat via le ClusterIssuer « $ISSUER »"

IMAGE=$(build_and_import)

echo "== Déploiement dans le namespace $NAMESPACE"
kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "$NAMESPACE" create secret generic agence-secrets \
  --from-literal=postgres-password="$POSTGRES_PASSWORD" \
  --from-literal=database-url="postgres://agenc:$POSTGRES_PASSWORD@postgres:5432/agenc" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "$NAMESPACE" create secret generic basic-auth \
  --from-literal=users="$AUTH_USER:$AUTH_HASH" \
  --dry-run=client -o yaml | kubectl apply -f -
write_site "$IMAGE"
kubectl apply -k k3s/site
kubectl -n "$NAMESPACE" rollout status deploy/postgres --timeout=300s
kubectl -n "$NAMESPACE" rollout status deploy/app --timeout=300s
remove_old_images "$IMAGE"

if command -v crontab >/dev/null 2>&1; then
  echo "== Sauvegarde quotidienne de la base à 02:30"
  chmod +x k3s/backup.sh k3s/update.sh
  (crontab -l 2>/dev/null | grep -v "agence-backup" || true; echo "30 2 * * * $(pwd)/k3s/backup.sh >> /var/log/agence-backup.log 2>&1 # agence-backup") | crontab -
fi
echo "== Déploiement continu : un push sur main est en ligne quelques minutes après"
install_auto_deploy

echo
echo "Terminé. Ouvrez https://$DOMAIN (le certificat peut prendre une à deux minutes)."
echo "État du certificat : kubectl -n $NAMESPACE get certificate"
