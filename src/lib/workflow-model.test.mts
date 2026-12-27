import assert from "node:assert/strict";
import { test } from "vitest";
import {
  agents,
  BundleSchema,
  bugfix,
  compile,
  exportBundle,
  FlowSchema,
} from "@/lib/workflow-model.ts";
import { compileWorkflow } from "../../server/domain/compiler.mts";

test("bundle freezes every bound agent without project data", () => {
  const b = exportBundle(bugfix, agents, "bundle");
  assert.equal(b.agents.length, 5);
  assert.equal("projects" in b, false);
  assert.equal(BundleSchema.parse(b).workflow.id, bugfix.id);
  assert.throws(() => exportBundle(bugfix, [], "bundle"));
});
test("compiler supports parallel acceptance and rejects missing agents", () => {
  const { workflow } = compileWorkflow(compile(bugfix, agents));
  assert.equal(workflow.schemaVersion, 2);
  assert.ok(workflow.steps.some((s) => s.type === "command.check" && s.config.parallel));
  assert.throws(() => compile(bugfix, []), /missing/i);
});
test("gates precede mutation and frozen versions do not follow edits", () => {
  const f = structuredClone(bugfix),
    w = compileWorkflow(compile(f, agents)).workflow;
  const i = w.steps.findIndex((s) => s.type === "ai.implementation");
  assert.ok(w.steps.slice(0, i).some((s) => s.type === "human.approval"));
  f.steps[0].name = "changed";
  assert.notEqual(w.steps[0].title, "changed");
  assert.ok(w.agents.length > 0);
});
test("invalid revisions are rejected", () =>
  assert.equal(FlowSchema.safeParse({ ...bugfix, version: 0 }).success, false));

test("editor compiler rejects command config typos before saving or previewing", () => {
  const flow = structuredClone(bugfix);
  flow.steps = [
    { ...flow.steps[0], operation: "command", config: { argv: ["npm", "ci"], timeoutMs: 180000 } },
  ];
  assert.throws(() => compile(flow, agents), /timeoutMs/);
  flow.steps[0].config = { argv: ["npm", "ci"], timeoutSeconds: 180 };
  assert.equal(compile(flow, agents).steps[0].type, "command.run");
});

test("runtime and model are frozen from agent contracts while step budgets remain independent", () => {
  const all = structuredClone(agents);
  all[0].runtime = "claude";
  all[0].model = "fixture-model";
  const flow = structuredClone(bugfix);
  flow.steps[0].budget = 0.5;
  const first = compileWorkflow(compile(flow, all));
  all[0].runtime = "codex";
  all[0].model = "new-model";
  const second = compileWorkflow(compile(flow, all));
  assert.equal(first.workflow.agents[0].runtime, "claude");
  assert.equal(first.workflow.agents[0].model, "fixture-model");
  assert.equal(
    first.workflow.steps.find((step) => step.id === flow.steps[0].id)?.timeoutMinutes,
    0.5,
  );
  assert.notEqual(first.hash, second.hash);
});
