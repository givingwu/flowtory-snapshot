import type { Agent, Flow } from "@/lib/workflow-model";

/** A one-off execution contract, never added to the workflow library. */
export function quickRunFlow(agent: Agent, id: string): Flow {
  return {
    id,
    name: "Quick run",
    version: 1,
    source: "ad-hoc",
    description: agent.purpose,
    archived: false,
    steps: [
      {
        id: "01",
        name: "Run approved commands",
        agentId: agent.id,
        operation: "testgen",
        description: "Run only the commands explicitly approved for this run.",
        produces: "command evidence",
        inputs: [],
        budget: agent.timeout,
        gate: true,
        parallel: false,
        conditionMapped: true,
        config: {},
      },
      {
        id: "02",
        name: "Summarize evidence",
        agentId: agent.id,
        operation: "summary",
        description: "Summarize recorded evidence without inferring business acceptance.",
        produces: "delivery.md",
        inputs: [],
        budget: agent.timeout,
        gate: false,
        parallel: false,
        conditionMapped: true,
        config: {},
      },
    ],
  };
}
