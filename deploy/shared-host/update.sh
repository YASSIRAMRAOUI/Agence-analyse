#!/usr/bin/env bash
# Deploys the latest version of main: bash deploy/shared-host/update.sh
# The image build runs the lint and the tests: if they fail, the app in service
# is left as it is.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
git -C ../.. pull --ff-only
tag=$(build_image)
release "$tag"
echo "Mise à jour terminée ($tag)."
