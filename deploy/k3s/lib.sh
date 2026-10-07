# Shared by the k3s scripts (sourced from deploy/).
export PATH="/usr/local/bin:$PATH"
NAMESPACE=agence-analyse
# Command that imports an image archive into the cluster's containerd.
CTR=${CTR:-k3s ctr}

# Builds the app image, imports it into k3s and prints its reference.
build_and_import() {
  local tag
  tag="$(git -C .. rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
  echo "== Construction de l'image ($tag)" >&2
  docker build -t "agence-analyse-app:$tag" .. >&2
  docker save "agence-analyse-app:$tag" | $CTR -n k8s.io images import - >&2
  docker image rm "agence-analyse-app:$tag" >/dev/null 2>&1 || true
  echo "docker.io/library/agence-analyse-app:$tag"
}

# Removes the app images the cluster no longer uses (keeps the given one).
remove_old_images() {
  local keep=$1
  { $CTR -n k8s.io images ls -q | grep 'agence-analyse-app:' | grep -vF "$keep" || true; } | while read -r image; do
    $CTR -n k8s.io images rm "$image" >/dev/null 2>&1 || true
  done
}
