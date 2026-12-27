# Flowtory

> This is the Flowtory source snapshot used by [Workhub](https://github.com/givingwu/workhub), exported from `0cddb3c615df25a892c203e69fddc1bec462c082`. Only repository links and this note have changed. The implementation is preserved for reference.

**A workbench for AI-assisted software delivery, with a workflow you control and evidence you can inspect.**

[English](README.md) · [简体中文](README.zh-CN.md)

Give Flowtory a Git repository and a task. Choose the steps, review the plan, approve changes, and watch the work run in an isolated checkout. You get the patch, command output, model reports, and an acceptance result with its limitations.

```text
Project + task → analysis → your approval → implementation → checks → independent review
                                                                         ↓
                                                            diff, logs and evidence
```

Flowtory runs on your computer or a Docker server. It uses your Codex or Claude Code CLI account. Command-only workflows work without a model account.

## Start with Docker

Install Docker with Compose, then:

```sh
git clone https://github.com/givingwu/flowtory-snapshot.git
cd flowtory-snapshot
./scripts/deploy.sh
```

Open **http://127.0.0.1:4173**. Retrieve the generated operator token and use it on the sign-in page:

```sh
docker compose exec flowtory cat /data/operator-token
```

The image includes Git, Node.js, Codex CLI and Claude Code CLI. Authenticate the runtime you want to use:

```sh
docker compose exec flowtory codex login --device-auth
# Or:
docker compose exec flowtory claude auth login
```

Model access depends on your provider account and may incur charges. Credentials stay in a separate persistent runtime-home volume; they are never bundled into the image.

**On a remote server:** keep the default loopback binding and connect through SSH:

```sh
ssh -L 4173:127.0.0.1:4173 user@your-server
```

Then open the same local URL. For a domain with HTTPS, custom ports, backups and upgrades, see the [deployment guide](docs/DEPLOYMENT.md).

## Kubernetes

Manifests and an opt-in install script are included. Start by rendering them locally; this does not contact or deploy to a cluster:

```sh
./scripts/k8s.sh render > flowtory.yaml
```

When you are ready, build/push an image to your registry and set `FLOWTORY_IMAGE` before running `./scripts/k8s.sh apply`. The deployment uses one replica, persistent volumes, non-root security settings and a Recreate upgrade strategy. See the [Kubernetes guide](deploy/kubernetes/README.md) for storage, TLS, backups and validation.

## Run your first task

1. **Add a Project.** Use an HTTPS/SSH Git remote, or a local Git repository with at least one commit. In Docker, put local repositories in the host's `projects/` folder and select `/projects/your-repo` in Flowtory.
2. **Choose a Workflow.** Start with the built-in feature or bug-fix flow. Add, reorder or configure steps in the editor. Pick the Bot and runtime for AI steps.
3. **Describe the task and acceptance checks.** Commands are JSON argument arrays, for example `["npm", "test"]`. Add an explicit preparation command such as `["npm", "ci"]` if the checkout needs dependencies.
4. **Preview and confirm.** The preview fixes the commit, task, workflow and commands. Approve the proposed change when the run reaches its human gate.
5. **Review the result.** Inspect the diff, logs and per-condition evidence. `Pass`, `Fail` and `Review` describe acceptance; a finished process alone does not prove the task is correct.

Your source files are kept separate from the execution checkout. Uncommitted source changes are not copied into runs. Nothing pushes, merges or deploys simply because a run passes.

### Dispatch Bots with ReAct

In **Start a run → Workflow**, choose **Main Agent · ReAct**. Supply a goal, repository and acceptance criteria; no workflow design is required. Alternatively, enable ReAct in the workflow editor and save a new revision. The static steps are inactive in this mode. Existing immutable revisions are not overwritten.

The Main Agent shares only the verifier’s CLI and model settings. It works outside the checkout with no tools, Skills or MCP bindings. Each turn it sees the active Bot roster frozen at launch, assignments, results and current evidence. It can delegate, revisit or skip Bots. For example, a passing check can go straight to independent review, while a failure may call for a repair Bot and a new check. The timeline records the actual assignments and reasons.

Checks use the verifier’s command allowlist. Each check and edit needs fresh approval; executable Skills and external tools retain their capability controls. Only current evidence and independent review can establish Pass. A blocked task can stop early, and the run allows at most 12 assignments.

## What you can build

| Need | Supported behavior |
| --- | --- |
| AI development | Codex and Claude CLI adapters, scoped repository tools, frozen Bot instructions and Skills |
| Multi-project work | Preview and stage two to eight repositories together; each keeps its own checkout, approval and verification |
| Reusable methods | Versioned workflows, independent copies, step editing and immutable run inputs |
| Verification | Real command execution, structured test reports, independent review and snapshot freshness |
| Controlled execution | Human approvals, cancellation, bounded run concurrency, conditional branches, read-only parallel analysis and bounded read-only loops |
| Integrations | stdio/HTTP MCP tools; separate approvals for executable Skills and mutating external calls |
| Delivery | Explicit CI, deployment, release, rollback and observation commands, with external IDs and recorded results |
| Daily operation | SQLite persistence, event replay, restart recovery, authenticated Docker access and offline backup/restore |
| Interface | English and Simplified Chinese, light/dark themes, readable reports and run history |

CI and production steps use **commands you configure**. They do not automatically discover your infrastructure or inherit publishing rights. See [workflow examples](docs/WORKFLOWS.md) and the [API reference](docs/API.md).

## Run without Docker

Requires **Node.js 26.13.1+**, npm and Git. Install and authenticate Codex or Claude Code separately for AI steps.

```sh
npm ci
npm run build
npm run doctor
npm start
```

Open http://127.0.0.1:4173/workflows. The native server listens on loopback by default. Data lives in `~/.local/share/flowtory`; use `FLOWTORY_DATA_DIR` to choose another private directory.

For frontend development, run `npm run dev` alongside the API service.

## Operate and update

```sh
./scripts/deploy.sh status
./scripts/deploy.sh logs
./scripts/deploy.sh down            # Keeps named volumes
./scripts/deploy.sh backup /private/path/flowtory.tar.gz
```

Backups contain source code, execution evidence and the operator token. Keep them private. Backup deliberately leaves the service stopped; start it again when ready. Never use `docker compose down --volumes` on data you want to keep.

Before updating, back up your data, pull the reviewed version, and run `./scripts/deploy.sh` again. Interrupted side effects are **not** automatically resumed or retried.

## Development and tests

```sh
npm run check           # Biome, TypeScript, build and deterministic tests
npm run test:coverage   # Coverage gate
npm run test:e2e        # Chromium, Firefox, WebKit and accessibility
npm run test:docker     # Built image, auth, actual execution, restart and restore
npm run test:real       # Opt-in real Codex task; uses your local CLI account
```

Docker acceptance expects `./scripts/build-image.sh -t flowtory:validation` first. Ordinary CI never calls paid models or your production systems. Fixture-based tests and real-model runs are reported separately.

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [architecture](docs/ARCHITECTURE.zh-CN.md), and the [implementation map](docs/IMPLEMENTATION.md).

## Scope

Flowtory is a **single-operator engineering service**. Commands and integrations run with that operator's permissions; worktrees are not a security sandbox. Use trusted workflows and dedicated runtime credentials. Multi-project batches coordinate independent runs. Shared multi-tenant hosting and automatic cross-repository production rollouts are outside the current product contract.

MIT licensed. Contributions are welcome.

Current verification levels and known limits: [architecture audit](docs/AUDIT.md) ([简体中文](docs/AUDIT.zh-CN.md)). Imported prototype records are available under **Imported history**; they remain read only and never become runnable jobs.
