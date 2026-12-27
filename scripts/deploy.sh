#!/bin/sh
set -eu
umask 077
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
# Resolve code-owned versions and private .env without evaluating shell code.
if [ "${FLOWTORY_DEPLOY_CONFIGURED:-}" != 1 ]; then
  exec node "$ROOT/scripts/deployment.mts" sh "$ROOT/scripts/deploy.sh" "$@"
fi
cd "$ROOT"
command -v docker >/dev/null 2>&1 || { echo 'Install Docker with Compose v2 first.' >&2; exit 1; }
docker compose version >/dev/null
docker info >/dev/null 2>&1 || { echo 'Start Docker before deploying.' >&2; exit 1; }
case "${1:-up}" in
  up)
    mkdir -p "${FLOWTORY_PROJECTS_DIR:-./projects}"
    docker compose up --build --detach --wait --wait-timeout 180
    printf '\nFlowtory is ready at %s\n' "${FLOWTORY_PUBLIC_ORIGIN:-http://127.0.0.1:${FLOWTORY_HTTP_PORT:-4173}}"
    printf 'Retrieve your login token: docker compose exec flowtory cat /data/operator-token\n'
    ;;
  down) docker compose down ;;
  status) docker compose ps ;;
  logs) docker compose logs --follow --tail 100 flowtory ;;
  backup)
    [ "$#" -eq 2 ] || { echo 'Usage: ./scripts/deploy.sh backup /private/path/backup.tar.gz' >&2; exit 1; }
    [ ! -e "$2" ] && [ ! -e "$2.partial" ] || { echo 'Backup destination already exists.' >&2; exit 1; }
    # Briefly stop the service so SQLite, artifacts and checkout metadata share one offline boundary.
    docker compose stop --timeout 30 flowtory
    trap 'rm -f -- "$2.partial"' EXIT HUP INT TERM
    (set -C; docker compose run --rm --no-deps --entrypoint tar flowtory -C /data -czf - . > "$2.partial")
    tar -tzf "$2.partial" >/dev/null
    mv -- "$2.partial" "$2"
    trap - EXIT HUP INT TERM
    printf 'Private backup saved. Service remains stopped; run docker compose start flowtory when ready.\n'
    ;;
  restore)
    [ "$#" -eq 2 ] && [ -f "$2" ] || { echo 'Usage: ./scripts/deploy.sh restore /private/path/backup.tar.gz' >&2; exit 1; }
    [ -z "$(docker compose ps --status running --quiet flowtory)" ] || { echo 'Stop Flowtory before restoring.' >&2; exit 1; }
    # Fail closed on non-empty data. Never replace a user's database or repeat a prior run.
    docker compose run --rm --no-deps --entrypoint sh flowtory -c 'test -z "$(ls -A /data)" || { echo "Restore needs an empty data volume" >&2; exit 1; }; tar -xzf - -C /data' < "$2"
    printf 'Data restored. Restore runtime authentication separately and start with docker compose up -d.\n'
    ;;
  *) echo 'Usage: ./scripts/deploy.sh [up|down|status|logs|backup FILE|restore FILE]' >&2; exit 1 ;;
esac
