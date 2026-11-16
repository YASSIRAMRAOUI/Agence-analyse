# Shared by the scripts of deploy/shared-host/ (sourced from that folder).
IMAGE=agence-analyse-app
BUILDER=agence-builder
# The image is built in a builder of its own, limited to half the host: the
# other projects keep the rest, even while the tests and `next build` run.
BUILDER_LIMITS="cpu-period=100000,cpu-quota=400000,memory=4g,memory-swap=4g"

# Creates the limited builder (a BuildKit container) if it is not there yet.
ensure_builder() {
  docker buildx inspect "$BUILDER" >/dev/null 2>&1 ||
    docker buildx create --name "$BUILDER" --driver docker-container --driver-opt "$BUILDER_LIMITS" >/dev/null
}

# Builds the image of the checked-out commit (the build runs the lint and the tests) and prints its tag.
build_image() {
  local tag
  tag=$(git -C ../.. rev-parse --short HEAD)
  ensure_builder
  echo "== Construction de l'image $IMAGE:$tag" >&2
  docker buildx build --builder "$BUILDER" --load -t "$IMAGE:$tag" ../.. >&2
  # Keeps the builder's cache in bounds (this builder only), and stops it until
  # the next build: idle, it would still hold memory the other projects can use.
  docker buildx prune --builder "$BUILDER" --force --max-used-space 6gb >/dev/null 2>&1 || true
  docker buildx stop "$BUILDER" >/dev/null 2>&1 || true
  echo "$tag"
}

# Puts an image in service as "current", keeps the previous one for a rollback
# and removes the older images of the app (never another project's).
release() {
  local tag=$1 previous
  previous=$(cat .current-tag 2>/dev/null || echo "")
  docker tag "$IMAGE:$tag" "$IMAGE:current"
  docker compose up -d --wait
  [ -n "$previous" ] && [ "$previous" != "$tag" ] && echo "$previous" > .previous-tag
  echo "$tag" > .current-tag
  local keep
  keep="current|$tag|$(cat .previous-tag 2>/dev/null || echo "")"
  # `|| true`: no older image is not a failure.
  { docker image ls "$IMAGE" --format '{{.Tag}}' | grep -vxE "$keep" || true; } | while read -r old; do
    docker image rm "$IMAGE:$old" >/dev/null 2>&1 || true
  done
}

# Timers of the project: the nightly backup and the continuous deployment.
install_units() {
  local here
  here=$(pwd)
  cat > /etc/systemd/system/agence-backup.service <<UNIT
[Unit]
Description=Backs up the agence-analyse database

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $here/backup.sh
StandardOutput=append:/var/log/agence-backup.log
StandardError=append:/var/log/agence-backup.log
UNIT
  cat > /etc/systemd/system/agence-backup.timer <<UNIT
[Unit]
Description=Nightly backup of the agence-analyse database

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  cat > /etc/systemd/system/agence-deploy.service <<UNIT
[Unit]
Description=Deploys agence-analyse when main moves on GitHub
After=network-online.target docker.service

[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/bash $here/auto-deploy.sh
StandardOutput=append:/var/log/agence-deploy.log
StandardError=append:/var/log/agence-deploy.log
UNIT
  cat > /etc/systemd/system/agence-deploy.timer <<UNIT
[Unit]
Description=Checks GitHub for a new version of agence-analyse every 2 minutes

[Timer]
OnBootSec=5min
OnUnitInactiveSec=2min

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now agence-backup.timer agence-deploy.timer >/dev/null 2>&1
}
