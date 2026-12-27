import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "vitest";
import { Agent, type RunState, type StepDef, type WorkflowDef } from "../../shared/contracts.mts";
import studioDefaults from "../../shared/default-studio.json" with { type: "json" };
import { StoreSchema } from "../../shared/studio.mts";
import { compile, exportBundle } from "../../src/lib/workflow-model.ts";
import { AiRuntimeFailure } from "../adapters/ai.mts";
import { ProcessManager } from "../adapters/process.mts";
import { RunBatches } from "../application/batches.mts";
import { detail } from "../application/dto.mts";
import { adoptRunMethod, previewRunMethod } from "../application/run-method.mts";
import { compileWorkflow } from "../domain/compiler.mts";
import { RunEngine } from "../engine/engine.mts";
import { maxAssignments } from "../engine/orchestrator.mts";
import { Storage } from "../storage/store.mts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function wait(engine: RunEngine, id: string, status: string) {
  for (let i = 0; i < 300; i++) {
    const s = engine.storage.get(id)!;
    if (s.status === status) return s;
    if (["failed", "cancelled", "interrupted"].includes(s.status) && s.status !== status)
      throw Error(JSON.stringify({ status: s.status, error: s.error }));
    await sleep(20);
  }
  throw Error("Timed out waiting for " + status);
}
function setup() {
  const root = mkdtempSync(join(tmpdir(), "flowtory-engine-")),
    repo = join(root, "repo");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q", repo]);
  writeFileSync(join(repo, "app.txt"), "before\n");
  execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", [
    "-C",
    repo,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture",
  ]);
  const storage = new Storage(join(root, "data")),
    engine = new RunEngine(storage);
  const agent = Agent.parse({
    id: "agent",
    name: "Fixture",
    purpose: "Test",
    version: 1,
    tools: [],
    allowlist: ["*"],
    context: "isolated",
    timeout: 1,
    writes: "worktree",
    skills: [],
  });
  const project = {
    id: "project",
    name: "fixture",
    source: { kind: "local" as const, localPath: repo },
  };
  return {
    root,
    repo,
    storage,
    engine,
    agent,
    project,
    async close() {
      await engine.close();
      storage.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}
const step = (
  id: string,
  type: StepDef["type"],
  config: Record<string, unknown> = {},
  agentId?: string,
): StepDef => ({
  id,
  title: id,
  type,
  config,
  agentId,
  dependsOn: [],
  capabilityProfile:
    type === "ai.implementation"
      ? "workspace-write"
      : type === "command.check"
        ? "commands"
        : "read-only",
});
test("preview rejects changed immutable revisions and a new revision starts without rewriting history", async () => {
  const f = setup();
  try {
    const original = compileWorkflow({
      schemaVersion: 2,
      id: "revision-fixture",
      name: "Revision fixture",
      revision: 1,
      agents: [],
      steps: [step("summary", "artifact.summary")],
    }).workflow;
    f.storage.workflow(original.id, original.revision, original);
    const draft = {
      project: f.project,
      task: "Check revision safety",
      workflow: { ...original, steps: [{ ...original.steps[0], timeoutMinutes: 1 }] },
      criteria: [{ id: "AC-1", description: "Review result", methods: ["manual"], command: [] }],
      checks: [],
    };
    const before = f.storage.db.prepare("SELECT * FROM workflow_revisions").all();
    await assert.rejects(f.engine.preview(draft), /revision is immutable/);
    assert.deepEqual(f.storage.list(), []);
    assert.deepEqual(f.storage.db.prepare("SELECT * FROM workflow_revisions").all(), before);

    draft.workflow.revision = 2;
    const preview = await f.engine.preview(draft);
    // Preview checks availability but must not reserve a revision.
    assert.deepEqual(f.storage.db.prepare("SELECT * FROM workflow_revisions").all(), before);
    const input = {
      ...draft,
      preflightToken: preview.preflightToken,
      confirmed: true,
      idempotencyKey: randomUUID(),
    };
    const result = await f.engine.start(input, { defer: true });
    assert.equal(f.storage.get(result.id)?.status, "queued");
    assert.deepEqual(
      f.storage.db.prepare("SELECT * FROM workflow_revisions WHERE revision=1").all(),
      before,
    );

    // Another client can reserve a different definition between preview and start.
    draft.workflow.revision = 3;
    const raced = await f.engine.preview(draft);
    f.storage.workflow(original.id, 3, { ...original, revision: 3 });
    await assert.rejects(
      f.engine.start(
        { ...input, ...draft, preflightToken: raced.preflightToken, idempotencyKey: randomUUID() },
        { defer: true },
      ),
      /revision is immutable/,
    );
    assert.equal(f.storage.list().length, 1);
  } finally {
    await f.close();
  }
});
async function start(
  f: ReturnType<typeof setup>,
  steps: StepDef[],
  criteria = [
    {
      id: "AC-1",
      description: "check",
      command: [process.execPath, "-e", 'console.log("ok")'],
      required: true,
    },
  ],
) {
  const workflow: WorkflowDef = {
    schemaVersion: 2,
    id: randomUUID(),
    name: "fixture",
    revision: 1,
    steps,
    agents: [f.agent],
  };
  const draft = {
    project: f.project,
    task: "Complete the fixture",
    workflow,
    criteria,
    userId: "tester",
    humanMinutes: null,
  };
  const preview = await f.engine.preview(draft);
  const input = {
    ...draft,
    confirmed: true,
    preflightToken: preview.preflightToken,
    idempotencyKey: randomUUID(),
  };
  const r = await f.engine.start(input);
  return { ...r, input };
}
async function approve(f: ReturnType<typeof setup>, s: RunState) {
  const a = s.approvals.find((a) => a.status === "pending")!;
  const value = {
    approvalId: a.id,
    decision: "approve" as const,
    operationDigest: a.operationDigest,
    expectedRevision: s.revision,
    actor: "tester",
    idempotencyKey: randomUUID(),
  };
  await f.engine.decision(s.id, value);
  return value;
}
test("parallel commands actually overlap, produce artifacts and preserve event cursors", async () => {
  const f = setup();
  try {
    const marker = join(f.root, "barrier");
    mkdirSync(marker);
    const argv = (me: string, other: string) => [
      process.execPath,
      "-e",
      `const fs=require('fs');fs.writeFileSync(${JSON.stringify(join(marker, me))},'ready');const t=setInterval(()=>{if(fs.existsSync(${JSON.stringify(join(marker, other))})){clearInterval(t);console.log('overlapped')}},10);setTimeout(()=>process.exit(2),3000).unref()`,
    ];
    const r = await start(
      f,
      [
        step("checks", "command.check", { parallel: true, concurrency: 2 }),
        step("summary", "artifact.summary"),
      ],
      [
        { id: "A", description: "A", command: argv("a", "b"), required: true },
        { id: "B", description: "B", command: argv("b", "a"), required: true },
      ],
    );
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(s.evidence.length, 2);
    assert.ok(s.evidence.every((e) => e.passed && e.output.includes("overlapped")));
    assert.equal(s.outcome, "review");
    for (const a of s.artifacts) assert.ok(f.storage.readArtifact(a).length);
    const events = f.storage.events(r.id);
    assert.deepEqual(
      events.map((e) => e.seq),
      events.map((_, i) => i + 1),
    );
    assert.ok(f.storage.events(r.id, 3).every((e) => e.seq > 3));
    assert.equal((await f.engine.start(r.input)).id, r.id);
    assert.equal(f.storage.list().length, 1);
  } finally {
    await f.close();
  }
});
test("real MCP calls and executable skills require and consume exact approvals", async () => {
  const f = setup();
  try {
    const log = join(f.root, "external.log"),
      skillLog = join(f.root, "skill.log");
    f.agent.mcpBindings = [{ serverId: "fixture", tools: ["echo", "record"] }];
    f.agent.skills = [
      {
        id: "command",
        name: "write fixture",
        description: "",
        execution: {
          kind: "command",
          argv: [
            process.execPath,
            "-e",
            `require('fs').appendFileSync(${JSON.stringify(skillLog)},'once\\n')`,
          ],
        },
      },
    ];
    f.storage.saveSetting(
      "studio",
      {
        mcpServers: [
          {
            id: "fixture",
            name: "Fixture",
            transport: "stdio",
            command: process.execPath,
            args: [resolve("server/tests/fixtures/mcp.mts"), log],
            envNames: [],
            enabled: true,
          },
        ],
      },
      0,
    );
    const r = await start(f, [
      step(
        "read",
        "mcp.call",
        { serverId: "fixture", tool: "echo", arguments: { text: "actual MCP" } },
        "agent",
      ),
      step(
        "write",
        "mcp.call",
        { serverId: "fixture", tool: "record", arguments: { text: "once" } },
        "agent",
      ),
      step("skill", "skill.run", { skillId: "command" }, "agent"),
    ]);
    let s = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(existsSync(log), false);
    const decision = await approve(f, s);
    await f.engine.decision(r.id, decision);
    for (let i = 0; i < 200; i++) {
      s = f.storage.get(r.id)!;
      if (s.status === "awaiting_approval" && s.approvals.length === 2) break;
      await sleep(20);
    }
    assert.equal(readFileSync(log, "utf8"), "once\n");
    assert.equal(existsSync(skillLog), false);
    await approve(f, s);
    s = await wait(f.engine, r.id, "completed");
    assert.equal(readFileSync(skillLog, "utf8"), "once\n");
    assert.equal(s.events.filter((e) => e.type === "mcp.called").length, 2);
    assert.equal(s.events.filter((e) => e.type === "skill.executed").length, 1);
  } finally {
    await f.close();
  }
});
test("snapshot changes invalidate pending approvals", async () => {
  const f = setup();
  try {
    const r = await start(f, [step("gate", "human.approval")]);
    const s = await wait(f.engine, r.id, "awaiting_approval");
    writeFileSync(join(s.worktree!, "app.txt"), "changed");
    await assert.rejects(() => approve(f, s), /snapshot changed/);
    assert.equal(f.storage.get(r.id)?.outcome, "review");
    assert.equal(f.storage.get(r.id)?.approvals[0].status, "invalidated");
  } finally {
    await f.close();
  }
});
test("cancellation terminates a running command and prevents following steps", async () => {
  const f = setup();
  try {
    const r = await start(
      f,
      [step("check", "command.check"), step("never", "artifact.summary")],
      [
        {
          id: "long",
          description: "long",
          command: [process.execPath, "-e", 'console.log("started");setInterval(()=>{},1000)'],
          required: true,
        },
      ],
    );
    for (
      let i = 0;
      i < 100 && !f.storage.get(r.id)?.events.some((e) => e.type === "check.started");
      i++
    )
      await sleep(20);
    await f.engine.cancel(r.id, randomUUID());
    const s = await wait(f.engine, r.id, "cancelled");
    assert.equal(s.attempts[0].status, "cancelled");
    assert.equal(s.outputs.never, undefined);
    assert.equal(s.evidence[0].terminationReason, "cancelled");
  } finally {
    await f.close();
  }
});
test("bounded process execution flushes final JSON line and reports timeout", async () => {
  const pm = new ProcessManager();
  let line = "";
  const r = await pm.run("a", [process.execPath, "-e", 'process.stdout.write("tail")'], {
    cwd: tmpdir(),
    onLine: (l) => (line = l),
  });
  assert.equal(line, "tail");
  assert.equal(r.error, false);
  const timeout = await pm.run("b", [process.execPath, "-e", "setInterval(()=>{},1000)"], {
    cwd: tmpdir(),
    timeoutMs: 40,
  });
  assert.equal(timeout.reason, "timeout");
  assert.equal(timeout.error, true);
});
test("compiler rejects duplicate implementation, implicit mutation and unknown config", () => {
  const f = setup();
  try {
    const base = { schemaVersion: 2, id: "wf", name: "wf", revision: 1, agents: [f.agent] };
    assert.throws(
      () => compileWorkflow({ ...base, steps: [step("impl", "ai.implementation", {}, "agent")] }),
      /approval/,
    );
    assert.throws(
      () =>
        compileWorkflow({
          ...base,
          steps: [
            step("gate", "human.approval"),
            step("a", "ai.implementation", {}, "agent"),
            step("b", "ai.implementation", {}, "agent"),
          ],
        }),
      /at most once/,
    );
    assert.throws(
      () =>
        compileWorkflow({ ...base, steps: [step("check", "command.check", { shell: "unsafe" })] }),
      /invalid .* config/,
    );
  } finally {
    void f.close();
  }
});
test("explicit AI fixture verifies Pass then downgrades tampered evidence without changing history", async () => {
  const f = setup();
  try {
    f.engine.ai.run = async (input) => {
      if (input.write) writeFileSync(join(input.cwd, "app.txt"), "after\n");
      return {
        text: input.schema
          ? JSON.stringify({
              outcome: "pass",
              criteria: [
                {
                  id: "AC-1",
                  status: "pass",
                  reason: "Explicit fixture review of actual evidence",
                },
              ],
            })
          : "Fixture analysis",
        raw: "Explicit deterministic AI stub",
        calls: [],
      };
    };
    const r = await start(
      f,
      [
        step("a", "ai.analysis", {}, "agent"),
        step("g", "human.approval"),
        step("i", "ai.implementation", {}, "agent"),
        step("c", "command.check", { parallel: true }),
        step("v", "ai.verification", {}, "agent"),
        step("s", "artifact.summary"),
      ],
      [
        {
          id: "AC-1",
          description: "file changed",
          command: [
            process.execPath,
            "-e",
            "require('node:assert/strict').equal(require('node:fs').readFileSync('app.txt','utf8'),'after\\n')",
          ],
          required: true,
        },
      ],
    );
    await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(s.outcome, "pass");
    assert.equal((await f.engine.view(r.id)).currentOutcome, "pass");
    assert.equal(readFileSync(join(f.repo, "app.txt"), "utf8"), "before\n");
    const reviewArtifact = s.artifacts.find((a) => a.id === s.reviewArtifactIds?.[0])!;
    const reviewOriginal = readFileSync(join(f.storage.root, reviewArtifact.relativePath));
    writeFileSync(join(f.storage.root, reviewArtifact.relativePath), "tampered review");
    assert.equal((await f.engine.view(r.id)).currentOutcome, "review");
    writeFileSync(join(f.storage.root, reviewArtifact.relativePath), reviewOriginal);
    assert.equal((await f.engine.view(r.id)).currentOutcome, "pass");
    const artifact = s.artifacts.find((a) => a.id === s.evidence[0].artifactIds[0])!;
    writeFileSync(join(f.storage.root, artifact.relativePath), "tampered");
    const view = await f.engine.view(r.id);
    assert.equal(view.freshness, "unknown");
    assert.equal(view.currentOutcome, "review");
    assert.equal(view.historicalOutcome, "pass");
  } finally {
    await f.close();
  }
});
test("pending approvals survive service restart and are explicitly resumed", async () => {
  const f = setup();
  let restarted: RunEngine | undefined;
  try {
    const r = await start(f, [step("g", "human.approval"), step("s", "artifact.summary")]);
    await wait(f.engine, r.id, "awaiting_approval");
    await f.engine.close();
    restarted = new RunEngine(f.storage);
    assert.equal(f.storage.get(r.id)?.status, "awaiting_approval");
    const state = f.storage.get(r.id)!,
      a = state.approvals[0];
    await restarted.decision(r.id, {
      approvalId: a.id,
      operationDigest: a.operationDigest,
      expectedRevision: state.revision,
      decision: "approve",
      actor: "tester",
      idempotencyKey: randomUUID(),
    });
    const ended = await wait(restarted, r.id, "completed");
    assert.equal(ended.attempts.filter((a) => a.stepId === "g").length, 1);
  } finally {
    await restarted?.close();
    await f.close();
  }
});
test("shutdown interrupts active work without automatically replaying it", async () => {
  const f = setup();
  try {
    const r = await start(
      f,
      [step("c", "command.check")],
      [
        {
          id: "long",
          description: "long",
          command: [process.execPath, "-e", "setInterval(()=>{},1000)"],
          required: true,
        },
      ],
    );
    for (
      let i = 0;
      i < 100 && !f.storage.get(r.id)?.events.some((e) => e.type === "check.started");
      i++
    )
      await sleep(20);
    await f.engine.close();
    assert.equal(f.storage.get(r.id)?.status, "interrupted");
    const restarted = new RunEngine(f.storage);
    assert.equal(f.storage.get(r.id)?.status, "interrupted");
    await restarted.close();
  } finally {
    await f.close();
  }
});
test("changing a file Skill after preview rejects execution", async () => {
  const f = setup();
  try {
    const file = join(f.root, "SKILL.md");
    writeFileSync(file, "original");
    f.agent.skills = [
      { id: "file", name: "file", description: "", execution: { kind: "file", path: file } },
    ];
    const draft = {
      project: f.project,
      task: "fixture",
      workflow: {
        schemaVersion: 2,
        id: "file-skill",
        name: "file-skill",
        revision: 1,
        steps: [step("skill", "skill.run", { skillId: "file" }, "agent")],
        agents: [f.agent],
      },
      criteria: [
        { id: "A", description: "A", command: [process.execPath, "--version"], required: true },
      ],
    };
    const preview = await f.engine.preview(draft);
    writeFileSync(file, "changed");
    await assert.rejects(
      () =>
        f.engine.start({
          ...draft,
          preflightToken: preview.preflightToken,
          confirmed: true,
          idempotencyKey: randomUUID(),
        }),
      /changed after preview/,
    );
    assert.equal(f.storage.list().length, 0);
  } finally {
    await f.close();
  }
});
test("external adapters execute actual commands only after separate approvals", async () => {
  const f = setup();
  try {
    f.storage.saveSetting(
      "studio",
      {
        environments: [
          {
            id: "disposable-test",
            name: "Disposable test",
            revision: 1,
            kind: "local",
            target: f.root,
            enabled: true,
            allowedOperations: [
              "remote.job",
              "deployment.apply",
              "release.apply",
              "observation.check",
            ],
            envNames: [],
          },
        ],
        mcpServers: [],
      },
      0,
    );
    const file = join(f.root, "deploy.log"),
      argv = [
        process.execPath,
        "-e",
        `require('fs').appendFileSync(${JSON.stringify(file)},'deployed\\n')`,
      ];
    const r = await start(f, [
      step("gate", "human.approval"),
      step("deploy", "deployment.apply", { argv, environmentId: "disposable-test" }),
      step("release", "release.apply", {
        argv,
        environmentId: "disposable-test",
        deploymentStepId: "deploy",
        percent: 10,
      }),
      step("observe", "observation.check", {
        environmentId: "disposable-test",
        scope: "Disposable CLI health check",
        releaseStepId: "release",
        argv: [process.execPath, "-e", 'console.log("healthy")'],
        minimumSamples: 2,
        intervalSeconds: 1,
        windowSeconds: 5,
      }),
    ]);
    let approvals = 0;
    for (let i = 0; i < 400; i++) {
      const s = f.storage.get(r.id)!;
      if (s.status === "awaiting_approval") {
        if (!approvals) assert.equal(existsSync(file), false);
        await approve(f, s);
        approvals++;
      }
      if (s.endedAt) break;
      await sleep(20);
    }
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(approvals, 4);
    assert.equal(readFileSync(file, "utf8"), "deployed\ndeployed\n");
    for (const table of ["deployments", "releases", "observations"])
      assert.equal(
        (f.storage.db.prepare(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n,
        1,
      );
    assert.equal(s.events.filter((e) => e.type === "observation.check.result").length, 2);
  } finally {
    await f.close();
  }
});
function deliveryEnvironment(f: ReturnType<typeof setup>) {
  f.storage.saveSetting(
    "studio",
    {
      mcpServers: [],
      environments: [
        {
          id: "local-test",
          name: "Local test",
          revision: 1,
          kind: "local",
          target: f.root,
          enabled: true,
          allowedOperations: [
            "remote.job",
            "deployment.apply",
            "release.apply",
            "observation.check",
          ],
          envNames: [],
        },
      ],
    },
    0,
  );
}
async function finishWithApprovals(f: ReturnType<typeof setup>, id: string) {
  for (let i = 0; i < 600; i++) {
    const s = f.storage.get(id)!;
    if (s.status === "awaiting_approval") await approve(f, s);
    if (s.endedAt) return s;
    await sleep(20);
  }
  throw Error("Operation timeout");
}
test("remote job polling uses the launched identity and stores every status artifact", async () => {
  const f = setup();
  try {
    deliveryEnvironment(f);
    const ledger = join(f.root, "poll-count"),
      startArgv = [
        process.execPath,
        "-e",
        'console.log(JSON.stringify({id:"job-42",status:"queued"}))',
      ],
      pollArgv = [
        process.execPath,
        "-e",
        `const fs=require('fs'),p=${JSON.stringify(ledger)};let n=fs.existsSync(p)?Number(fs.readFileSync(p)):0;fs.writeFileSync(p,String(++n));console.log(JSON.stringify({id:process.argv[1],status:n>1?'succeeded':'running'}))`,
        "{jobId}",
      ];
    const r = await start(f, [
      step("gate", "human.approval"),
      step("ci", "remote.job", {
        environmentId: "local-test",
        argv: startArgv,
        pollArgv,
        pollIntervalSeconds: 1,
        timeoutSeconds: 10,
      }),
    ]);
    const s = await finishWithApprovals(f, r.id);
    assert.equal(s.status, "completed");
    assert.equal(s.operations[0].externalRef, "job-42");
    assert.equal(s.operations[0].status, "succeeded");
    assert.ok(s.operations[0].artifactIds.length >= 3);
    assert.equal(readFileSync(ledger, "utf8"), "2");
  } finally {
    await f.close();
  }
});
test("unknown remote jobs reconcile by polling without relaunching a side effect", async () => {
  const f = setup();
  try {
    deliveryEnvironment(f);
    const ledger = join(f.root, "remote-status"),
      launches = join(f.root, "launches");
    writeFileSync(ledger, "running");
    const r = await start(f, [
      step("gate", "human.approval"),
      step("ci", "remote.job", {
        environmentId: "local-test",
        argv: [
          process.execPath,
          "-e",
          `require('fs').appendFileSync(${JSON.stringify(launches)},'once');console.log(JSON.stringify({id:'existing-job',status:'queued'}))`,
        ],
        pollArgv: [
          process.execPath,
          "-e",
          `console.log(JSON.stringify({id:process.argv[1],status:require('fs').readFileSync(${JSON.stringify(ledger)},'utf8')}))`,
          "{jobId}",
        ],
        pollIntervalSeconds: 1,
        timeoutSeconds: 1,
      }),
    ]);
    const s = await finishWithApprovals(f, r.id);
    assert.equal(s.status, "failed");
    assert.equal(s.operations[0].status, "unknown");
    writeFileSync(ledger, "succeeded");
    const value = { expectedRevision: s.revision, idempotencyKey: randomUUID(), actor: "tester" };
    await f.engine.reconcile(r.id, s.operations[0].id, value);
    await f.engine.reconcile(r.id, s.operations[0].id, value);
    const current = f.storage.get(r.id)!;
    assert.equal(current.status, "failed");
    assert.equal(current.operations[0].status, "succeeded");
    assert.equal(readFileSync(launches, "utf8"), "once");
    assert.equal(current.events.filter((e) => e.type === "operation.reconciled").length, 1);
  } finally {
    await f.close();
  }
});
test("observation metrics enforce configured thresholds and retain failed samples", async () => {
  const f = setup();
  try {
    deliveryEnvironment(f);
    const r = await start(f, [
      step("observe", "observation.check", {
        environmentId: "local-test",
        argv: [process.execPath, "-e", "console.log(JSON.stringify({errorRate:0.2}))"],
        scope: "local synthetic service signal",
        threshold: { path: "errorRate", operator: "lte", value: 0.1 },
        minimumSamples: 1,
        windowSeconds: 2,
      }),
    ]);
    const s = await finishWithApprovals(f, r.id);
    assert.equal(s.status, "failed");
    assert.equal(s.operations[0].status, "failed");
    assert.equal(s.operations[0].samples[0].value, 0.2);
    assert.equal(s.operations[0].samples[0].passed, false);
  } finally {
    await f.close();
  }
});
test("explicit rollback links its successful deployment and has its own approval", async () => {
  const f = setup();
  try {
    deliveryEnvironment(f);
    const r = await start(f, [
      step("gate", "human.approval"),
      step("deploy", "deployment.apply", {
        environmentId: "local-test",
        argv: [process.execPath, "-e", 'console.log("deployed")'],
      }),
      step("rollback", "deployment.apply", {
        environmentId: "local-test",
        argv: [process.execPath, "-e", 'console.log("rolled back")'],
        action: "rollback",
        deploymentStepId: "deploy",
      }),
    ]);
    const s = await finishWithApprovals(f, r.id);
    assert.equal(s.status, "completed");
    assert.equal(s.operations[1].action, "rollback");
    assert.equal(s.operations[1].deploymentId, s.operations[0].id);
    assert.notEqual(s.operations[1].approvalId, s.operations[0].approvalId);
  } finally {
    await f.close();
  }
});
test("JUnit failures override a zero process exit and copied report is digest checked", async () => {
  const f = setup();
  try {
    writeFileSync(join(f.repo, ".gitignore"), "junit.xml\n");
    execFileSync("git", ["-C", f.repo, "add", ".gitignore"]);
    execFileSync("git", [
      "-C",
      f.repo,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "ignore generated reports",
    ]);
    const workflow: WorkflowDef = {
      schemaVersion: 2,
      id: randomUUID(),
      name: "JUnit evidence",
      revision: 1,
      agents: [],
      steps: [step("checks", "command.check")],
    };
    const draft = {
      project: f.project,
      task: "Collect a real test report",
      workflow,
      criteria: [
        {
          id: "JUnit",
          description: "No test failures",
          command: [
            process.execPath,
            "-e",
            `require('fs').writeFileSync('junit.xml','<testsuite tests="3" failures="1"/>');console.log('report written')`,
          ],
          kind: "unit",
          reports: [{ path: "junit.xml", format: "junit" }],
          required: true,
        },
      ],
    };
    const preview = await f.engine.preview(draft),
      r = await f.engine.start({
        ...draft,
        preflightToken: preview.preflightToken,
        confirmed: true,
        idempotencyKey: randomUUID(),
      });
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(s.evidence[0].exitCode, 0);
    assert.equal(s.evidence[0].passed, false);
    assert.equal(s.outcome, "fail");
    assert.equal(s.evidence[0].reports?.[0].failures, 1);
    assert.equal(s.evidence[0].artifactIds.length, 2);
    const report = s.artifacts.find((a) => a.id === s.evidence[0].reports?.[0].artifactId)!;
    assert.ok(f.storage.readArtifact(report).toString().includes('failures="1"'));
  } finally {
    await f.close();
  }
});
test("explicit preparation commands pause before side effects and then precede acceptance checks", async () => {
  const f = setup();
  try {
    const output = join(f.root, "prepared"),
      workflow: WorkflowDef = {
        schemaVersion: 2,
        id: randomUUID(),
        name: "Preparation workflow",
        revision: 1,
        agents: [],
        steps: [
          step("prepare", "command.run", {
            argv: [
              process.execPath,
              "-e",
              `require('fs').writeFileSync(${JSON.stringify(output)},'ready')`,
            ],
          }),
          step("checks", "command.check"),
        ],
      };
    const draft = {
      project: f.project,
      task: "Prepare then verify",
      workflow,
      criteria: [
        {
          id: "ready",
          description: "Preparation ran",
          command: [
            process.execPath,
            "-e",
            `require('node:assert/strict').equal(require('fs').readFileSync(${JSON.stringify(output)},'utf8'),'ready')`,
          ],
          required: true,
        },
      ],
    };
    const preview = await f.engine.preview(draft),
      r = await f.engine.start({
        ...draft,
        preflightToken: preview.preflightToken,
        confirmed: true,
        idempotencyKey: randomUUID(),
      });
    const paused = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(existsSync(output), false);
    await approve(f, paused);
    const ended = await wait(f.engine, r.id, "completed");
    assert.equal(ended.evidence[0].passed, true);
    assert.equal(ended.outputs.prepare, "");
    assert.ok(ended.artifacts.some((a) => a.kind === "workflow-command"));
    assert.ok(
      ended.events.findIndex((e) => e.type === "command.completed") <
        ended.events.findIndex((e) => e.type === "check.started"),
    );
  } finally {
    await f.close();
  }
});
test("operator annotations are auditable, idempotent, revision checked, and leave run inputs immutable", async () => {
  const f = setup();
  try {
    const r = await start(f, [step("checks", "command.check")]);
    const s = await wait(f.engine, r.id, "completed"),
      frozen = JSON.stringify(s.input),
      revision = s.revision;
    const value = {
      expectedRevision: revision,
      humanMinutes: 12.5,
      reuse: null,
      actor: "local-operator",
      idempotencyKey: randomUUID(),
    };
    f.engine.annotate(r.id, value);
    f.engine.annotate(r.id, value);
    const saved = f.storage.get(r.id)!;
    assert.equal(saved.annotations?.humanMinutes, 12.5);
    assert.equal(saved.events.filter((e) => e.type === "annotation.updated").length, 1);
    assert.equal(JSON.stringify(saved.input), frozen);
    assert.equal(saved.status, "completed");
    assert.throws(
      () => f.engine.annotate(r.id, { ...value, idempotencyKey: randomUUID() }),
      /revision conflict/,
    );
    assert.throws(
      () =>
        f.engine.annotate(r.id, {
          ...value,
          expectedRevision: saved.revision,
          reuse: { teamId: "other", externalTeam: true, authorAssistance: "none" },
          idempotencyKey: randomUUID(),
        }),
      /copy origin/,
    );
  } finally {
    await f.close();
  }
});

test("bounded read-only loops create separate attempts and never repeat a side effect", async () => {
  const f = setup();
  try {
    let calls = 0;
    f.engine.ai.run = async () => ({
      text: "Deterministic analysis fixture " + ++calls,
      raw: "fixture",
      calls: [],
    });
    const r = await start(f, [
      step("analysis", "ai.analysis", {}, "agent"),
      step("repeat", "control.repeat", {
        targetStepId: "analysis",
        maxIterations: 3,
        condition: { criterionId: "AC-1", outcome: "review" },
      }),
      step("check", "command.check"),
    ]);
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(calls, 3);
    assert.deepEqual(
      s.attempts.filter((a) => a.stepId === "analysis").map((a) => a.attemptNo),
      [1, 2, 3],
    );
    assert.equal(s.evidence.length, 1);
    assert.equal(s.outcome, "review");
    assert.throws(
      () =>
        compileWorkflow({
          ...r.input.workflow,
          steps: [
            step("effect", "command.run", { argv: ["true"] }),
            step("loop", "control.repeat", {
              targetStepId: "effect",
              maxIterations: 2,
              condition: { criterionId: "AC-1", outcome: "review" },
            }),
          ],
        }),
      /read-only/,
    );
  } finally {
    await f.close();
  }
});

test("branch decisions use current evidence and skip the unselected forward path", async () => {
  const f = setup();
  try {
    f.engine.ai.run = async () => ({ text: "Unselected fixture", raw: "fixture", calls: [] });
    const r = await start(f, [
      step("check", "command.check"),
      step("branch", "control.branch", {
        condition: { criterionId: "AC-1", outcome: "review" },
        thenStepId: "delivery",
        elseStepId: "unselected",
      }),
      step("unselected", "ai.analysis", {}, "agent"),
      step("delivery", "artifact.summary"),
    ]);
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(
      s.attempts.some((a) => a.stepId === "unselected"),
      false,
    );
    assert.equal(s.evidence.length, 1);
    assert.ok(s.events.some((e) => e.type === "control.decision"));
    f.storage.saveSetting("studio", StoreSchema.parse(studioDefaults), 0);
    const method = previewRunMethod(f.storage, r.id);
    assert.ok(
      method.changes.some(
        (change) =>
          change.kind === "skipped" &&
          change.stepId === "unselected" &&
          change.evidence.eventSeqs.length > 0,
      ),
    );
    assert.equal(
      method.draft.executionTemplate!.some(
        (step) => step.id === "unselected" || step.type === "control.branch",
      ),
      false,
    );

    assert.throws(
      () =>
        compileWorkflow({
          ...r.input.workflow,
          steps: [
            step("branch", "control.branch", {
              condition: { criterionId: "AC-1", outcome: "review" },
              thenStepId: "implement",
              elseStepId: "gate",
            }),
            step("gate", "human.approval"),
            step("implement", "ai.implementation", {}, "agent"),
          ],
        }),
      /Every implementation path/,
    );
  } finally {
    await f.close();
  }
});

test("parallel read-only branches overlap, join once and preserve separate evidence artifacts", async () => {
  const f = setup();
  try {
    let active = 0,
      peak = 0;
    f.engine.ai.run = async () => {
      active++;
      peak = Math.max(peak, active);
      await sleep(80);
      active--;
      return { text: "Deterministic parallel analysis", raw: "fixture", calls: [] };
    };
    const r = await start(f, [
      step("analysis", "control.parallel", {
        concurrency: 2,
        branches: [
          { id: "a", title: "Architecture", agentId: "agent", prompt: "Read architecture" },
          { id: "b", title: "Tests", agentId: "agent", prompt: "Read tests" },
        ],
      }),
      step("check", "command.check"),
    ]);
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(peak, 2);
    assert.equal(
      s.attempts.filter((a) => a.stepId.startsWith("analysis__") && a.status === "succeeded")
        .length,
      2,
    );
    assert.equal(
      s.events.filter((e) => e.type === "step.completed" && e.step === "analysis").length,
      1,
    );
    assert.ok(s.artifacts.some((a) => a.kind === "parallel-analysis"));
    assert.equal(s.evidence.length, 1);
  } finally {
    await f.close();
  }
});

test("parallel failure aborts its siblings and never releases following commands", async () => {
  const f = setup();
  try {
    f.engine.ai.run = async (input) => {
      if (input.prompt.includes("Reject this fixture")) throw Error("Deterministic branch failure");
      await new Promise<void>((done, reject) => {
        const timer = setTimeout(done, 1000);
        input.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(Error("Sibling aborted"));
          },
          { once: true },
        );
      });
      return { text: "fixture", raw: "fixture", calls: [] };
    };
    const r = await start(f, [
      step("analysis", "control.parallel", {
        concurrency: 2,
        branches: [
          { id: "a", title: "A", agentId: "agent", prompt: "Wait" },
          { id: "b", title: "B", agentId: "agent", prompt: "Reject this fixture" },
        ],
      }),
      step("never", "command.check"),
    ]);
    const s = await wait(f.engine, r.id, "failed");
    assert.equal(
      s.attempts.some((a) => a.stepId === "never"),
      false,
    );
    assert.equal(s.evidence.length, 0);
  } finally {
    await f.close();
  }
});

test("run concurrency is bounded and cancelling queued work cannot launch it later", async () => {
  const f = setup();
  try {
    const criteria = [
      {
        id: "AC-1",
        description: "bounded",
        required: true,
        command: [process.execPath, "-e", "setTimeout(()=>console.log('done'),500)"],
      },
    ];
    const a = await start(f, [step("check", "command.check")], criteria);
    const b = await start(f, [step("check", "command.check")], criteria);
    const c = await start(f, [step("check", "command.check")], criteria);
    assert.equal(f.storage.get(c.id)?.status, "queued");
    await f.engine.cancel(c.id, randomUUID());
    await wait(f.engine, a.id, "completed");
    await wait(f.engine, b.id, "completed");
    assert.equal(f.storage.get(c.id)?.status, "cancelled");
    assert.equal(f.storage.get(c.id)?.worktree, null);
  } finally {
    await f.close();
  }
});

test("multi-project batches freeze all projects and create exactly one independent Run per project", async () => {
  const f = setup();
  try {
    const repo2 = join(f.root, "repo-two");
    execFileSync("git", ["clone", "-q", f.repo, repo2]);
    const batches = new RunBatches(f.storage, f.engine);
    const workflow = {
      schemaVersion: 2,
      id: "batch-workflow",
      name: "Batch check",
      revision: 1,
      agents: [],
      steps: [step("check", "command.check")],
    };
    const criteria = [
      {
        id: "AC",
        description: "real check",
        command: [process.execPath, "-e", "console.log('batch-evidence')"],
        required: true,
      },
    ];
    const preview = await batches.preview({
      name: "Two repositories",
      items: [
        { task: "Check project one", project: f.project, workflow, criteria },
        {
          task: "Check project two",
          project: { ...f.project, id: "project-two", source: { kind: "local", localPath: repo2 } },
          workflow,
          criteria,
        },
      ],
    });
    const input = {
      preflightToken: preview.preflightToken,
      confirmed: true,
      idempotencyKey: randomUUID(),
    };
    const created = await batches.start(input);
    assert.equal((await batches.start(input)).id, created.id);
    const batch = await batches.view(created.id);
    assert.equal(batch.items.length, 2);
    for (const item of batch.items) await wait(f.engine, item.runId, "completed");
    const completed = await batches.view(created.id);
    assert.equal(completed.status, "completed");
    assert.equal(completed.overallOutcome, "review");
    assert.equal(completed.atomic, false);
    assert.equal(f.storage.list().length, 2);
    assert.notEqual(
      f.storage.get(batch.items[0].runId)?.worktree,
      f.storage.get(batch.items[1].runId)?.worktree,
    );
  } finally {
    await f.close();
  }
});

test("a changed batch source cancels staged children before any checkout or command starts", async () => {
  const f = setup();
  try {
    const repo2 = join(f.root, "repo-two");
    execFileSync("git", ["clone", "-q", f.repo, repo2]);
    const batches = new RunBatches(f.storage, f.engine);
    const item = {
      task: "Check project",
      workflow: {
        schemaVersion: 2,
        id: "batch-fail",
        name: "Batch",
        revision: 1,
        agents: [],
        steps: [step("check", "command.check")],
      },
      criteria: [
        {
          id: "AC",
          description: "check",
          command: [process.execPath, "-e", "console.log('never')"],
          required: true,
        },
      ],
    };
    const preview = await batches.preview({
      name: "Changed source",
      items: [
        { ...item, project: f.project },
        {
          ...item,
          project: { ...f.project, id: "two", source: { kind: "local", localPath: repo2 } },
        },
      ],
    });
    writeFileSync(join(repo2, "uncommitted.txt"), "changed context");
    const { id } = await batches.start({
      preflightToken: preview.preflightToken,
      confirmed: true,
      idempotencyKey: randomUUID(),
    });
    const batch = await batches.view(id);
    assert.equal(batch.status, "failed");
    assert.equal(batch.items.length, 1);
    const staged = f.storage.get(batch.items[0].runId)!;
    assert.equal(staged.status, "cancelled");
    assert.equal(staged.worktree, null);
    assert.equal(staged.attempts.length, 0);
  } finally {
    await f.close();
  }
});

test("real check interruption is technical failure and retains streamed partial output", async () => {
  const f = setup();
  try {
    const r = await start(
      f,
      [step("check", "command.check")],
      [
        {
          id: "AC-1",
          description: "interrupted subprocess",
          required: true,
          command: [
            process.execPath,
            "-e",
            "console.log('partial evidence');process.kill(process.pid,'SIGTERM')",
          ],
        },
      ],
    );
    const s = await wait(f.engine, r.id, "failed");
    assert.match(s.error || "", /signal:SIGTERM/);
    assert.equal(s.evidence[0].terminationReason, "signal:SIGTERM");
    const log = s.artifacts.find((a) => a.kind === "process-log")!;
    assert.ok(log);
    assert.match(readFileSync(join(f.storage.root, log.relativePath), "utf8"), /partial evidence/);
    assert.equal(
      s.events.every((e) => e.payloadVersion === 1),
      true,
    );
  } finally {
    await f.close();
  }
});

test("ordinary failing command remains a completed Fail rather than a technical failure", async () => {
  const f = setup();
  try {
    const r = await start(
      f,
      [step("check", "command.check")],
      [
        {
          id: "AC-1",
          description: "failed assertion",
          required: true,
          command: [process.execPath, "-e", "process.exit(1)"],
        },
      ],
    );
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(s.outcome, "fail");
    assert.equal(s.evidence[0].terminationReason, null);
  } finally {
    await f.close();
  }
});

test("ambiguous independent review IDs cannot produce Pass", async () => {
  const f = setup();
  try {
    f.engine.ai.run = async () => ({
      raw: "explicit review protocol fixture",
      calls: [],
      text: JSON.stringify({
        outcome: "pass",
        criteria: [
          { id: "AC-1", status: "pass", reason: "first" },
          { id: "AC-1", status: "fail", reason: "conflict" },
        ],
      }),
    });
    const r = await start(f, [
      step("check", "command.check"),
      step("review", "ai.verification", {}, "agent"),
    ]);
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(s.outcome, "review");
  } finally {
    await f.close();
  }
});

test("conflicting cancellation keys cannot silently remove queued work", async () => {
  const f = setup();
  try {
    const criteria = [
      {
        id: "AC-1",
        description: "queue",
        required: true,
        command: [process.execPath, "-e", "setTimeout(()=>console.log('done'),700)"],
      },
    ];
    const a = await start(f, [step("check", "command.check")], criteria);
    const b = await start(f, [step("check", "command.check")], criteria);
    const c = await start(f, [step("check", "command.check")], criteria);
    assert.equal(f.storage.get(c.id)?.status, "queued");
    const key = randomUUID();
    f.storage.idempotent("cancel:" + key, { id: a.id }, () => ({ id: a.id }));
    await assert.rejects(f.engine.cancel(c.id, key), /Idempotency key/);
    await wait(f.engine, a.id, "completed");
    await wait(f.engine, b.id, "completed");
    await wait(f.engine, c.id, "completed");
  } finally {
    await f.close();
  }
});

test("unresolved structured blocking findings cannot be hidden behind aggregate Pass", async () => {
  const f = setup();
  try {
    f.engine.ai.run = async () => ({
      raw: "explicit review fixture",
      calls: [],
      text: JSON.stringify({
        outcome: "pass",
        criteria: [{ id: "AC-1", status: "pass", reason: "command passes" }],
        findings: [
          {
            id: "F1",
            criterionId: "AC-1",
            severity: "blocking",
            summary: "Missing business coverage",
            evidenceIds: [],
            resolved: false,
          },
        ],
      }),
    });
    const r = await start(f, [
      step("check", "command.check"),
      step("review", "ai.verification", {}, "agent"),
    ]);
    const s = await wait(f.engine, r.id, "completed");
    assert.equal(s.outcome, "review");
    assert.equal(s.review?.findings?.[0].id, "F1");
  } finally {
    await f.close();
  }
});

// Deterministic AI fixtures exercise actual check processes in disposable repositories.
for (const fix of [true, false]) {
  test(`review repair requests fresh approval and ${fix ? "closes with current evidence" : "stops after two rounds"}`, async () => {
    const f = setup();
    let writes = 0;
    try {
      f.engine.ai.run = async (input) => {
        if (input.write) {
          writes++;
          writeFileSync(join(input.cwd, "app.txt"), fix && writes > 1 ? "fixed" : "broken");
        }
        const passed = readFileSync(join(input.cwd, "app.txt"), "utf8") === "fixed";
        return {
          text: input.schema
            ? JSON.stringify({
                outcome: passed ? "pass" : "fail",
                criteria: [
                  { id: "AC-1", status: passed ? "pass" : "fail", reason: "Deterministic review" },
                ],
                findings: passed
                  ? []
                  : [
                      {
                        id: "bug",
                        criterionId: "AC-1",
                        severity: "blocking",
                        summary: "File is broken",
                        evidenceIds: [],
                        resolved: false,
                      },
                    ],
              })
            : "Fixture plan",
          raw: "Deterministic repair fixture",
          calls: [],
        };
      };
      const r = await start(
        f,
        [
          step("g", "human.approval"),
          step("i", "ai.implementation", {}, "agent"),
          step("c", "command.check"),
          step("v", "ai.verification", {}, "agent"),
          step("s", "artifact.summary"),
        ],
        [
          {
            id: "AC-1",
            description: "fixed file",
            command: [
              process.execPath,
              "-e",
              "process.exit(require('node:fs').readFileSync('app.txt','utf8') === 'fixed' ? 0 : 1)",
            ],
            required: true,
          },
        ],
      );
      await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
      const paused = await wait(f.engine, r.id, "awaiting_approval");
      assert.equal(writes, 1);
      assert.equal(paused.cursor, 3);
      const frozenInput = JSON.stringify(paused.input);
      await approve(f, paused);
      if (!fix) await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
      const completed = await wait(f.engine, r.id, "completed");
      assert.equal(completed.outcome, fix ? "pass" : "fail");
      assert.equal(writes, fix ? 2 : 3);
      assert.equal(JSON.stringify(completed.input), frozenInput);
      assert.ok(completed.evidence.some((e) => !e.passed));
      assert.equal(completed.evidence.at(-1)?.passed, fix);
      assert.equal(completed.repairRounds?.v, fix ? 1 : 2);
      assert.equal(readFileSync(join(f.repo, "app.txt"), "utf8"), "before\n");
    } finally {
      await f.close();
    }
  });
}

test("task criteria share one real check; human observations cannot override failed or stale evidence", async () => {
  const f = setup();
  try {
    const workflow = {
      schemaVersion: 2,
      id: "acceptance-plan",
      name: "acceptance",
      revision: 1,
      steps: [step("checks", "command.check")],
      agents: [],
    };
    const draft = {
      project: f.project,
      task: "Inspect two expected results",
      workflow,
      criteria: [
        { id: "AC-1", description: "Observe result one", methods: ["manual"] },
        { id: "AC-2", description: "Observe result two", methods: ["manual"] },
      ],
      checks: [
        {
          id: "shared-check",
          criterionIds: ["AC-1", "AC-2"],
          command: [process.execPath, "-e", 'console.log("executed-once")'],
        },
      ],
    };
    const preview = await f.engine.preview(draft);
    await assert.rejects(
      () =>
        f.engine.start({
          ...draft,
          checks: [{ ...draft.checks[0], command: [process.execPath, "-e", "process.exit(1)"] }],
          preflightToken: preview.preflightToken,
          confirmed: true,
          idempotencyKey: randomUUID(),
        }),
      /preview|Preview|changed|match/i,
    );
    const run = await f.engine.start({
      ...draft,
      preflightToken: preview.preflightToken,
      confirmed: true,
      idempotencyKey: randomUUID(),
    });
    const completed = await wait(f.engine, run.id, "completed");
    assert.equal(completed.events.filter((e) => e.type === "check.started").length, 1);
    assert.equal(completed.evidence.length, 2);
    assert.equal(completed.evidence[0].artifactIds[0], completed.evidence[1].artifactIds[0]);
    assert.equal((await f.engine.view(run.id)).currentOutcome, "review");
    const accept = async (criterionId: string) => {
      const view = await f.engine.view(run.id);
      const value = {
        expectedRevision: view.revision,
        expectedSnapshot: view.acceptanceSnapshot!,
        inputHash: view.inputHash,
        criterionId,
        outcome: "pass" as const,
        reason: "Observed expected result in the disposable checkout",
        actor: "tester",
        idempotencyKey: randomUUID(),
      };
      const result = await f.engine.accept(run.id, value);
      assert.deepEqual(await f.engine.accept(run.id, value), result);
      return value;
    };
    await accept("AC-1");
    assert.equal((await f.engine.view(run.id)).currentOutcome, "review");
    const latest = await accept("AC-2");
    assert.equal((await f.engine.view(run.id)).currentOutcome, "pass");
    assert.equal(f.storage.get(run.id)!.outcome, "review", "historical outcome remains immutable");
    await assert.rejects(
      () => f.engine.accept(run.id, { ...latest, idempotencyKey: randomUUID() }),
      /context changed/,
    );
    writeFileSync(join(completed.worktree!, "app.txt"), "changed after observation");
    assert.equal((await f.engine.view(run.id)).currentOutcome, "review");
    await assert.rejects(
      () =>
        f.engine.accept(run.id, {
          ...latest,
          expectedRevision: f.storage.get(run.id)!.revision,
          idempotencyKey: randomUUID(),
        }),
      /context changed/,
    );

    const failDraft = {
      ...draft,
      checks: [{ ...draft.checks[0], command: [process.execPath, "-e", "process.exit(1)"] }],
    };
    const failPreview = await f.engine.preview(failDraft);
    const failed = await f.engine.start({
      ...failDraft,
      preflightToken: failPreview.preflightToken,
      confirmed: true,
      idempotencyKey: randomUUID(),
    });
    await wait(f.engine, failed.id, "completed");
    const failView = await f.engine.view(failed.id);
    await f.engine.accept(failed.id, {
      expectedRevision: failView.revision,
      expectedSnapshot: failView.acceptanceSnapshot!,
      inputHash: failView.inputHash,
      criterionId: "AC-1",
      outcome: "pass",
      reason: "Operator says pass",
      actor: "tester",
      idempotencyKey: randomUUID(),
    });
    assert.equal((await f.engine.view(failed.id)).currentOutcome, "fail");
  } finally {
    await f.close();
  }
});

test("commandless human condition remains Review until an observation; unknown coverage is rejected", async () => {
  const f = setup();
  try {
    const draft = {
      project: f.project,
      task: "Observe current content",
      workflow: {
        schemaVersion: 2,
        id: "human-only",
        name: "human",
        revision: 1,
        steps: [step("checks", "command.check")],
        agents: [],
      },
      criteria: [{ id: "AC-1", description: "Read app.txt", methods: ["manual"] }],
    };
    await assert.rejects(
      () =>
        f.engine.preview({
          ...draft,
          checks: [{ id: "bad", criterionIds: ["unknown"], command: ["echo", "ok"] }],
        }),
      /known criterion/,
    );
    const preview = await f.engine.preview(draft);
    const run = await f.engine.start({
      ...draft,
      preflightToken: preview.preflightToken,
      confirmed: true,
      idempotencyKey: randomUUID(),
    });
    const completed = await wait(f.engine, run.id, "completed");
    assert.equal(completed.evidence.length, 0);
    const view = await f.engine.view(run.id);
    assert.equal(view.currentOutcome, "review");
    await f.engine.accept(run.id, {
      expectedRevision: view.revision,
      expectedSnapshot: view.acceptanceSnapshot!,
      inputHash: view.inputHash,
      criterionId: "AC-1",
      outcome: "pass",
      reason: "Read app.txt and observed before followed by newline",
      actor: "tester",
      idempotencyKey: randomUUID(),
    });
    assert.equal((await f.engine.view(run.id)).currentOutcome, "pass");
  } finally {
    await f.close();
  }
});

test("archiving a project blocks fresh previews and stale start tokens without changing existing Runs", async () => {
  const f = setup();
  try {
    const started = await start(f, [step("check", "command.check")]);
    const before = f.storage.get(started.id)!;
    f.storage.saveSetting("studio", { projects: [{ ...f.project, archived: true }] }, 0);
    const {
      preflightToken: _token,
      idempotencyKey: _key,
      confirmed: _confirmed,
      ...draft
    } = started.input;
    await assert.rejects(f.engine.preview(draft), /Restore the archived project/);
    await assert.rejects(
      f.engine.start({ ...started.input, idempotencyKey: randomUUID() }),
      /Restore the archived project/,
    );
    assert.deepEqual(f.storage.get(started.id)!.input, before.input);
    assert.equal(f.storage.list().length, 1);
  } finally {
    await f.close();
  }
});

test("step timeout tightens the frozen agent contract without overriding runtime or model", async () => {
  const f = setup();
  try {
    f.agent.runtime = "claude";
    f.agent.model = "fixture-model";
    const seen: { timeout: number; runtime: string; model: string }[] = [];
    f.engine.ai.run = async (input) => {
      seen.push({
        timeout: input.agent.timeout,
        runtime: input.agent.runtime,
        model: input.agent.model,
      });
      return { text: "Explicit deterministic fixture", raw: "fixture", calls: [] };
    };
    const r = await start(f, [
      { ...step("short", "ai.analysis", { prompt: "Observe" }, f.agent.id), timeoutMinutes: 0.5 },
      { ...step("bounded", "ai.analysis", { prompt: "Observe" }, f.agent.id), timeoutMinutes: 20 },
    ]);
    await wait(f.engine, r.id, "completed");
    assert.deepEqual(seen, [
      { timeout: 0.5, runtime: "claude", model: "fixture-model" },
      { timeout: 1, runtime: "claude", model: "fixture-model" },
    ]);
    assert.equal(f.storage.get(r.id)!.input.workflow.agents[0].timeout, 1);
  } finally {
    await f.close();
  }
});

test("saved method drafts cannot bypass promotion through a direct preview request", async () => {
  const f = setup();
  try {
    const workflow = compileWorkflow({
      schemaVersion: 2,
      id: "inert-method",
      name: "Inert method",
      revision: 1,
      agents: [],
      steps: [step("summary", "artifact.summary")],
    }).workflow;
    f.storage.saveSetting("studio", { flows: [{ id: workflow.id, lifecycle: "draft" }] }, 0);
    await assert.rejects(
      f.engine.preview({
        project: f.project,
        task: "Do not execute a draft",
        workflow,
        criteria: [{ id: "manual", description: "Manual review", methods: ["manual"] }],
      }),
      /Promote the workflow draft/,
    );
    assert.equal(f.storage.list().length, 0);
  } finally {
    await f.close();
  }
});

function autonomousDraft(f: ReturnType<typeof setup>) {
  const studio = StoreSchema.parse(studioDefaults);
  const command = [
    process.execPath,
    "-e",
    "process.exit(require('fs').readFileSync('app.txt','utf8')==='fixed'?0:1)",
  ];
  studio.agents.find((a) => a.id === "verifier")!.allowlist = [command.join(" ")];
  const flow = { ...studio.flows[0], react: true };
  const workflow = compile({ ...flow, steps: [] }, studio.agents);
  assert.deepEqual(workflow.steps, []);
  assert.deepEqual(workflow, compile(flow, studio.agents));
  return {
    project: f.project,
    workflow,
    task: "Make sure app.txt contains fixed",
    criteria: [{ id: "AC-1", description: "app is fixed", command, required: true }],
  };
}
async function launchAutonomous(f: ReturnType<typeof setup>, draft = autonomousDraft(f)) {
  const preview = await f.engine.preview(draft);
  return f.engine.start({
    ...draft,
    confirmed: true,
    preflightToken: preview.preflightToken,
    idempotencyKey: randomUUID(),
  });
}
test("ReAct includes failed evidence beyond the recent checks window, even with a screenshot pending", async () => {
  const f = setup();
  try {
    const draft = autonomousDraft(f);
    const criteria = Array.from({ length: 13 }, (_, i) => ({
      ...draft.criteria[0],
      id: "AC-" + i,
      methods: ["screenshot"],
      command: [],
    }));
    const input = {
      ...draft,
      criteria,
      checks: [
        { id: "file", command: draft.criteria[0].command, criterionIds: criteria.map((c) => c.id) },
      ],
    };
    f.engine.ai.run = async ({ prompt }) => {
      const o = JSON.parse(prompt.split("\n").at(-1)!);
      assert.equal(o.unmet.length, 13);
      if (o.currentChecks) {
        assert.equal(o.checks.length, 12);
        assert.equal(o.unmet[0].criterionId, "AC-0");
        assert.equal(o.unmet[0].outcome, "fail");
        assert.match(o.unmet[0].reason, /command executed and failed/);
        assert.equal(o.unmet[0].evidence[0].exitCode, 1);
        assert.equal(o.unmet[0].evidence[0].id, o.unmet[0].evidenceIds[0]);
      }
      return {
        text: JSON.stringify({
          action: o.currentChecks ? "stop" : "check:verifier",
          assignment: "Inspect",
          reason: "Fixture",
        }),
        calls: [],
        raw: "fixture",
      };
    };
    const { id } = await launchAutonomous(f, input);
    await approve(f, await wait(f.engine, id, "awaiting_approval"));
    const done = await wait(f.engine, id, "completed");
    assert.equal(done.outcome, "fail");
    assert.equal(done.events.filter((e) => e.type === "react.decision").length, 2);
  } finally {
    await f.close();
  }
});

test("ReAct counts new evidence as progress but not regenerated IDs across approvals", async () => {
  const f = setup();
  try {
    let calls = 0;
    f.engine.ai.run = async () => ({
      text: JSON.stringify({
        action: ++calls <= 3 ? "check:verifier" : "stop",
        assignment: "Inspect",
        reason: "Fixture",
      }),
      calls: [],
      raw: "fixture",
    });
    const { id } = await launchAutonomous(f);
    for (let i = 0; i < 3; i++) await approve(f, await wait(f.engine, id, "awaiting_approval"));
    const done = await wait(f.engine, id, "completed");
    assert.deepEqual(
      done.events.filter((e) => e.type === "react.repeated").map((e) => e.payload),
      [{ bot: "verifier", type: "command.check", steps: ["dispatch-2", "dispatch-3"] }],
    );
  } finally {
    await f.close();
  }
});

for (const review of [false, true]) {
  test(
    "ReAct requests a missing screenshot only after requested checks; independent review: " +
      review,
    async () => {
      const f = setup();
      try {
        const draft = autonomousDraft(f);
        const command = [process.execPath, "-e", "process.exit(0)"];
        draft.workflow.agents.find((a) => a.id === "verifier")!.allowlist = [command.join(" ")];
        const input = {
          ...draft,
          criteria: [
            {
              ...draft.criteria[0],
              command,
              methods: review ? ["screenshot", "review"] : ["screenshot"],
            },
          ],
        };
        let calls = 0;
        f.engine.ai.run = async ({ agent, prompt }) => {
          if (agent.id === "verifier")
            return {
              text: JSON.stringify({
                outcome: "pass",
                criteria: [{ id: "AC-1", status: "pass", reason: "File checked" }],
              }),
              calls: [],
              raw: "fixture",
            };
          assert.ok(++calls <= (review ? 2 : 1));
          if (calls === 2) assert.match(prompt, /Independent review required/);
          return {
            text: JSON.stringify({
              action: calls === 1 ? "check:verifier" : "dispatch:verifier",
              assignment: "Inspect",
              reason: "Fixture",
            }),
            calls: [],
            raw: "fixture",
          };
        };
        const { id } = await launchAutonomous(f, input);
        await approve(f, await wait(f.engine, id, "awaiting_approval"));
        const done = await wait(f.engine, id, "completed");
        assert.equal(done.outcome, "review");
        assert.equal(done.attempts.length, review ? 2 : 1);
        if (review) assert.equal(done.verifiedSnapshot, done.checkSnapshot);
        assert.match(
          done.events.find((e) => e.type === "react.human_required")!.message,
          /AC-1.*screenshot/,
        );
      } finally {
        await f.close();
      }
    },
  );
}
test("ReAct rejects forbidden checks before approval", async () => {
  const f = setup();
  try {
    const draft = autonomousDraft(f);
    draft.workflow.agents.find((a) => a.id === "verifier")!.allowlist = [];
    await assert.rejects(f.engine.preview(draft), /verifier Bot allowlist/);
  } finally {
    await f.close();
  }
});
test("ReAct freezes active Bots independently of steps and rejects conflicting contracts", () => {
  const { agents, flows } = StoreSchema.parse(studioDefaults);
  agents.push(
    { ...agents[0], id: "extra", name: "Specialist" },
    { ...agents[0], id: "retired", archived: true },
  );
  const flow = { ...flows[0], react: true };
  const workflow = compile(flow, agents);
  assert.ok(workflow.agents.some((a) => a.id === "extra"));
  const bundle = exportBundle({ ...flow, steps: [] }, agents, "bundle");
  assert.deepEqual(
    bundle.manifest.requiredAgentIds,
    workflow.agents.map((a) => a.id),
  );
  assert.ok(bundle.agents.some((a) => a.id === "extra"));
  assert.deepEqual(
    exportBundle({ ...flow, steps: [] }, agents, "references").manifest.requiredAgentIds,
    [],
  );
  assert.ok(!workflow.agents.some((a) => a.id === "retired"));
  assert.throws(
    () => compileWorkflow({ ...workflow, steps: [step("injected", "command.check")] }),
    /without steps/,
  );
  assert.throws(() => compileWorkflow({ ...workflow, executionMode: undefined }), /require steps/);
  assert.throws(
    () =>
      compileWorkflow({
        ...workflow,
        agents: [...workflow.agents, { ...agents[0], id: "main-agent" }],
      }),
    /Invalid ReAct Bot/,
  );
  assert.throws(
    () =>
      compile(
        flow,
        agents.filter((a) => a.id !== "verifier"),
      ),
    /active verifier/,
  );
});

for (const broken of [false, true]) {
  test(
    "ReAct: same goal, " +
      (broken ? "repair only after a failed command" : "no repair on passing command"),
    async () => {
      const f = setup();
      try {
        if (!broken) {
          writeFileSync(join(f.repo, "app.txt"), "fixed");
          execFileSync("git", [
            "-C",
            f.repo,
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=fixture@example.invalid",
            "commit",
            "-qam",
            "already fixed",
          ]);
        }
        const actions: string[] = [];
        // Only model calls are fixtures. Decisions depend on actual observations, not a script index.
        f.engine.ai.run = async (input) => {
          let text: string;
          if (input.agent.id === "main-agent") {
            assert.equal(input.write, false);
            assert.equal(input.cwd, input.attemptDir);
            for (const capability of [
              input.agent.skills,
              input.agent.tools,
              input.agent.mcpBindings,
              input.agent.allowlist,
              input.gatewayTools,
              input.commands,
              input.servers,
            ])
              assert.deepEqual(capability, []);
            const o = JSON.parse(input.prompt.split("\n").at(-1)!);
            if (!o.currentChecks) assert.equal(o.verdict, "review");
            const repair = o.candidates.find(
              (c: { gateway: string[]; skills: string[] }) =>
                c.gateway.includes("write_file") && c.skills.includes("Implement the fix"),
            );
            const action =
              o.verdict === "pass"
                ? "finish"
                : !o.currentChecks
                  ? "check:verifier"
                  : o.checks.at(-1).exitCode !== 0
                    ? repair.action
                    : "dispatch:verifier";
            actions.push(action);
            const checkAssignment = broken ? "" : "   ";
            text = JSON.stringify({
              action,
              assignment:
                action === "check:verifier"
                  ? checkAssignment
                  : action === repair.action
                    ? "Set app.txt to fixed"
                    : "Check app.txt",
              reason: "Inspect current evidence",
            });
          } else if (input.write) {
            assert.equal(input.agent.id, "implementer");
            assert.match(input.prompt, /Set app.txt to fixed/);
            assert.match(input.prompt, /"exitCode":1/);
            assert.ok(input.gatewayTools?.includes("write_file"));
            writeFileSync(join(input.cwd, "app.txt"), "fixed");
            text = "Fixed app.txt";
          } else {
            assert.equal(input.agent.id, "verifier");
            assert.equal(readFileSync(join(input.cwd, "app.txt"), "utf8"), "fixed");
            text = JSON.stringify({
              outcome: "pass",
              criteria: [{ id: "AC-1", status: "pass", reason: "File check" }],
              detour: null,
            });
          }
          return { raw: "Deterministic Bot fixture", calls: [], text };
        };
        const { id } = await launchAutonomous(f);
        for (const type of broken
          ? ["command.check", "ai.implementation", "command.check"]
          : ["command.check"]) {
          const waiting = await wait(f.engine, id, "awaiting_approval");
          assert.equal(waiting.attempts.at(-1)?.definition?.type, type);
          if (type === "command.check") {
            assert.equal(detail(waiting).pendingStep?.title, "Run frozen acceptance checks");
            assert.deepEqual(waiting.attempts.at(-1)?.definition?.config, {});
          }
          assert.equal(
            detail(waiting).pendingStep?.title,
            waiting.attempts.at(-1)?.definition?.title,
          );
          assert.equal(waiting.attempts.length, actions.length);
          if (type === "ai.implementation")
            assert.equal(readFileSync(join(waiting.worktree!, "app.txt"), "utf8"), "before\n");
          await approve(f, waiting);
        }
        const done = await wait(f.engine, id, "completed");
        assert.deepEqual(actions, [
          "check:verifier",
          ...(broken ? ["dispatch:implementer", "check:verifier"] : []),
          "dispatch:verifier",
          "finish",
        ]);
        assert.equal(done.outcome, "pass");
        assert.equal(done.verifiedSnapshot, done.checkSnapshot);
        assert.deepEqual(
          done.evidence.map((e) => e.exitCode),
          broken ? [1, 0] : [0],
        );
        assert.deepEqual(done.input.workflow.steps, []);
        assert.equal(detail(done).workflow.steps.length, actions.length - 1);
        assert.equal(done.events.filter((e) => e.type === "react.decision").length, actions.length);
        assert.equal(
          done.attempts.some((a) => a.definition?.agentId === "main-agent"),
          false,
        );
      } finally {
        await f.close();
      }
    },
  );
}

test("ReAct: dispatch Bot-specific MCP skill, then summarize and stop without claiming success", async () => {
  const f = setup();
  try {
    const draft = autonomousDraft(f);
    f.storage.saveSetting(
      "studio",
      {
        mcpServers: [
          {
            id: "fixture",
            name: "Fixture",
            transport: "stdio",
            command: process.execPath,
            args: [resolve("server/tests/fixtures/mcp.mts")],
            envNames: [],
            enabled: true,
          },
        ],
      },
      0,
    );
    const locator = draft.workflow.agents.find((b) => b.id === "locator")!;
    locator.mcpBindings = [{ serverId: "fixture", tools: ["echo"] }];
    locator.skills.push({
      id: "context",
      name: "Context",
      description: "Read context",
      execution: {
        kind: "mcp",
        serverId: "fixture",
        tool: "echo",
        arguments: { text: "Read app.txt" },
      },
    });
    const actions = ["dispatch:locator", "dispatch:summarizer", "stop"];
    f.engine.ai.run = async (input) => {
      assert.deepEqual(
        input.servers.map((s) => s.id),
        input.agent.id === "locator" ? ["fixture"] : [],
      );
      if (input.agent.id === "summarizer") {
        assert.deepEqual(input.gatewayTools, ["read_artifact"]);
        throw new AiRuntimeFailure("summary unavailable", { text: "", raw: "fixture", calls: [] });
      }
      const text =
        input.agent.id === "main-agent"
          ? JSON.stringify({
              action: actions.shift(),
              assignment: "Inspect context",
              reason: "Review context",
            })
          : "Context found";
      return { text, raw: "fixture", calls: [] };
    };
    const { id } = await launchAutonomous(f, draft);
    const done = await wait(f.engine, id, "completed");
    assert.equal(done.outcome, "review");
    assert.ok(done.limitations.some((l) => l.includes("Summary Bot failed")));
    assert.equal(done.events.filter((e) => e.type === "mcp.called").length, 1);
    assert.match(done.outputs["dispatch-2"], /## Evidence/);
  } finally {
    await f.close();
  }
});

for (const decision of [
  { action: "dispatch:implementer", assignment: "" },
  { action: "dispatch:locator", assignment: "   " },
  { action: "dispatch:implementer", assignment: 42 },
  { action: "check:verifier", assignment: null },
  { action: "check:verifier" },
]) {
  test("ReAct rejects invalid assignment: " + JSON.stringify(decision), async () => {
    const f = setup();
    try {
      f.engine.ai.run = async () => ({
        text: JSON.stringify({ ...decision, reason: "Fixture" }),
        raw: "fixture",
        calls: [],
      });
      const { id } = await launchAutonomous(f);
      const done = await wait(f.engine, id, "failed");
      assert.equal(done.attempts.length, 0);
      assert.equal(done.evidence.length, 0);
    } finally {
      await f.close();
    }
  });
}

for (const action of [
  "finish",
  "dispatch:main-agent",
  "dispatch:verifier",
  "dispatch:unknown",
  "dispatch:locator",
]) {
  test("ReAct guards unverified or unbounded decisions: " + action, async () => {
    const f = setup();
    try {
      f.engine.ai.run = async (input) => ({
        text:
          input.agent.id === "main-agent"
            ? JSON.stringify({ action, assignment: "Inspect", reason: "Fixture" })
            : "Details",
        raw: "fixture",
        calls: [],
      });
      const { id } = await launchAutonomous(f);
      const loop = action === "dispatch:locator";
      const done = await wait(f.engine, id, loop ? "completed" : "failed");
      assert.notEqual(done.outcome, "pass");
      assert.equal(done.attempts.length, loop ? maxAssignments : 0);
      if (loop) {
        const repeats = done.events.filter((e) => e.type === "react.repeated");
        assert.equal(repeats.length, maxAssignments - 1);
        assert.deepEqual(repeats[0].payload, {
          bot: "locator",
          type: "ai.analysis",
          steps: ["dispatch-1", "dispatch-2"],
        });
        assert.ok(done.events.some((e) => e.type === "react.exhausted"));
      }
    } finally {
      await f.close();
    }
  });
}

async function startDetourFixture(
  f: ReturnType<typeof setup>,
  options: {
    cap?: number;
    retryable?: boolean;
    target?: string;
    alwaysFail?: boolean;
    insideGate?: boolean;
  } = {},
) {
  let writes = 0;
  let reviews = 0;
  const writesByRun = new Map<string, number>();
  const reviewsByRun = new Map<string, number>();
  // Deterministic model protocol fixture, with actual isolated file changes and real check processes.
  f.engine.ai.run = async (input) => {
    if (input.write) {
      writes++;
      const runWrites = (writesByRun.get(input.runId) || 0) + 1;
      writesByRun.set(input.runId, runWrites);
      writeFileSync(
        join(input.cwd, "app.txt"),
        runWrites === 1 || options.alwaysFail ? "broken\n" : "fixed\n",
      );
      return {
        raw: "deterministic implementation fixture",
        calls: [],
        text: "Recorded local patch",
      };
    }
    reviews++;
    const runReviews = (reviewsByRun.get(input.runId) || 0) + 1;
    reviewsByRun.set(input.runId, runReviews);
    const pass = !options.alwaysFail && runReviews > 1;
    return {
      raw: "deterministic verifier fixture",
      calls: [],
      text: JSON.stringify({
        outcome: pass ? "pass" : "fail",
        criteria: [
          {
            id: "AC-1",
            status: pass ? "pass" : "fail",
            reason: "Actual command and checkout evidence",
          },
        ],
        detour: pass
          ? null
          : {
              retryable: options.retryable !== false,
              reentryStepId: options.target || "04",
              reason: "Fixture check found the recorded broken file",
            },
      }),
    };
  };
  const workflow: WorkflowDef = {
    schemaVersion: 2,
    id: randomUUID(),
    name: "Declared detour fixture",
    revision: 1,
    agents: [f.agent],
    detourPolicy: {
      trigger: "retryable-verification",
      fromStepId: "04",
      toStepId: "05",
      maxDetours: options.cap || 2,
    },
    steps: [
      step("03", "human.approval"),
      step("04", "ai.implementation", { prompt: "Fix app.txt" }, "agent"),
      ...(options.insideGate ? [step("gate-05", "human.approval")] : []),
      step("05", "command.check", {}, "agent"),
      step("06", "ai.verification", {}, "agent"),
      step("07", "human.approval"),
      step("08", "artifact.summary"),
    ],
  };
  const draft = {
    project: f.project,
    task: "Fix the fixture with bounded detours",
    workflow,
    criteria: [
      {
        id: "AC-1",
        description: "app is fixed",
        command: [
          process.execPath,
          "-e",
          "process.exit(require('fs').readFileSync('app.txt','utf8').trim()==='fixed'?0:1)",
        ],
        required: true,
      },
    ],
    checks: [],
    userId: "tester",
    humanMinutes: null,
  };
  const preview = await f.engine.preview(draft);
  const input = {
    ...draft,
    confirmed: true,
    preflightToken: preview.preflightToken,
    idempotencyKey: randomUUID(),
  };
  const result = await f.engine.start(input);
  return { ...result, input, counts: () => ({ writes, reviews }) };
}

test("declared detour executes a bounded repair, re-arms gates and records an immutable factual path", async () => {
  const f = setup();
  try {
    const r = await startDetourFixture(f, { insideGate: true });
    const inputHash = f.storage.get(r.id)!.inputHash;
    let state = await wait(f.engine, r.id, "awaiting_approval");
    await approve(f, state); // initial plan gate
    state = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "gate-05");
    await approve(f, state); // initial check gate
    state = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(state.detours?.length, 1);
    assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "04");
    assert.deepEqual(r.counts(), { writes: 1, reviews: 1 }); // no repeated side effect before approval
    await approve(f, state);
    state = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "gate-05");
    const gateApprovals = state.approvals.filter((a) => a.stepId === "gate-05");
    assert.equal(gateApprovals.length, 2);
    assert.notEqual(gateApprovals[0].operationDigest, gateApprovals[1].operationDigest);
    await approve(f, state);
    state = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "05");
    await approve(f, state); // repeated command approval, exact new attempt and snapshot
    state = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "07");
    await approve(f, state);
    state = await wait(f.engine, r.id, "completed");
    assert.equal(state.outcome, "pass");
    assert.equal(state.inputHash, inputHash);
    assert.deepEqual(state.input.workflow, JSON.parse(JSON.stringify(r.input.workflow)));
    assert.deepEqual(r.counts(), { writes: 2, reviews: 2 });
    assert.equal(state.detours![0].endedAtGate, "04");
    f.storage.saveSetting("studio", StoreSchema.parse(studioDefaults), 0);
    const manifest = previewRunMethod(f.storage, r.id);
    assert.ok(manifest.changes.some((change) => change.kind === "added"));
    assert.ok(manifest.changes.some((change) => change.kind === "edited"));
    assert.ok(
      manifest.changes.filter((change) => change.kind === "gate").length >=
        state.approvals.filter((a) => a.status === "approved").length,
    );
    assert.ok(manifest.changes.every((change) => change.evidence.eventSeqs.length > 0));
    const adoption = {
      expectedRunRevision: manifest.runRevision,
      expectedStudioRevision: manifest.studioRevision,
      operationDigest: manifest.digest,
      idempotencyKey: randomUUID(),
    };
    const adopted = adoptRunMethod(f.storage, r.id, adoption);
    assert.deepEqual(adoptRunMethod(f.storage, r.id, adoption), adopted);
    assert.throws(
      () => adoptRunMethod(f.storage, r.id, { ...adoption, idempotencyKey: randomUUID() }),
      /changed/,
    );
    const store = StoreSchema.parse(f.storage.setting("studio")!.value);
    const draft = store.flows.find((flow) => flow.id === adopted.id)!;
    assert.equal(draft.lifecycle, "draft");
    assert.equal(draft.adoptedFromRunId, r.id);
    assert.ok(draft.executionTemplate!.every((s) => !s.config.recordedReact));
    assert.deepEqual(draft.acceptanceTemplate, state.input.criteria);
    assert.equal(
      draft.executionTemplate!.filter((step) => step.type === "human.approval").length,
      state.approvals.filter((a) => a.status === "approved").length,
    );
    assert.deepEqual(f.storage.get(r.id)!.input, state.input);
    const definition = compileWorkflow({
      schemaVersion: 2,
      id: draft.id,
      executionMode: "recorded",
      name: draft.name,
      revision: draft.version,
      steps: draft.executionTemplate,
      agents: store.agents.filter((agent) => draft.steps.some((step) => step.agentId === agent.id)),
    }).workflow;
    await assert.rejects(
      f.engine.preview({ ...r.input, workflow: definition }),
      /Unrecognized|Promote/,
    );
    const frozenInput = JSON.stringify(state.input);
    f.storage.saveSetting(
      "studio",
      {
        ...store,
        flows: store.flows.map((flow) =>
          flow.id === draft.id ? { ...flow, lifecycle: "promoted" } : flow,
        ),
      },
      adopted.studioRevision,
    );
    const rerunDraft = {
      project: f.project,
      task: "Run the adopted exact path",
      workflow: definition,
      criteria: draft.acceptanceTemplate,
      checks: draft.checkTemplate,
    };
    const rerunPreview = await f.engine.preview(rerunDraft);
    const next = await f.engine.start({
      ...rerunDraft,
      confirmed: true,
      preflightToken: rerunPreview.preflightToken,
      idempotencyKey: randomUUID(),
    });
    for (let i = 0; i < 12; i++) {
      let nextState = f.storage.get(next.id)!;
      if (nextState.status === "completed") break;
      for (
        let poll = 0;
        poll < 300 && !["awaiting_approval", "completed", "failed"].includes(nextState.status);
        poll++
      ) {
        await sleep(20);
        nextState = f.storage.get(next.id)!;
      }
      if (nextState.status === "completed") break;
      assert.equal(nextState.status, "awaiting_approval");
      await approve(f, nextState);
    }
    const nextState = await wait(f.engine, next.id, "completed");
    assert.equal(nextState.outcome, "pass");
    assert.equal(
      nextState.events.some((event) => event.type === "repair.started"),
      false,
      "An adopted exact path cannot add undeclared repairs",
    );
    assert.equal(nextState.input.workflow.detourPolicy, undefined);
    assert.equal(JSON.stringify(f.storage.get(r.id)!.input), frozenInput);

    assert.ok(
      state.events.some(
        (e) =>
          e.type === "path.recorded" &&
          e.step === "04" &&
          (e.payload as { definition: StepDef }).definition.config.prompt
            ?.toString()
            .includes("Recorded retryable"),
      ),
    );
  } finally {
    await f.close();
  }
});

