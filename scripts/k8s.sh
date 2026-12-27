#!/bin/sh
set -eu
umask 077
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
# Resolve code-owned versions and private .env without evaluating shell code.
if [ "${FLOWTORY_DEPLOY_CONFIGURED:-}" != 1 ]; then
  exec node "$ROOT/scripts/deployment.mts" sh "$ROOT/scripts/k8s.sh" "$@"
fi
ACTION=${1:-render}
NAMESPACE=${FLOWTORY_NAMESPACE:-flowtory}
ORIGIN=${FLOWTORY_PUBLIC_ORIGIN:-http://127.0.0.1:4173}
IMAGE=${FLOWTORY_IMAGE:-flowtory:${FLOWTORY_IMAGE_TAG}}
PORT=$FLOWTORY_PORT
SERVICE_PORT=$FLOWTORY_HTTP_PORT
CONCURRENCY=${FLOWTORY_MAX_CONCURRENT_RUNS:-2}
case "$CONCURRENCY" in ''|*[!0-9]*|0) echo 'Use a positive concurrency limit.' >&2; exit 1 ;; esac
case "$NAMESPACE" in ''|*[!a-z0-9-]*|-*|*-) echo 'Use a lowercase Kubernetes namespace.' >&2; exit 1 ;; esac
case "$IMAGE" in ''|*[!a-zA-Z0-9_./:@-]*) echo 'Use an explicit image reference without whitespace.' >&2; exit 1 ;; esac
# These origin forms are also checked by the application. No paths, credentials or YAML metacharacters.
printf '%s\n' "$ORIGIN" | grep -Eq '^(https://[a-zA-Z0-9.-]+(:[0-9]+)?|http://(127\.0\.0\.1|localhost)(:[0-9]+)?)$' || { echo 'Use an HTTPS origin, or a loopback HTTP origin for port-forward.' >&2; exit 1; }
command -v kubectl >/dev/null 2>&1 || { echo 'Install kubectl to render or apply the manifests.' >&2; exit 1; }
DIRECTORY=$(mktemp -d "${TMPDIR:-/tmp}/flowtory-k8s.XXXXXX")
trap 'rm -rf -- "$DIRECTORY"' EXIT HUP INT TERM
cp "$ROOT"/deploy/kubernetes/*.yaml "$DIRECTORY/"
# Work on a private copy. Never edit the checked-in deployment or an existing kubeconfig.
# Image references can contain slashes; use a separate safe delimiter instead.
sed "s|flowtory:local|$IMAGE|" "$ROOT/deploy/kubernetes/deployment.yaml" > "$DIRECTORY/deployment.yaml"
sed "s|FLOWTORY_PUBLIC_ORIGIN: http://127.0.0.1:4173|FLOWTORY_PUBLIC_ORIGIN: $ORIGIN|" "$DIRECTORY/configmap.yaml" > "$DIRECTORY/configmap.tmp"
mv "$DIRECTORY/configmap.tmp" "$DIRECTORY/configmap.yaml"
sed -e "s|FLOWTORY_PORT: \"4173\"|FLOWTORY_PORT: \"$PORT\"|" \
    -e "s|FLOWTORY_MAX_CONCURRENT_RUNS: \"2\"|FLOWTORY_MAX_CONCURRENT_RUNS: \"$CONCURRENCY\"|" \
    "$DIRECTORY/configmap.yaml" > "$DIRECTORY/configmap.tmp"
mv "$DIRECTORY/configmap.tmp" "$DIRECTORY/configmap.yaml"
sed "s|containerPort: 4173|containerPort: $PORT|" "$DIRECTORY/deployment.yaml" > "$DIRECTORY/deployment.tmp"
mv "$DIRECTORY/deployment.tmp" "$DIRECTORY/deployment.yaml"
sed "s|port: 4173|port: $SERVICE_PORT|" "$DIRECTORY/service.yaml" > "$DIRECTORY/service.tmp"
mv "$DIRECTORY/service.tmp" "$DIRECTORY/service.yaml"
sed "s|namespace: flowtory|namespace: $NAMESPACE|" "$DIRECTORY/kustomization.yaml" > "$DIRECTORY/kustomization.tmp"
mv "$DIRECTORY/kustomization.tmp" "$DIRECTORY/kustomization.yaml"
sed "s|name: flowtory|name: $NAMESPACE|" "$DIRECTORY/namespace.yaml" > "$DIRECTORY/namespace.tmp"
mv "$DIRECTORY/namespace.tmp" "$DIRECTORY/namespace.yaml"
kubectl kustomize "$DIRECTORY" > "$DIRECTORY/rendered.yaml"
case "$ACTION" in
  render) cat "$DIRECTORY/rendered.yaml" ;;
  apply)
    [ -n "${FLOWTORY_IMAGE:-}" ] || { echo 'Set FLOWTORY_IMAGE to an image available to your cluster.' >&2; exit 1; }
    kubectl apply -f "$DIRECTORY/rendered.yaml"
    kubectl -n "$NAMESPACE" rollout status deployment/flowtory --timeout=180s
    printf 'Ready. Run: kubectl -n %s port-forward service/flowtory %s:%s\n' "$NAMESPACE" "$SERVICE_PORT" "$SERVICE_PORT"
    ;;
  *) echo 'Usage: ./scripts/k8s.sh [render|apply]' >&2; exit 1 ;;
esac
