import { z } from "zod";
import { usesReactTools, validateSummaryBot } from "./bot-tools.mts";
import type { WorkflowDef } from "./contracts.mts";

export const DetourPolicy = z
  .object({
    trigger: z.literal("retryable-verification"),
    fromStepId: z.string().min(1),
    toStepId: z.string().min(1),
    maxDetours: z.number().int().min(1).max(2),
  })
  .strict();

/** A verifier's explicit decision; free-form wording is never a retry trigger. */
export const DetourDecision = z
  .object({
    retryable: z.boolean(),
    reentryStepId: z.string().min(1),
    reason: z.string().min(1),
  })
  .strict();

export const DetourRecord = z
  .object({
    number: z.number().int().min(1).max(2),
    cap: z.number().int().min(1).max(2),
    reentryStepId: z.string().min(1),
    reason: z.string().min(1),
    durationMs: z.number().nonnegative(),
  })
  .strict()
  .refine((record) => record.number <= record.cap);

export type DetourExecution = z.infer<typeof DetourRecord> & {
  triggerStepId: string;
  triggerAttemptId: string;
  startedAt: string;
  endedAt: string | null;
  endedAtGate?: string;
  returned?: boolean;
  pendingGateIds?: string[];
  artifactIds: string[];
};

/** The window contains local work only; detours never replay external adapters or control edges. */
export function validateDetourPolicy(workflow: WorkflowDef) {
  const { steps } = workflow;
  for (const summary of steps.filter(
    (s) => s.type === "artifact.summary" && s.agentId && usesReactTools(workflow, s),
  )) {
    validateSummaryBot(workflow.agents.find((a) => a.id === summary.agentId));
  }
  const policy = workflow.detourPolicy;
  if (!policy) return;
  const from = workflow.steps.findIndex((s) => s.id === policy.fromStepId);
  const to = workflow.steps.findIndex((s) => s.id === policy.toStepId);
  const verify = workflow.steps.findIndex((s, i) => i >= to && s.type === "ai.verification");
  if (
    from < 0 ||
    to < from ||
    verify < to ||
    workflow.steps[from].type === "human.approval" ||
    workflow.steps[to].type === "human.approval"
  )
    throw Error(
      "Detours need an ordered local re-entry window followed by independent verification",
    );
  for (const step of workflow.steps.slice(from, verify + 1)) {
    if (
      ![
        "ai.analysis",
        "ai.implementation",
        "command.check",
        "ai.verification",
        "human.approval",
      ].includes(step.type)
    )
      throw Error("Detours cannot replay external operations, executable skills, or control edges");
    const agent = workflow.agents.find((a) => a.id === step.agentId);
    if (
      agent?.mcpBindings.length ||
      agent?.skills.some(
        (skill) =>
          skill.enabled !== false &&
          skill.execution &&
          ["command", "mcp"].includes(skill.execution.kind),
      )
    )
      throw Error("Detour agents must stay inside local worktree capabilities");
  }
}

export const DetourHistory = z.object({
  records: z.array(
    z.object({
      runId: z.string(),
      number: z.number().int(),
      cap: z.number().int(),
      reentryStepId: z.string(),
      reason: z.string(),
      durationMs: z.number().nonnegative(),
      endedAtGate: z.string().optional(),
      verdict: z.string().nullable(),
      status: z.string(),
      exhausted: z.boolean().optional(),
    }),
  ),
});
