import { expect, it } from "vitest";
import { criterionEvidence, runProgress, stepProduction } from "@/lib/run-process";
import type { Flow } from "@/lib/workflow-model";
import type { RunDetail } from "@/types";

const flow = {
  steps: [
    { id: "01", gate: true, agentId: "implementer" },
    { id: "02", gate: true },
  ],
} as Flow;
const detail = (data: Record<string, unknown>) =>
  ({ attempts: [], approvals: [], events: [], artifacts: [], ...data }) as unknown as RunDetail;
it("counts latest attempts and latest gate decisions rather than retries or obsolete approvals", () => {
  const result = runProgress(
    flow,
    detail({
      attempts: [
        { stepId: "01", status: "succeeded" },
        { stepId: "01", status: "running" },
        { stepId: "02", status: "succeeded" },
      ],
      approvals: [
        { stepId: "gate-01", status: "approved" },
        { stepId: "gate-01", status: "invalidated" },
        { stepId: "02", status: "approved" },
      ],
    }),
  );
  expect(result).toEqual({ completed: 1, total: 2, approved: 1, gates: 2, percent: 50 });
  expect(runProgress({ ...flow, steps: [] }, detail({})).percent).toBe(0);
  expect(
    runProgress(flow, detail({ events: [{ step: "01", type: "step.skipped" }] })).completed,
  ).toBe(1);
});
it("summarizes only recorded commands, successful edits and artifacts owned by this step", () => {
  const result = stepProduction(
    flow.steps[0],
    detail({
      attempts: [
        { id: "a", stepId: "01" },
        { id: "b", stepId: "02" },
      ],
      events: [
        { step: "01", type: "command.completed" },
        { step: "01", type: "tool.called", payload: { name: "write_file", status: "succeeded" } },
        { step: "01", type: "tool.called", payload: { name: "write_file", status: "failed" } },
        { step: "01", type: "worktree.changed" },
        {
          step: "01",
          type: "tool.called",
          payload: { name: "run_approved_command", status: "succeeded" },
        },
        { step: "02", type: "command.completed" },
      ],
      artifacts: [
        { attemptId: "a", kind: "report", relativePath: "one.md" },
        { attemptId: "a", kind: "report", relativePath: "two.md" },
        { attemptId: "a", kind: "asset", relativePath: "shot.png" },
        { attemptId: "a", kind: "runtime", relativePath: "process.jsonl" },
        { attemptId: "b", kind: "report", relativePath: "other.md" },
      ],
    }),
  );
  expect(result).toEqual({
    commands: 2,
    edits: 1,
    formats: [
      ["md", 2],
      ["png", 1],
    ],
  });
});

it("shows the assessment's current evidence after a failed attempt is superseded", () => {
  const current = detail({
    checks: [
      { id: "AC", passed: false, reference: "old-artifact", output: "first attempt failed" },
      { id: "AC", passed: true, reference: "current-artifact", output: "sum passes" },
      { id: "AC", passed: false, reference: "unassessed-artifact", output: "unassessed attempt" },
    ],
    artifacts: [{ id: "old-artifact" }, { id: "current-artifact" }, { id: "unassessed-artifact" }],
    verification: {
      assessments: [{ criterionId: "AC", outcome: "pass", evidenceIds: ["current-evidence"] }],
      evidence: [
        { id: "old-evidence", criterionId: "AC", checkId: "test", artifactRefs: ["old-artifact"] },
        {
          id: "current-evidence",
          criterionId: "AC",
          checkId: "test",
          artifactRefs: ["current-artifact"],
        },
      ],
    },
  });
  expect(criterionEvidence(current, "AC")).toEqual({
    check: current.checks[1],
    artifactId: "current-artifact",
  });
});

it("keeps current failing evidence visible when one of several required checks fails", () => {
  const current = detail({
    checks: [
      { id: "AC", passed: false, reference: "failed-artifact", output: "current failure" },
      { id: "AC", passed: true, reference: "passed-artifact", output: "other check passed" },
    ],
    artifacts: [{ id: "failed-artifact" }, { id: "passed-artifact" }],
    verification: {
      assessments: [{ criterionId: "AC", outcome: "fail", evidenceIds: ["failure", "pass"] }],
      evidence: [
        { id: "failure", criterionId: "AC", checkId: "first", artifactRefs: ["failed-artifact"] },
        { id: "pass", criterionId: "AC", checkId: "second", artifactRefs: ["passed-artifact"] },
      ],
    },
  });
  expect(criterionEvidence(current, "AC").artifactId).toBe("failed-artifact");
});

it("keeps separate edit and command counts for repeated attempts", () => {
  const current = detail({
    attempts: [
      { id: "first", stepId: "01" },
      { id: "second", stepId: "01" },
    ],
    events: [
      { step: "01", attemptId: "first", type: "check.completed" },
      { step: "01", attemptId: "second", type: "check.completed" },
      {
        step: "01",
        attemptId: "second",
        type: "tool.called",
        payload: { name: "write_file", status: "succeeded" },
      },
    ],
  });
  expect(stepProduction(flow.steps[0], current, "first")).toMatchObject({ commands: 1, edits: 0 });
  expect(stepProduction(flow.steps[0], current, "second")).toMatchObject({ commands: 1, edits: 1 });
});
