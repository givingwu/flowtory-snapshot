import { z } from "zod";
import { Agent, Step } from "./contracts.mts";
import { FlowSchema } from "./studio.mts";

export const MethodEvidence = z.object({
  attemptIds: z.array(z.string()),
  eventSeqs: z.array(z.number().int()),
  approvalIds: z.array(z.string()),
  artifactIds: z.array(z.string()),
});
export const MethodChange = z.object({
  kind: z.enum(["skipped", "added", "edited", "gate", "unchanged"]),
  stepId: z.string(),
  name: z.string(),
  reason: z.string(),
  before: Step.optional(),
  after: Step.optional(),
  evidence: MethodEvidence,
});
export const RunMethodPreview = z.object({
  runId: z.string(),
  runRevision: z.number().int(),
  studioRevision: z.number().int(),
  digest: z.string(),
  baseVersion: z.number().int(),
  sourceRunCount: z.number().int(),
  changes: z.array(MethodChange),
  draft: FlowSchema,
  agents: z.array(Agent),
});
export const AdoptRunInput = z
  .object({
    expectedRunRevision: z.number().int(),
    expectedStudioRevision: z.number().int(),
    operationDigest: z.string().min(1),
    idempotencyKey: z.string().min(8).max(200),
  })
  .strict();
export type MethodPreview = z.infer<typeof RunMethodPreview>;
