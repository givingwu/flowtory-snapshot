import { z } from "zod";
import { Argv, type StepDef } from "./contracts.mts";
import { BranchConfig, ParallelConfig, RepeatConfig } from "./control.mts";

const bot = z
  .object({ prompt: z.string().optional(), recordedReact: z.literal(true).optional() })
  .strict();
const ai = bot.extend({ model: z.string().optional() });
const external = {
  argv: Argv,
  environmentId: z.string().min(1),
  pollArgv: Argv.optional(),
  timeoutSeconds: z.number().int().min(1).max(3600).optional(),
  pollIntervalSeconds: z.number().int().min(1).max(300).optional(),
};
const configs: Record<StepDef["type"], z.ZodType> = {
  "control.branch": BranchConfig,
  "control.repeat": RepeatConfig,
  "control.parallel": ParallelConfig,
  "ai.analysis": ai,
  "ai.implementation": ai,
  "ai.verification": ai,
  "human.approval": z.object({ reason: z.string().optional() }).strict(),
  "command.run": z
    .object({ argv: Argv, timeoutSeconds: z.number().int().min(1).max(3600).optional() })
    .strict(),
  "command.check": z
    .object({
      parallel: z.boolean().optional(),
      concurrency: z.number().int().min(1).max(8).optional(),
      criterionIds: z.array(z.string()).min(1).optional(),
    })
    .strict(),
  "skill.run": z.object({ skillId: z.string().min(1) }).strict(),
  "mcp.call": z
    .object({
      serverId: z.string().min(1),
      tool: z.string().min(1),
      arguments: z.record(z.string(), z.unknown()).optional(),
    })
    .strict(),
  "artifact.summary": bot,
  "remote.job": z.object(external).strict(),
  "deployment.apply": z
    .object({
      ...external,
      artifactId: z.string().optional(),
      action: z.enum(["apply", "rollback"]).optional(),
      deploymentStepId: z.string().optional(),
    })
    .strict(),
  "release.apply": z
    .object({
      ...external,
      deploymentStepId: z.string().min(1),
      audience: z.string().optional(),
      percent: z.number().min(0).max(100),
    })
    .strict(),
  "observation.check": z
    .object({
      ...external,
      windowSeconds: z.number().int().min(1).max(3600).optional(),
      intervalSeconds: z.number().int().min(1).max(300).optional(),
      minimumSamples: z.number().int().min(1).max(1000).optional(),
      sourceRunId: z.string().optional(),
      releaseStepId: z.string().optional(),
      scope: z.string().min(1),
      threshold: z
        .object({
          path: z.string().min(1),
          operator: z.enum(["lt", "lte", "eq", "gte", "gt"]),
          value: z.number(),
        })
        .strict()
        .optional(),
    })
    .strict(),
};
export function validateStepConfig(step: StepDef) {
  try {
    configs[step.type].parse(step.config);
  } catch (error) {
    throw Error(`${step.id}: invalid ${step.type} config: ${(error as Error).message}`);
  }
}
