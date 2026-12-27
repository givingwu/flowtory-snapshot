import { expect, it } from "vitest";
import { recordedDetours } from "@/lib/detours";
import { quickRunFlow } from "@/lib/quick-run";
import { agents, bugfix, compile } from "@/lib/workflow-model";
import { Workflow } from "@/shared/contracts.mts";
import type { RunDetail } from "@/types";

it("quick runs freeze the selected executor and require command approval without changing the library", () => {
  const verifier = structuredClone(agents.find((a) => a.id === "verifier")!);
  const before = structuredClone(verifier);
  const flow = quickRunFlow(verifier, "quick-fixture");
  const contract = Workflow.parse({ ...compile(flow, [verifier]), runKind: "ad-hoc" });
  expect(contract.steps.map((step) => step.type)).toEqual([
    "human.approval",
    "command.check",
    "artifact.summary",
  ]);
  expect(contract.agents).toEqual([verifier]);
  expect(contract.runKind).toBe("ad-hoc");
  expect(verifier).toEqual(before);
});

it("drafts stay inert and bounded detour policies survive contract compilation", () => {
  expect(() => compile({ ...bugfix, lifecycle: "draft" }, agents)).toThrow(/Promote/);
  const policy = {
    trigger: "retryable-verification" as const,
    fromStepId: "04",
    toStepId: "05",
    maxDetours: 2,
  };
  const contract = compile({ ...bugfix, detourPolicy: policy }, agents);
  expect(Workflow.parse(contract).detourPolicy).toEqual(policy);
  expect(() =>
    Workflow.parse({ ...contract, detourPolicy: { ...policy, maxDetours: 3 } }),
  ).toThrow();
});

it("only structured, bounded detour records are presented as detour facts", () => {
  const payload = {
    number: 1,
    cap: 2,
    reentryStepId: "04",
    reason: "retryable verify failure",
    durationMs: 240000,
  };
  const detail = {
    events: [
      { type: "step.completed", message: "detour 1 of 2", payload },
      { type: "detour.completed", payload: { ...payload, number: 3 } },
      { type: "detour.completed", payload: { ...payload, cap: 1, number: 2 } },
      { type: "detour.completed", at: "2026-11-28T01:00:00Z", seq: 4, payload },
    ],
  } as RunDetail;
  expect(recordedDetours(detail)).toEqual([{ ...payload, at: "2026-11-28T01:00:00Z", seq: 4 }]);
  expect(recordedDetours()).toEqual([]);
});
