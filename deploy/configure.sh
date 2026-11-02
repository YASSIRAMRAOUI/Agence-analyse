#!/usr/bin/env bash
# Creates deploy/.env (domain, login, generated database password) if it does not exist yet.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] && exit 0

echo "== Configuration"
read -rp "Nom de domaine (ex. agence.yassir-amraoui.com) : " DOMAIN
read -rp "Identifiant pour se connecter au site : " AUTH_USER
while true; do
  read -rsp "Mot de passe (12 caractères minimum) : " AUTH_PASSWORD; echo
  read -rsp "Confirmez le mot de passe : " AUTH_CONFIRM; echo
  if [ "$AUTH_PASSWORD" = "$AUTH_CONFIRM" ] && [ "${#AUTH_PASSWORD}" -ge 12 ]; then break; fi
  echo "Les mots de passe diffèrent ou sont trop courts, recommencez."
done
# bcrypt hash by Caddy's tool, through Docker or, on a k3s server without Docker, through k3s's containerd.
if command -v docker >/dev/null 2>&1; then
  AUTH_HASH=$(docker run --rm caddy:2-alpine caddy hash-password --plaintext "$AUTH_PASSWORD")
else
  k3s ctr -n agence-tools images pull docker.io/library/caddy:2-alpine >/dev/null
  AUTH_HASH=$(k3s ctr -n agence-tools run --rm docker.io/library/caddy:2-alpine "agence-hash-$$" caddy hash-password --plaintext "$AUTH_PASSWORD")
fi
umask 077
cat > .env <<EOF
DOMAIN=$DOMAIN
AUTH_USER=$AUTH_USER
AUTH_HASH='$AUTH_HASH'
POSTGRES_PASSWORD=$(openssl rand -hex 24)
EOF
echo "Configuration enregistrée dans deploy/.env"