test("nonretryable verification and out-of-window requests never trigger autonomous repairs", async () => {
  for (const options of [{ retryable: false }, { target: "03" }]) {
    const f = setup();
    try {
      const r = await startDetourFixture(f, options);
      await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
      let state = await wait(f.engine, r.id, "awaiting_approval");
      assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "07");
      await approve(f, state);
      state = await wait(f.engine, r.id, "completed");
      assert.equal(state.detours?.length || 0, 0);
      assert.equal(state.outcome, "fail");
      assert.deepEqual(r.counts(), { writes: 1, reviews: 1 });
    } finally {
      await f.close();
    }
  }
});

test("a run reaches the detour cap once, stops at a human gate with Review and never crosses the following gate", async () => {
  const f = setup();
  try {
    const r = await startDetourFixture(f, { alwaysFail: true });
    for (let approvals = 0; approvals < 8; approvals++) {
      const state = await wait(f.engine, r.id, "awaiting_approval");
      if (state.detourExhausted) {
        assert.equal(state.detours!.length, 2);
        assert.deepEqual(r.counts(), { writes: 3, reviews: 3 });
        assert.equal(
          state.attempts.some((a) => a.stepId === "07"),
          false,
        );
        await approve(f, state);
        const ended = await wait(f.engine, r.id, "completed");
        assert.equal(ended.outcome, "review");
        assert.ok(state.outputs["06"]);
        assert.equal(ended.outputs["06"], state.outputs["06"]);
        assert.equal(
          ended.attempts.some((a) => a.stepId === "07" || a.stepId === "08"),
          false,
        );
        return;
      }
      await approve(f, state);
    }
    assert.fail("Detour cap did not stop execution");
  } finally {
    await f.close();
  }
});

