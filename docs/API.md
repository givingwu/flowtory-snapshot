# Local API v1

Base URL: `http://127.0.0.1:4173/api/v1`. `/api` aliases support the existing UI. All responses are JSON except artifact bodies and SSE.

Network deployments first sign in at `/auth/login` using the operator token. API requests then use the HttpOnly session cookie. `/auth/logout` accepts a same-origin POST. The unauthed health endpoint returns only readiness/schema information.

Writes require `Origin` equal to the service origin, `Content-Type: application/json`, and `X-Flowcraft-Token` from `GET /session`. Host and cross-site checks reject non-loopback callers. A session token is not remote authentication.

| Route | Behavior |
| --- | --- |
| GET /health | Storage/runtime capabilities |
| GET /session | Same-origin write token |
| GET /state | `{value,revision}` configuration |
| POST /state | `{state,expectedRevision}`; stale revision is 409 |
| POST /projects/preview | `{project}`; resolve Git source |
| POST /runs/preview | Exact task/project/workflow/criteria; returns signed `preflightToken` |
| POST /runs | Previewed request, `confirmed:true`, `preflightToken`, `idempotencyKey` |
| GET /runs | Run index; no execution side effects |
| GET /runs/:id | Frozen input, attempts, approvals, evidence, historical/current verdict |
| GET /runs/:id/events?after=N | SSE `run-event`, monotonic `id`/`seq`, cursor replay |
| GET /runs/:id/artifacts/:artifactId | Local digest-checked text artifact |
| POST /runs/:id/decision | Approval ID, operation digest, expected run revision, actor, approve/reject, idempotency key |
| POST /runs/:id/cancel | Idempotency key; terminate owned work and retain partial evidence |
| POST /mcp/test | `{server}`; actual MCP tools discovery |
| POST /batches/preview | Preview two to eight distinct project inputs; returns a signed batch token |
| POST /batches | `{preflightToken,confirmed:true,idempotencyKey}`; stage all inputs before executing |
| GET /batches | Current batch summaries and child run links |
| GET /batches/:id | Per-project status, current acceptance and independent approval boundaries |
| POST /batches/:id/cancel | Cancel remaining children; idempotency key required |
| POST /history/import | `{path}`; explicitly import ended v1 records read-only |

Authoritative request contracts: `shared/contracts.mts` and `shared/studio.mts`. Command arguments are arrays, executed without shell interpretation. Invalid contracts fail before execution. Idempotency keys reused with different input conflict. The service does not silently retry mutations.

## Delivery operations and operator declarations

`POST /runs/:id/operations/:operationId/reconcile` accepts the current `expectedRevision`, `actor` and `idempotencyKey`. It polls the recorded remote ID using the frozen poll command; it never relaunches the job or reopens a terminal Run.

`POST /runs/:id/annotations` accepts `expectedRevision`, `humanMinutes` (number or null), `reuse` (declaration or null), `actor`, and `idempotencyKey`. It writes an audit event after the run ends. Frozen input and historical verification stay unchanged. Independent reuse additionally requires a workflow copy origin.

Check criteria support `kind` and `reports:[{path,format}]` with checkout-relative fresh report files. Supported formats are JUnit XML, JSON, LCOV and text. Check results retain original argv, cwd, exit code, report summaries, artifact IDs/digests and the applicable source snapshot.

## Imported history and evidence

`GET /history` lists read-only imported records. `GET /history/:legacyId` returns one original record with its source schema/outcome and unknown current validity. Neither executes it or reads arbitrary historical log paths. `POST /history/import` returns `imported`, `skipped` and per-entry `errors`, preserving the source files.

New events carry `payloadVersion: 1`; old events without a version remain unidentified historical payloads. Review results include optional structured `findings` and immutable review artifact references; unresolved blocking findings cannot produce Pass. Finished process logs are digest-checked artifacts; open/crash-remnant files are not usable evidence.
