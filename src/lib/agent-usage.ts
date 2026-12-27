import type { Flow } from "@/lib/workflow-model";

/** Parallel analysis branches borrow agent contracts just like top-level steps. */
export function agentReferences(flow: Flow, agentId: string): string[] {
  return flow.steps.flatMap((step) => [
    ...(step.agentId === agentId ? [step.name] : []),
    ...(step.operation === "parallel-analysis" && Array.isArray(step.config.branches)
      ? step.config.branches.flatMap((branch) =>
          branch && typeof branch === "object" && branch.agentId === agentId
            ? [`${step.name} / ${String(branch.title || branch.id || agentId)}`]
            : [],
        )
      : []),
  ]);
}
