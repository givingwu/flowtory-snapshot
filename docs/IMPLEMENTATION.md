# Implementation map

The active application is the v2 modular monolith. The prior v1 API/runtime remains available only as source and regression fixtures; `npm run server` runs `server/api/server.mts`.

| Architecture responsibility | Owning source |
| --- | --- |
| Shared typed contracts, UI configuration | `shared/contracts.mts`, `shared/studio.mts` |
| Workflow policy/compilation | `server/domain/compiler.mts` |
| Evidence assessment/freshness | `server/domain/verification.mts` |
| Run lifecycle, approvals, commands, external operations | `server/engine/engine.mts` |
| SQLite migrations, event log, immutable input/version storage | `server/storage/store.mts` |
| Git pinning, checkouts and snapshots | `server/adapters/repository.mts` |
| Process ownership, timeout, output limit, cancellation | `server/adapters/process.mts` |
| Codex/Claude CLI and per-attempt MCP gateway | `server/adapters/ai.mts`, `gateway.mts` |
| stdio and Streamable HTTP MCP | `server/adapters/mcp.mts` |
| Legacy read-only import | `server/application/legacy.mts` |
| HTTP, loopback/session validation, SSE and SPA serving | `server/api/server.mts` |
| Authoritative UI state and SSE invalidation | `src/hooks/use-service-state.ts` |
| shadcn components, semantic tokens, themes | `src/components/ui/`, `src/styles/workspace.css` |
| History file routes, nested layouts, dynamic parameters | `src/routes/`, `vite.config.mts` |
| Route-owned workflow, agent, run and project page implementations | `src/routes/**/page.tsx` |
| Shared shell controller, typed Outlet context | `src/hooks/use-workspace.ts`, `src/hooks/use-workspace-context.ts` |
| Shared workspace primitives and capability editors | `src/components/workspace/` |
| react-i18next resources and language preference | `src/i18n/` |

External CI/deployment/release/observation operations use explicit command adapters. Records capture argv, environment identifiers, actual output and time. Remote jobs support identity-bound polling and explicit reconciliation; deployments, releases, rollback operations and metric-window observations are recorded separately. Provider-specific service discovery, hosted authentication, tenant management and automatic production delivery are not bundled. Configuring an adapter is not evidence that a production environment has been exercised.

Deterministic acceptance runs actual Git, processes and an MCP fixture. The real-model smoke separately tests a disposable project's analysis, human gate, modification, acceptance command and independent review. See test output for current results; CI does not call paid models.

Local operator startup, executed validation and remaining production boundaries are recorded in [READINESS.zh-CN.md](READINESS.zh-CN.md).

## Verification and regression evidence

Vitest projects cover unit/property tests, React components, real-process integrations and HTTP system contracts. Playwright covers three browser engines plus accessibility. The e2e CLI was initialized with `npx e2e init`; deterministic browser regressions need no model credentials. Test output includes JUnit, V8/LCOV/HTML coverage, browser traces and Markdown summaries. Check criteria attach fresh structured reports to Evidence; skipped/absent/malformed reports never become Pass.

Local UI preferences and cross-page intent use Zustand; server entities remain authoritative in SQLite and TanStack Query. User-authored drafts stay in each route component. Imported workflows record immutable copy origins. Human time and reuse declarations are separate, revision-checked audit events and never rewrite the frozen Run input.


## Extended execution and deployment

- `shared/control.mts` and `server/domain/compiler.mts`: forward branches, bounded observational loops and parallel analysis; required input/approval/check dominance is validated.
- `server/application/batches.mts` and `src/routes/batches/`: stage and coordinate independent project Runs, without a cross-repository release transaction.
- `server/api/access.mts`: explicit network origin, token-file login, session cookies, login throttling and CSRF boundaries.
- `server/storage/store.mts`: an OS-backed SQLite service lease survives PID reuse and releases on process crash.
- `Dockerfile`, `compose.yaml`, `scripts/deploy.sh`: runnable non-root packaging, persistent state and offline backup/restore. Archived v1 runtime/test files are excluded from the runtime image.
- `deploy/kubernetes/`, `scripts/k8s.sh`: locally rendered, opt-in Kubernetes installation, PVCs, restricted Pod security and manual backup/restore examples. Rendering and schema checks never deploy a cluster.

See [delivery matrix](DELIVERY.md), [deployment](DEPLOYMENT.md), and [workflow controls](WORKFLOWS.md).

See the [section-by-section audit](AUDIT.md) ([中文](AUDIT.zh-CN.md)) for the exact integrity, process recovery, HTTP MCP, remote Git and read-only import checks, including real-model failures.
