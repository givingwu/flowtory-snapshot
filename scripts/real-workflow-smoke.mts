import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunEngine } from "../server/engine/engine.mts";
import { Storage } from "../server/storage/store.mts";
import { Agent, type AgentDef, type StepDef } from "../shared/contracts.mts";
import defaults from "../shared/default-studio.json" with { type: "json" };
import { AgentSchema, compile, FlowSchema } from "../src/lib/workflow-model.ts";

const root = mkdtempSync(join(tmpdir(), "flowtory-real-")),
  repo = join(root, "repo");
mkdirSync(repo);
execFileSync("git", ["init", "-q", repo]);
writeFileSync(join(repo, "sum.js"), "exports.sum=(a,b)=>a-b;\n");
writeFileSync(
  join(repo, "test.cjs"),
  "const assert=require('node:assert/strict');assert.equal(require('./sum.js').sum(2,3),5);console.log('sum passes');\n",
);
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
  id: "coder",
  name: "coder",
  purpose: "Fix and independently assess this tiny fixture",
  version: 1,
  tools: [],
  allowlist: [],
  context: "isolated",
  timeout: 3,
  writes: "worktree",
  model: process.argv.find((arg) => arg.startsWith("--model="))?.slice(8),
  runtime: process.argv.includes("--claude") ? "claude" : "codex",
  skills: [
    {
      id: "instructions",
      name: "repository practice",
      description: "",
      execution: {
        kind: "instructions",
        text: "Only change sum.js. Read before editing. Use the capability gateway.",
      },
    },
  ],
});
const step = (
  id: string,
  type: StepDef["type"],
  config: Record<string, unknown> = {},
): StepDef => ({
  id,
  type,
  title: id,
  agentId: type.startsWith("ai.") ? "coder" : undefined,
  dependsOn: [],
  config,
  capabilityProfile:
    type === "ai.implementation"
      ? "workspace-write"
      : type === "command.check"
        ? "commands"
        : "read-only",
});
const draft = {
  project: { id: "fixture", name: "real smoke", source: { kind: "local", localPath: repo } },
  task: "Fix sum(a,b) to add numbers. Keep the test unchanged.",
  workflow: process.argv.includes("--default")
    ? compile(FlowSchema.parse(defaults.flows[0]), AgentSchema.array().parse(defaults.agents))
    : {
        schemaVersion: 2,
        id: "real-smoke",
        name: "Real AI workflow",
        revision: 1,
        agents: [agent],
        steps: [
          step("analyze", "ai.analysis"),
          step("approve", "human.approval"),
          step("implement", "ai.implementation"),
          step("checks", "command.check", { parallel: true }),
          step("review", "ai.verification"),
          step("delivery", "artifact.summary"),
        ],
      },
  criteria: [
    {
      id: "sum",
      description: "sum(2,3) returns 5",
      command: [process.execPath, "test.cjs"],
      required: true,
    },
  ],
  userId: "local-smoke",
  humanMinutes: 0,
};
if (process.argv.includes("--claude")) {
  const runtimeAgents: AgentDef[] = draft.workflow.agents;
  for (const runtimeAgent of runtimeAgents) {
    runtimeAgent.runtime = "claude";
    runtimeAgent.model = process.argv.find((arg) => arg.startsWith("--model="))?.slice(8) || "";
  }
}
try {
  const preview = await engine.preview(draft);
  const { id } = await engine.start({
    ...draft,
    preflightToken: preview.preflightToken,
    confirmed: true,
    idempotencyKey: randomUUID(),
  });
  console.log(JSON.stringify({ root, id, runtime: agent.runtime }));
  let cursor = 0;
  for (let i = 0; i < 900; i++) {
    const s = storage.get(id)!;
    for (const e of s.events.filter((e) => e.seq > cursor)) {
      console.log(e.seq, e.type, e.step, e.message);
      cursor = e.seq;
    }
    if (s.status === "awaiting_approval") {
      const a = s.approvals.find((a) => a.status === "pending")!;
      await engine.decision(id, {
        approvalId: a.id,
        operationDigest: a.operationDigest,
        expectedRevision: s.revision,
        actor: "authorized-local-fixture",
        decision: "approve",
        idempotencyKey: randomUUID(),
      });
    }
    if (s.endedAt) {
      const view = await engine.view(id);
      console.log(
        JSON.stringify({
          status: s.status,
          outcome: s.outcome,
          currentOutcome: view.currentOutcome,
          freshness: view.freshness,
          calls: s.events.filter((e) => e.type === "tool.called").length,
          evidence: s.evidence.map((e) => ({ passed: e.passed, exitCode: e.exitCode })),
          error: s.error,
          source: readFileSync(join(repo, "sum.js"), "utf8"),
          result: s.worktree ? readFileSync(join(s.worktree, "sum.js"), "utf8") : null,
        }),
      );
      if (s.outcome !== "pass") process.exitCode = 1;
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 899) throw Error("Workflow timeout");
  }
} finally {
  await engine.close();
  storage.close();
}
