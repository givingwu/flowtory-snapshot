import { z } from "zod";

/** Native reveal accepts a registered project ID, never a browser-supplied command or path. */
export const RevealProjectInput = z.object({ projectId: z.string().min(1) }).strict();

/** Only a saved run can identify its worktree; callers never provide a filesystem path. */
export const RevealRunWorktreeInput = z.object({ runId: z.string().min(1) }).strict();
