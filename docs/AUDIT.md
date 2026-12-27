# Architecture audit

[简体中文](AUDIT.zh-CN.md) · [Architecture contract](ARCHITECTURE.zh-CN.md) · [Source map](IMPLEMENTATION.md)

This is the 2026-11-23 audit of the active v2 execution path. Source inspection, deterministic fixtures, actual protocol execution, real models and production acceptance are separate evidence levels. Test counts and CI conclusions must refer to the tested commit.

## Section-by-section review

| Architecture section | Implementation and audit | Repeatable evidence |
| --- | --- | --- |
| 1 Goals and decisions | Modular single service, explicit workflows, human authorization and traceable acceptance; no hidden repair executor | Compiler and engine lifecycle tests |
| 2 Scope | Project → Step → Run → Evidence; advanced controls use the same engine | Studio and batch browser tests with actual Git and commands |
| 3 Structure and dependencies | TypeScript, shared Zod, Node 24 erasable types, React Router file routes, shadcn, i18next and Biome | `npm run check`; bilingual and three-browser tests |
| 4 Module boundaries | Domain, application services, persistence and Git/process/AI/MCP adapters; v1 is regression material | [Source map](IMPLEMENTATION.md), actual v2 HTTP service and archived tests |
| 5 Domain model | Frozen inputs, separate checkouts, revisioned state and preserved historical assessments; approval/operation snapshot descriptors include scope, algorithm and digest | SQLite file, engine and HTTP tests |
| 5.1 Project sources | Strict local/remote union, GitHub/GitLab provider labels, signed preflight, pinned SHA and worktree | `repository-remote.test.ts` uses actual HTTPS Git and git-http-backend; does not establish private hosting authentication |
| 6 Workflows | Strict configuration, independent copies, one implementation, forward branches, bounded read-only loops/parallelism, run queue and independent project batches | Property tests, actual overlapping commands, cancellation/skip/join and browser tests |
| 7 Lifecycle and approval | Operation digest, revision and checkout binding; cancellation reaps processes; restart never replays effects | Engine tests; `restart-operation.test.ts` kills a real service with SIGKILL and reopens SQLite, leaving the operation unknown |
| 8 Verification | Actual argv, JUnit/JSON/LCOV, independent review, structured findings, historical/current outcomes, snapshot and artifact integrity | Signal versus exit-1 tests; tampered command/review artifacts, ambiguous criterion IDs and unresolved blocking findings |
| 9 Storage/process/API | SQLite transactions, OS lease, event payloadVersion=1, SSE cursors, per-attempt streaming JSONL logs registered after close | Real UTF-8 byte caps, SIGKILL escalation, readable partial logs, HTTP/SSE and crash recovery |
| 10 Legacy migration | Read-only copies of ended records retain original ID/schema/outcome/raw content/log sources; source collisions separated, entry errors reported, active records skipped | Bilingual `/history`, `/api/v1/history`, real temporary imports, repeat import, unchanged source and no executable Run creation |
| 11 Stages A–B | Local engineering loop and restricted controls implemented; model acceptance remains separate | Engine/browser suites and opt-in model smoke; Claude limitation below |
| 11 Stages C–E | Explicit CI/deployment/release/observation command protocol, identity-bound polling/reconciliation, separately approved rollback and source-linked new Runs | Real disposable adapter processes; no business production platform or rollout exercised |
| 12 Compatibility | Unknown types/options rejected; input, database and event versions handled independently; old unversioned events remain unknown | Schema, import and event tests; multi-tenant hosting/distributed workers/autonomous production promotion remain outside the contract |
| 13 Extensions | Single-operator network authentication, Docker/Kubernetes packaging, backup/restore and batches | Auth/CSRF/rate-limit system tests; image acceptance in CI; K8s offline render/schema validation only |
| 14 Evidence boundaries | Failures retained; fixtures, actual protocols and real models distinguished; Pass grants no production authority | This audit, CI and commit-specific test artifacts |

## Gaps fixed in this audit

- Both raw and structured independent-review artifacts participate in integrity checks. Modified, missing or unidentified historical review artifacts downgrade the current outcome to Review without rewriting history.
- Reviews must cover exactly the supplied acceptance IDs. Duplicate/missing/unknown IDs, conflicting Pass results and unresolved blocking findings cannot pass. Findings retain stable IDs, criterion/evidence references, severity, summary and resolution state in details and delivery reports. Follow-up still creates an explicitly linked new Run.
- Ordinary check exit 1 is a business Fail. Signals, timeout, cancellation and output limits are technical failure. Technical failure cancels unfinished sibling checks while retaining collected partial output.
- Failed AI runs retain actual raw output and process logs. Provider credentials are explicitly scoped to the corresponding AI runtime and remain absent from ordinary commands.
- Per-attempt logs stream to managed files with a total byte cap. Only closed files become digest-checked artifacts; crash remnants do not become passing evidence.
- Owner cancellation records a reason and escalates when a child ignores SIGTERM. Signal exits are distinguished from ordinary nonzero exits; owned process groups and timers are cleaned up.
- Crash recovery marks active external operations unknown and active/waiting attempts interrupted, without replay. Conflicting cancellation keys cannot silently remove queued work.
- MCP discovery follows all pages and rejects repeated cursors, duplicate names, excessive catalogs and missing HTTP credentials. The new HTTP test uses the actual MCP protocol.
- Legacy import now has read APIs, a read-only interface, collision-safe source identities and per-entry errors. Original log paths remain provenance, not arbitrary readable paths or current-validity claims.
- The ineffective `rollbackArgv` option was removed. Rollback uses a separate `deployment.apply` step with `action: "rollback"`, `deploymentStepId`, actual `argv` and its own approval. The former placeholder field is explicitly rejected.

## Real models and external acceptance

The operator authorized real Claude CLI tests using only a private disposable addition example. Two independent Runs using the default and `sonnet` aliases timed out after the current configuration mapped them to `glm-5.3[1m]` and returned 529 overloaded. Neither made an actual tool call; their raw failures and process logs were retained and digest-checked.

A new Run with the operator-provided exact model `GLM-5.3-FLASH` completed analysis, the human gate, implementation, an actual acceptance command, independent review and delivery: **completed / Pass, currentOutcome=pass, freshness=current, 11 actual tool calls**. The acceptance command exited 0; the source repository retained `a-b` while the isolated worktree changed to `a+b`. All 13 artifacts passed digest checks; independent review returned no findings. This establishes the selected CLI/model on this disposable task, not acceptance of arbitrary projects or every model.

Recheck with `npm run test:real -- --claude --model=GLM-5.3-FLASH`. Add `--default` to exercise the built-in workflow. This does not edit global CLI configuration or automatically replay side effects.

Local validation: `npm run check` passed 113 tests; coverage gates passed (lines 67.57%, branches 58.43%); three browsers passed 48 tests; the e2e CLI passed 3 regressions; archived tests passed 41 with 2 explicitly skipped; all three offline K8s schema checks passed. AI protocol fixtures are counted separately from the real-model task above.

Private GitHub/GitLab, specific CI/monitoring platforms, model authentication inside Linux containers and real business projects require separate acceptance in their target environments. This audit did not deploy Docker services, Kubernetes or business systems. Ordinary CI does not call paid models.

## Documentation maintenance

Documentation remains repository Markdown with stable sections, relative links and bilingual entry points. A future site can organize quickstarts, concepts, operations, reference and verification evidence. No documentation framework, hosting dependency or deployment was introduced in this audit.
