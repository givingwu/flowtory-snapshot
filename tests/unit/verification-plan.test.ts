import { describe, expect, it } from "vitest";
import { summarizeVerification } from "@/lib/verification-plan";
import { Criterion, PlannedCheck } from "@/shared/contracts.mts";

describe("verification planning summaries", () => {
  const condition = (id: string, methods: string[]) => ({
    ...Criterion.parse({ id, description: id, methods }),
    selected: true,
  });
  it("does not count project scripts or deselected/orphan checks as task coverage", () => {
    const selected = condition("AC-1", ["e2e"]);
    const excluded = { ...condition("AC-2", ["unit"]), selected: false };
    const project = {
      ...Criterion.parse({
        id: "project-test",
        description: "test",
        scope: "project",
        command: ["npm", "test"],
      }),
      selected: true,
    };
    const orphan = PlannedCheck.parse({
      id: "orphan",
      criterionIds: [excluded.id],
      command: ["npm", "test"],
    });
    const plan = summarizeVerification([selected, excluded, project], [orphan]);
    expect(plan.uncovered).toBe(1);
    expect(plan.commandCount).toBe(1);
    expect(plan.verificationCommands).toBe(0);
    expect(plan.criteria).toHaveLength(1);
  });
  it("counts one shared command once while covering both criteria", () => {
    const criteria = [condition("AC-1", ["e2e", "screenshot"]), condition("AC-2", ["api"])];
    const check = PlannedCheck.parse({
      id: "check",
      criterionIds: criteria.map((c) => c.id),
      command: ["node", "tests.mjs"],
    });
    const plan = summarizeVerification(criteria, [check]);
    expect(plan.covered).toHaveLength(2);
    expect(plan.commandCount).toBe(1);
    expect(plan.manual).toHaveLength(1);
  });
  it("requires a linked check for an automatic method even when manual observation is also planned", () => {
    const manualOnly = condition("AC-1", ["manual"]);
    const flow = condition("AC-2", ["e2e", "manual"]);
    const plan = summarizeVerification([manualOnly, flow], []);
    expect(plan.isCovered(manualOnly)).toBe(true);
    expect(plan.isCovered(flow)).toBe(false);
    expect(plan.commandCount).toBe(0);
  });
});
