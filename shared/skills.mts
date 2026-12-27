import { z } from "zod";
import { Skill } from "./contracts.mts";

/** Authenticated scan requests read skill declarations without executing them. */
export const SkillScanRequest = z.object({ path: z.string().min(1).max(4096).optional() }).strict();
export const SkillScanResult = z.object({
  folders: z.array(
    z.object({
      path: z.string(),
      count: z.number(),
      status: z.enum(["scanned", "missing", "unavailable"]),
    }),
  ),
  skills: z.array(z.object({ path: z.string(), skill: Skill })),
  truncated: z.boolean(),
});
export type SkillScanResponse = z.infer<typeof SkillScanResult>;
