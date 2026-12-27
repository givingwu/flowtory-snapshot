import { z } from "zod";
import { StartInput } from "./contracts.mts";

export const BatchDraft = z
  .object({
    name: z.string().min(1).max(200),
    items: z
      .array(StartInput.omit({ preflightToken: true, idempotencyKey: true, confirmed: true }))
      .min(2)
      .max(8),
  })
  .strict()
  .superRefine((value, context) => {
    if (new Set(value.items.map((item) => item.project.id)).size !== value.items.length)
      context.addIssue({ code: "custom", message: "A batch needs distinct Projects" });
  });
export const BatchStart = z
  .object({
    preflightToken: z.string(),
    confirmed: z.literal(true),
    idempotencyKey: z.string().min(8).max(200),
  })
  .strict();
export interface RunBatch {
  id: string;
  name: string;
  status: "staging" | "running" | "completed" | "failed" | "interrupted";
  createdAt: string;
  items: { projectId: string; projectName: string; runId: string }[];
  error?: string;
}

export type BatchView = Omit<RunBatch, "items"> & {
  items: (RunBatch["items"][number] & {
    status: string;
    outcome: string | null;
    revision: number;
  })[];
  overallOutcome: string | null;
  atomic: false;
  limitation: string;
};
export interface BatchPreview {
  name: string;
  projects: {
    id: string;
    name: string;
    baseCommit: string;
    dirty: boolean;
    task: string;
    commands: string[][];
  }[];
  preflightToken: string;
}
