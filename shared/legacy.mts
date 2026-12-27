import { z } from "zod";
export const LegacyRecord = z.object({
  id: z.string(),
  originalId: z.string(),
  source: z.string(),
  importedAt: z.string(),
  sourceDigest: z.string(),
  sourceSchema: z.unknown(),
  historicalOutcome: z.unknown(),
  currentOutcome: z.literal("review"),
  freshness: z.literal("unknown"),
  readOnly: z.literal(true),
  value: z.record(z.string(), z.unknown()),
});
export type LegacyRecordDef = z.infer<typeof LegacyRecord>;
