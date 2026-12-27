# Workflow controls / 工作流控制

Workflow definitions and run inputs are frozen before execution. Controls decide which supported steps run; they do not grant new capabilities. 控制步骤不会扩大权限，也不会自动重试副作用。

## Commands and approval

- `command` / `command.run`: explicit preparation argv, for example `{ "argv": ["npm", "ci"] }`. A separate operation approval is required.
- `testgen` / `command.check`: executes the run's confirmed acceptance commands, optionally with bounded concurrency.
- `implementation` / `ai.implementation`: runs only after a human plan gate; at most once per run.
- `ci`, `deploy`, `release`, `observe`: explicit external adapters, bound to the configured environment. Each effect receives its own approval and result record. Unknown outcomes require reconciliation, never a blind retry.

## Conditional branch / 条件分支

Choose `branch` in the editor. The Step ID field shows the stable IDs used as targets. Example configuration:

```json
{
  "condition": { "criterionId": "AC-1", "outcome": "pass" },
  "thenStepId": "ready-to-deliver",
  "elseStepId": "needs-review"
}
```

Both targets must be later steps. The condition uses the current per-criterion assessment and validates code snapshots and artifact integrity. No evidence or stale evidence means `review`, not `pass`. A branch cannot bypass an implementation approval, independent-review checks, or declared input dependencies.

两个目标都必须是后续步骤。判断基于当前证据；缺证、过期或产物不完整时保持 Review。分支不能绕过审批、检查或必需输入。

## Bounded loop / 有限只读循环

Choose `repeat` after the read-only work you want to repeat:

```json
{
  "condition": { "criterionId": "AC-1", "outcome": "review" },
  "targetStepId": "review-again",
  "maxIterations": 3
}
```

The target must be earlier. The total count, including the first execution, is between two and five. Bodies may contain only read-only AI, parallel analysis and artifact summaries. Commands, implementation, MCP effects, approval gates, nested loops and deployment are rejected. Every repetition has a new attempt record. Exhaustion keeps the actual assessment; it never converts Review into Pass.

循环总次数包含首次执行，最多五次。只允许只读分析、复核、并行分析和摘要；不会重复命令、修改、部署或其他副作用。

## Parallel analysis / 并行只读分析

Choose `parallel-analysis` and reference agents already configured in the workbench:

```json
{
  "concurrency": 2,
  "branches": [
    { "id": "architecture", "title": "Architecture", "agentId": "locator", "prompt": "Inspect architecture and cite files." },
    { "id": "tests", "title": "Test coverage", "agentId": "locator", "prompt": "Inspect tests and identify missing coverage." }
  ]
}
```

Two to eight branches, one to four concurrent workers. Branches have separate attempts and report artifacts, then join once in declaration order. If a branch fails, its siblings are cancelled and subsequent steps do not start. Command/MCP Skills are forbidden in read-only AI agents. Bound MCP tools must declare read-only behavior; mutating or unclassified tools require a dedicated, approved `mcp` step.

并行输出只是分析产物，不自动成为通过证据。任一分支失败会取消同组工作，不释放后续步骤。

## Run scheduling / 运行调度

`FLOWTORY_MAX_CONCURRENT_RUNS` controls globally active runs (default 2, supported range 1–8). Waiting approvals release their slot; approved runs rejoin the queue. Cancelling queued work cannot launch it later. Service restart interrupts queued and in-flight work instead of replaying it.

## External operation protocol / 外部操作协议

A CI command prints a JSON identity/status record:

```json
{ "id": "job-123", "status": "running", "url": "https://ci.example.com/jobs/123" }
```

Supported statuses are `queued`, `running`, `succeeded`, `failed`, `cancelled`. `pollArgv` queries the existing identity and must return the same ID. Deployment and release records link to their environment, artifact and deployment step. Observation commands may return a numeric JSON metric evaluated against an explicit threshold, time window and minimum sample count.

These are adapter contracts, not bundled platform credentials. Validate them against your own environment before approving production operations. CI and the deterministic test suite use disposable local commands instead of contacting production.

## Review and rollback / 审查与回滚

Independent reviews return criterion results and structured findings (`id`, `criterionId`, `severity`, `summary`, `evidenceIds`, `resolved`). Unresolved blocking findings or ambiguous criterion IDs require Review. Raw and structured review reports must both remain digest-valid. 详情及交付摘要显示 findings，处理问题请创建关联新 Run。

Rollback is a separately approved `deployment.apply` step with `action: "rollback"`, `deploymentStepId` and executable `argv`. `rollbackArgv` was an unused placeholder and is now rejected; it never implied an automatic rollback. Observation `windowSeconds` is the collection deadline for `minimumSamples` spaced by `intervalSeconds`, not a promise to monitor continuously for the entire window. 回滚不会自动执行；观察窗口表示收集样本的截止时间。