test("choosing a later detour re-entry cannot skip a gate inside the declared window", async () => {
  const f = setup();
  try {
    const r = await startDetourFixture(f, { insideGate: true, target: "05" });
    await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
    await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
    const state = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(state.detours![0].reentryStepId, "05");
    assert.equal(state.approvals.find((a) => a.status === "pending")!.stepId, "gate-05");
    assert.deepEqual(r.counts(), { writes: 1, reviews: 1 });
    await f.engine.cancel(r.id, randomUUID());
  } finally {
    await f.close();
  }
});

test("restarting at a detour approval never replays a write, and stale snapshots invalidate that approval", async () => {
  const f = setup();
  let restarted: RunEngine | undefined;
  try {
    const r = await startDetourFixture(f);
    await approve(f, await wait(f.engine, r.id, "awaiting_approval"));
    const waiting = await wait(f.engine, r.id, "awaiting_approval");
    assert.equal(waiting.detours!.length, 1);
    await f.engine.close();
    restarted = new RunEngine(f.storage);
    let calls = 0;
    restarted.ai.run = async () => {
      calls++;
      throw Error("A stale detour must never execute");
    };
    await sleep(50);
    assert.equal(calls, 0);
    const current = f.storage.get(r.id)!;
    assert.equal(current.status, "awaiting_approval");
    assert.equal(current.inputHash, waiting.inputHash);
    writeFileSync(join(current.worktree!, "unexpected.txt"), "changed after approval request");
    const pending = current.approvals.find((a) => a.status === "pending")!;
    await assert.rejects(
      restarted.decision(r.id, {
        approvalId: pending.id,
        decision: "approve",
        operationDigest: pending.operationDigest,
        expectedRevision: current.revision,
        actor: "tester",
        idempotencyKey: randomUUID(),
      }),
      /snapshot changed/,
    );
    assert.equal(calls, 0);
    assert.equal(f.storage.get(r.id)!.outcome, "review");
  } finally {
    await restarted?.close();
    await f.close();
  }
});
