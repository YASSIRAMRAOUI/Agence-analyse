# Shared by the k3s scripts (sourced from deploy/).
export PATH="/usr/local/bin:$PATH"
NAMESPACE=agence-analyse
# Command that imports an image archive into the cluster's containerd.
CTR=${CTR:-k3s ctr}
# BuildKit builds the image (no Docker needed); host networking, so it adds no firewall rules.
BUILDKIT_VERSION=v0.34.1
BUILDKIT_ADDR=unix:///run/buildkit/buildkitd.sock
CERT_MANAGER_VERSION=v1.21.3

# Installs BuildKit as a systemd service, if it is not there yet.
install_buildkit() {
  if [ ! -x /usr/local/bin/buildkitd ]; then
    echo "== Installation de BuildKit $BUILDKIT_VERSION"
    curl -fsSL "https://github.com/moby/buildkit/releases/download/$BUILDKIT_VERSION/buildkit-$BUILDKIT_VERSION.linux-$(dpkg --print-architecture).tar.gz" |
      tar -xz -C /usr/local bin/buildctl bin/buildkitd bin/buildkit-runc
  fi
  if [ ! -f /etc/systemd/system/buildkit.service ]; then
    cat > /etc/systemd/system/buildkit.service <<UNIT
[Unit]
Description=BuildKit (builds the agence-analyse image)
After=network-online.target

[Service]
ExecStart=/usr/local/bin/buildkitd --addr $BUILDKIT_ADDR --oci-worker-net=host --oci-worker-binary=/usr/local/bin/buildkit-runc
Restart=on-failure

[Install]
WantedBy=multi-user.target
UNIT
    systemctl daemon-reload
  fi
  systemctl enable --now buildkit >/dev/null 2>&1
}

# Installs cert-manager and a Let's Encrypt ClusterIssuer when the cluster has no issuer yet.
install_cert_manager() {
  if ! kubectl get crd clusterissuers.cert-manager.io >/dev/null 2>&1; then
    echo "== Installation de cert-manager $CERT_MANAGER_VERSION"
    kubectl apply -f "https://github.com/cert-manager/cert-manager/releases/download/$CERT_MANAGER_VERSION/cert-manager.yaml"
    kubectl -n cert-manager rollout status deploy/cert-manager-webhook --timeout=300s
  fi
  if [ -z "$(kubectl get clusterissuer -o name 2>/dev/null)" ]; then
    # The webhook may need a few more seconds before it accepts the issuer.
    for _ in $(seq 1 30); do kubectl apply -f k3s/cluster/letsencrypt.yaml 2>/dev/null && return; sleep 5; done
    kubectl apply -f k3s/cluster/letsencrypt.yaml
  fi
}

# Builds the app image, imports it into k3s and prints its reference.
build_and_import() {
  local image
  image="docker.io/library/agence-analyse-app:$(git -C .. rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
  echo "== Construction de l'image (${image##*:})" >&2
  buildctl --addr "$BUILDKIT_ADDR" build --frontend dockerfile.v0 --local context=.. --local dockerfile=.. \
    --output "type=docker,name=$image" | $CTR -n k8s.io images import - >&2
  echo "$image"
}

# Removes the app images the cluster no longer uses (keeps the given one).
remove_old_images() {
  local keep=$1
  { $CTR -n k8s.io images ls -q | grep 'agence-analyse-app:' | grep -vF "$keep" || true; } | while read -r image; do
    $CTR -n k8s.io images rm "$image" >/dev/null 2>&1 || true
  done
}

# Writes k3s/site/kustomization.yaml: the manifests with this server's domain,
# certificate issuer and image (not committed). Expects DOMAIN and ISSUER.
write_site() {
  local image=$1
  mkdir -p k3s/site
  cat > k3s/site/kustomization.yaml <<SITE
# Written by deploy/k3s/install.sh and update.sh for this server; not committed.
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../manifests
images:
  - name: agence-analyse-app
    newName: ${image%:*}
    newTag: ${image##*:}
patches:
  - target: { kind: Ingress, name: app }
    patch: |-
      - { op: replace, path: /spec/rules/0/host, value: "$DOMAIN" }
      - { op: replace, path: /spec/tls/0/hosts/0, value: "$DOMAIN" }
      - { op: replace, path: /metadata/annotations/cert-manager.io~1cluster-issuer, value: "$ISSUER" }
SITE
}

# Runs auto-deploy.sh every 2 minutes (systemd timer agence-deploy).
install_auto_deploy() {
  cat > /etc/systemd/system/agence-deploy.service <<UNIT
[Unit]
Description=Deploys agence-analyse when main moves on GitHub
After=network-online.target k3s.service

[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/bash $(pwd)/k3s/auto-deploy.sh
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
  systemctl enable --now agence-deploy.timer >/dev/null 2>&1
}
