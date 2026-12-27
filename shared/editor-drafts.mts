import { z } from "zod";
import { Agent, Criterion, PlannedCheck } from "./contracts.mts";
import { FlowSchema, StepSchema } from "./studio.mts";

/** Draft validation preserves incomplete edits without making them executable inputs. */
export const FlowEditorDraft = FlowSchema.extend({
  name: z.string(),
  steps: z.array(StepSchema.extend({ name: z.string(), budget: z.number() })).min(1),
});
export const AgentEditorDraft = Agent.extend({
  name: z.string(),
  timeout: z.number(),
  version: z.number(),
});
export const RunEditorDraft = z.object({
  executorId: z.string().default("verifier"),
  flowId: z.string(),
  projectId: z.string(),
  task: z.string(),
  conditions: z.array(Criterion.extend({ description: z.string(), selected: z.boolean() })),
  checks: z.array(PlannedCheck),
});
/** The exact starting definition prevents restoring an old draft over a new revision. */
export const DraftEnvelope = z.object({
  version: z.literal(1),
  baseline: z.string(),
  value: z.unknown(),
});
