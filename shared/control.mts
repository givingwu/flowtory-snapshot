import { z } from "zod";

export const ControlCondition = z
  .object({
    criterionId: z.string().min(1),
    outcome: z.enum(["pass", "fail", "review"]),
  })
  .strict();
export const BranchConfig = z
  .object({
    condition: ControlCondition,
    thenStepId: z.string().min(1),
    elseStepId: z.string().min(1),
  })
  .strict();
export const RepeatConfig = z
  .object({
    condition: ControlCondition,
    targetStepId: z.string().min(1),
    maxIterations: z.number().int().min(2).max(5),
  })
  .strict();
export const ParallelConfig = z
  .object({
    concurrency: z.number().int().min(1).max(4).default(2),
    branches: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
            title: z.string().min(1),
            agentId: z.string().min(1),
            prompt: z.string().default(""),
          })
          .strict(),
      )
      .min(2)
      .max(8),
  })
  .strict();
