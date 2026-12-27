#!/bin/sh
set -eu
umask 077
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
DIRECTORY=$(mktemp -d "${TMPDIR:-/tmp}/flowtory-k8s-check.XXXXXX")
trap 'rm -rf -- "$DIRECTORY"' EXIT HUP INT TERM
VALIDATOR=${FLOWTORY_KUBECONFORM_IMAGE:-ghcr.io/yannh/kubeconform@sha256:faffaf43f95aa6425306e1ab8d6fcad72acb9049158f38e574c085ea1ec0f64e}
VERSION=${FLOWTORY_K8S_VERSION:-1.34.0}
"$ROOT/scripts/k8s.sh" render > "$DIRECTORY/default.yaml"
FLOWTORY_IMAGE=registry.example.com/team/flowtory:checked FLOWTORY_NAMESPACE=flowtory-check FLOWTORY_PUBLIC_ORIGIN=https://flowtory.example.com "$ROOT/scripts/k8s.sh" render > "$DIRECTORY/custom.yaml"
for file in "$ROOT"/deploy/kubernetes/*.example.yaml; do
  printf '\n---\n' >> "$DIRECTORY/examples.yaml"
  cat "$file" >> "$DIRECTORY/examples.yaml"
done
for file in "$DIRECTORY/default.yaml" "$DIRECTORY/custom.yaml" "$DIRECTORY/examples.yaml"; do
  docker run --rm -i "$VALIDATOR" -strict -summary -kubernetes-version "$VERSION" < "$file"
done
if FLOWTORY_IMAGE='invalid image' "$ROOT/scripts/k8s.sh" render > /dev/null 2>&1; then
  echo 'Invalid image was not rejected' >&2; exit 1
fi
if FLOWTORY_PUBLIC_ORIGIN='https://example.com/path' "$ROOT/scripts/k8s.sh" render > /dev/null 2>&1; then
  echo 'Invalid origin was not rejected' >&2; exit 1
fi
printf 'Kubernetes manifests validated locally; no cluster was contacted.\n'
