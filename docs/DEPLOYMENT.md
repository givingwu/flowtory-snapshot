# Deploy Flowtory

[English](DEPLOYMENT.md) · [简体中文](DEPLOYMENT.zh-CN.md)

This guide deploys one operator's Flowtory service. The application can execute commands and connect to developer tools, so place it on a machine and account you control.

## Quick start

Requires Docker Engine or Docker Desktop with Compose v2.20+.

```sh
git clone https://github.com/givingwu/flowtory-snapshot.git
cd flowtory-snapshot
./scripts/deploy.sh
```

The script builds the image, creates the project mount directory, starts the service, and waits for its health check. It does not configure cloud accounts or publish project code.

Open http://127.0.0.1:4173 and sign in using the generated token:

```sh
docker compose exec flowtory cat /data/operator-token
```

No default password is shipped. The token is generated once, stored with mode `0600`, and retained with the data volume. Browser sessions use an HttpOnly, SameSite cookie and expire after 12 hours. Restarting invalidates sessions. API writes also require the same-origin CSRF token.

## Runtime authentication

Both supported CLIs are installed with pinned versions in the image. Choose one:

```sh
docker compose exec flowtory codex login --device-auth
docker compose exec flowtory claude auth login
```

Follow that CLI's login instructions. Authentication and model availability belong to the provider account. Flowtory does not copy credentials from your host. The `runtime-home` volume persists the container account's home directory. Do not mount your entire host home, SSH directory or Docker socket.

If your account uses environment-based provider credentials, add only the required names through a private Compose override or secret manager. Never put values in workflows or commit them to this repository. Ordinary acceptance commands do not automatically inherit AI provider API keys.

## Local projects

Remote Git sources are cloned into the managed data volume. For local sources, the default mount is:

```text
host: ./projects/example-repo  →  container: /projects/example-repo
```

The repository needs a commit. Git must be able to update its own worktree metadata, so the mount must be writable by container UID 1000. Flowtory does not overwrite uncommitted source files. On Linux, use a project copy owned by that account rather than making a private repository world-writable.

The stock runtime contains Node, npm and Git. For Python, Go, Java or project-specific executables, extend the Dockerfile and install the required toolchain. Do not assume a command available on the host exists in the container.

## Ports and HTTPS

Copy the deployment options to a private `.env` file:

```dotenv
FLOWTORY_HTTP_PORT=4173
FLOWTORY_PUBLIC_ORIGIN=http://127.0.0.1:4173
FLOWTORY_PROJECTS_DIR=./projects
```

If you change the published port, change the public origin to match. Keep the host binding at `127.0.0.1` for SSH access:

```sh
ssh -L 4173:127.0.0.1:4173 user@server
```

For a public domain, terminate TLS with your existing reverse proxy. Set `FLOWTORY_PUBLIC_ORIGIN=https://flowtory.example.com`. Preserve the original Host header and turn off response buffering for SSE. Example Nginx location inside an HTTPS server:

```nginx
location / {
    proxy_pass http://127.0.0.1:4173;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 3600s;
}
```

The application validates the configured host and origin, rather than trusting forwarded host headers. It requires a token for network listeners and HTTPS for non-local public origins. Do not expose plain HTTP on a public interface. The authenticated `/api/health` includes diagnostics; its unauthenticated form reveals only readiness and schema version.

## Persistence and backup

Compose creates two named volumes:

| Volume | Contents |
| --- | --- |
| `data` | SQLite, artifacts, repository mirrors, run checkouts, operator token |
| `runtime-home` | CLI account authentication and runtime configuration |

Use one service instance per data volume. An OS-backed SQLite lease prevents concurrent writers and is released if the process crashes. Keep the volumes on local storage with reliable SQLite file locking.

An offline backup briefly stops Flowtory so its database and artifacts share one boundary:

```sh
./scripts/deploy.sh backup /private/backups/flowtory.tar.gz
docker compose start flowtory
```

The destination must not exist. The script leaves the service stopped if backup fails or succeeds. Finish or cancel running work before backing up. Runtime authentication is a separate volume: preserve it using your storage provider's private volume-backup procedure, or log in again after disaster recovery.

To restore into a **new, empty** data volume:

```sh
./scripts/deploy.sh restore /private/backups/flowtory.tar.gz
docker compose up -d --wait
```

Restore refuses a running service or non-empty data. Use archives produced by this deployment and keep the same container paths (`/data`, `/projects`). Local-source repositories referenced by a run are external to the data archive and must also be preserved. Missing repositories or artifacts make evidence unknown; they are not silently recreated or declared valid.

Do not use `docker compose down --volumes` unless you intend to delete the deployment's data and runtime accounts.

## Upgrades and shutdown

1. Complete or cancel active runs and make a private backup.
2. Pull the reviewed release or commit.
3. Run `./scripts/deploy.sh` to rebuild and wait for health.
4. Sign in again and inspect the run history.

An interrupted run never resumes its side effects automatically. Pending human approvals are revalidated against their operation and checkout snapshot. If a remote operation timed out, use explicit reconciliation to query its existing external ID instead of launching it again.

## Verify your installation

```sh
./scripts/deploy.sh status
npm run doctor                             # Native environment only
./scripts/build-image.sh -t flowtory:validation
npm run test:docker                         # Disposable test volumes only
```

The Docker test signs in, creates a real Git project, runs a real check, verifies restart persistence, backs up and restores into a fresh volume, and checks that restore cannot overwrite existing data. It does not call a model or deploy a business project.

For real-model acceptance, use `npm run test:real` or a dedicated fixture in your deployment. Provider-specific CI, deployment and monitoring adapters must be checked against the exact environment and credentials you choose.

## Configurable deployment and version sources

Deployment entry points require host Node.js 24+ to resolve configuration, plus Docker Compose.
Copy `.env.example` to `.env`, edit the private file, then run `./scripts/deploy.sh`.
Exported environment variables take precedence; the file is parsed, never executed as shell code.

Node defaults to `package.json` `engines.node`; Codex/Claude default to
`config.runtimeVersions`; the image tag defaults to `version`. Rebuild after upgrading code.
Override with `FLOWTORY_NODE_VERSION`, `FLOWTORY_CODEX_VERSION`,
`FLOWTORY_CLAUDE_VERSION`, or `FLOWTORY_IMAGE_TAG`. Build via `./scripts/build-image.sh`.

`FLOWTORY_PORT` controls the container listener. `FLOWTORY_HTTP_PORT` controls the
host port and defaults to the listener port. The public origin defaults to
`http://127.0.0.1:<host-port>`; set `FLOWTORY_PUBLIC_ORIGIN` explicitly for HTTPS.
See `.env.example` for bind address, project directory, concurrency, memory and PID limits.
For custom storage locations use a private Compose override, preserving container paths.
For direct Compose commands use `node scripts/deployment.mts docker compose config`
or `node scripts/deployment.mts docker compose up -d --build` to resolve the same defaults.
