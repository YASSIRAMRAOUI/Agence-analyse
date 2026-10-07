#!/usr/bin/env bash
# First installation on an Ubuntu/Debian server, run as root from the cloned repository:
#   bash deploy/install.sh
# Safe to run again: it keeps an existing deploy/.env.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "== Installation de Docker"
  curl -fsSL https://get.docker.com | sh
fi

# Some server images ship Docker without the Compose plugin.
if ! docker compose version >/dev/null 2>&1; then
  echo "== Installation de Docker Compose"
  apt-get update -qq || true
  if ! { apt-get install -y -qq docker-compose-v2 || apt-get install -y -qq docker-compose-plugin; } >/dev/null 2>&1; then
    mkdir -p /usr/local/lib/docker/cli-plugins
    curl -fsSL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)" \
      -o /usr/local/lib/docker/cli-plugins/docker-compose
    chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
  fi
  docker compose version
fi

if [ ! -f .env ]; then
  echo "== Configuration"
  read -rp "Nom de domaine (ex. agence.yassir-amraoui.com) : " DOMAIN
  read -rp "Identifiant pour se connecter au site : " AUTH_USER
  while true; do
    read -rsp "Mot de passe (12 caractères minimum) : " AUTH_PASSWORD; echo
    read -rsp "Confirmez le mot de passe : " AUTH_CONFIRM; echo
    if [ "$AUTH_PASSWORD" = "$AUTH_CONFIRM" ] && [ "${#AUTH_PASSWORD}" -ge 12 ]; then break; fi
    echo "Les mots de passe diffèrent ou sont trop courts, recommencez."
  done
  AUTH_HASH=$(docker run --rm caddy:2-alpine caddy hash-password --plaintext "$AUTH_PASSWORD")
  umask 077
  cat > .env <<EOF
DOMAIN=$DOMAIN
AUTH_USER=$AUTH_USER
AUTH_HASH='$AUTH_HASH'
POSTGRES_PASSWORD=$(openssl rand -hex 24)
EOF
  echo "Configuration enregistrée dans deploy/.env"
fi

if command -v ufw >/dev/null 2>&1; then
  echo "== Pare-feu : SSH, HTTP et HTTPS uniquement"
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw --force enable >/dev/null
fi

echo "== Construction et démarrage (quelques minutes la première fois)"
docker compose up -d --build

echo "== Sauvegarde quotidienne de la base à 02:30"
chmod +x backup.sh update.sh
(crontab -l 2>/dev/null | grep -v "agence-backup" || true; echo "30 2 * * * $(pwd)/backup.sh >> /var/log/agence-backup.log 2>&1 # agence-backup") | crontab -

DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo
echo "Terminé. Ouvrez https://$DOMAIN (le certificat HTTPS peut prendre une minute)."
