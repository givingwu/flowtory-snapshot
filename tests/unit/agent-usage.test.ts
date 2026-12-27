import { expect, test } from "vitest";
import { agentReferences } from "@/lib/agent-usage";
import { bugfix } from "@/lib/workflow-model";

test("parallel branches count as bound agent references before removal", () => {
  const flow = structuredClone(bugfix);
  flow.steps = [
    {
      ...flow.steps[0],
      agentId: "planner",
      operation: "parallel-analysis",
      config: {
        branches: [
          { id: "review", agentId: "verifier" },
          { id: "plan", agentId: "planner" },
        ],
      },
    },
  ];
  expect(agentReferences(flow, "verifier")).toEqual([`${flow.steps[0].name} / review`]);
  expect(agentReferences(flow, "planner")).toHaveLength(2);
  expect(agentReferences(flow, "locator")).toEqual([]);
});
