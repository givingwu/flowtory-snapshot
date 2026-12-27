#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
if [ "${FLOWTORY_DEPLOY_CONFIGURED:-}" != 1 ]; then
  exec node "$ROOT/scripts/deployment.mts" sh "$ROOT/scripts/build-image.sh" "$@"
fi
exec docker build --build-arg "NODE_VERSION=$FLOWTORY_NODE_VERSION" \
  --build-arg "CODEX_VERSION=$FLOWTORY_CODEX_VERSION" \
  --build-arg "CLAUDE_VERSION=$FLOWTORY_CLAUDE_VERSION" "$@" "$ROOT"
