# Architecture delivery matrix

This is a source map and acceptance checklist, not a claim that arbitrary business projects or production platforms have been exercised.

| Responsibility | Implementation | Validation |
| --- | --- | --- |
| Project sources and pinned checkouts | Repository adapter, local/remote union, preflight tokens | Real temporary Git repositories, ref pinning, source preservation and patch reproduction |
| Workflow contract | Shared Zod schemas, strict config validation, immutable revisions | Property/unit tests; unknown options and invalid graphs rejected |
| Approval and lifecycle | RunEngine, operation digests, revision checks, cancellation | Duplicate requests, invalidated snapshots, restart and actual process termination |
| Scheduling and flexibility | Bounded run queue, forward branches, bounded observational loops, parallel read-only analysis | Queue cancellation, skipped branches, separate attempts, overlap, cancellation and join failure |
| Multi-project work | RunBatches application service and Batches UI | Two-repository execution, idempotency, failed staging before any checkout |
| Runtime and capabilities | Codex/Claude adapters, scoped MCP gateway, explicit Skills | Protocol fixtures; separate opt-in real Codex workflow; mutating MCP requires an explicit approved step |
| Verification | Commands, JUnit/JSON/LCOV reports, independent review, freshness and artifact digests | Actual checks; stale/missing/tampered evidence cannot remain unconditional Pass |
| CI and release | Identity-bound remote jobs, deployment/release records, independent rollback | Real disposable adapter processes, polling/reconciliation without relaunch, linked rollback |
| Observation and feedback | Window/sample/threshold checks, failed samples, new source-linked runs | Deterministic metric samples; source-run association retained without reopening history |
| Persistence | SQLite transactions, immutable inputs, event replay, OS-backed exclusive service lease | Multi-process exclusion, SIGKILL recovery, HTTP/SSE contracts |
| Production packaging | Multi-stage Docker image, non-root process, persistent volumes, healthcheck, offline backup/restore | Actual image build, authenticated real command run, restart and empty-volume restore |
| Kubernetes packaging | Kustomize manifests, single-owner Recreate Deployment, PVCs, restricted Pod security, optional Ingress and manual backup/restore Jobs | Offline rendering and strict schema validation; no live cluster deployment |
| Network access | Explicit origin, token-file login, HttpOnly sessions, rate limit, same-origin CSRF | Actual HTTP auth/CSRF/logout/rate-limit tests; loopback remains the native default |
| Open-source maintenance | English/Chinese README, deployment/workflow/API guides, license/security/contributing, CI and Dependabot | Repository source checks; public CI results refer to the published commit |

## Boundaries that remain explicit

- Provider-specific CI, deployment and monitoring commands need the operator's actual environment and scoped credentials. A fixture proves the adapter protocol, not a business production rollout.
- Batches coordinate independently approved runs. They do not create an atomic cross-repository release.
- Loops never repeat implementation, arbitrary commands or external effects. Failed work requires a new confirmed Run.
- The service supports one operator. Multi-tenant hosting, distributed workers and autonomous production promotion are not enabled.
- Native CLI testing and Linux container model access are different environments. Container CLI presence does not establish a provider login.

For exact commands and deployment boundaries, see [deployment](DEPLOYMENT.md), [workflows](WORKFLOWS.md), [security](../SECURITY.md) and the test reports produced by the validation commands.

The [current section audit](AUDIT.md) records findings fixed in review integrity, streaming output, cancellation, crash recovery and legacy import, and retains both failed model-alias runs and successful real Claude / GLM-5.3-FLASH acceptance. HTTP MCP and remote Git now have actual protocol tests; those do not establish private-provider authentication.
