import { z } from "zod";

const Path = z
  .string()
  .min(1)
  .max(4096)
  .refine((p) => !p.includes("\0"));
export const BrowseFoldersInput = z.object({ path: Path.optional() }).strict();
export const FolderEntry = z.object({ name: z.string(), path: Path }).strict();
export const BrowseFoldersResult = z
  .object({
    roots: z.array(FolderEntry).min(1),
    path: Path,
    parent: Path.nullable(),
    directories: z.array(FolderEntry).max(200),
    truncated: z.boolean(),
  })
  .strict();
export const FolderErrorCode = z.enum([
  "INVALID_PATH",
  "OUTSIDE_ROOT",
  "UNAVAILABLE",
  "CONFIGURATION",
]);
export const FolderErrorResult = z.object({ error: FolderErrorCode }).strict();
export type FolderListing = z.infer<typeof BrowseFoldersResult>;
