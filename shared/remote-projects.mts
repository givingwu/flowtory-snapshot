import { z } from "zod";
export function parseRemoteUrl(input: string) {
  let value = input.trim();
  if (!value || value.length > 2048 || /[\s\x00-\x1f]/.test(value))
    throw Error("Enter a valid Git repository URL");
  if (/^git@[^:]+:/.test(value)) value = value.replace(/^git@([^:]+):/, "ssh://git@$1/");
  else if (!value.includes("://")) value = "https://" + value.replace(/^([^/:]+):/, "$1/");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error("Enter an HTTPS or SSH repository URL");
  }
  if (
    !["https:", "ssh:"].includes(url.protocol) ||
    url.password ||
    (url.username && !(url.protocol === "ssh:" && url.username === "git")) ||
    url.search ||
    url.hash
  )
    throw Error(
      "Tokens and passwords in repository URLs are refused; use the machine's Git credentials",
    );
  const path = url.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
  if (
    !url.hostname ||
    !/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)+$/.test(path) ||
    path.split("/").some((part) => part === "." || part === "..")
  )
    throw Error("Use a repository URL containing its owner and repository name");
  const name = path.split("/").at(-1)!;
  return {
    url: `${url.protocol}//${url.protocol === "ssh:" ? "git@" : ""}${url.host}/${path}.git`,
    host: url.hostname.toLowerCase(),
    repository: path,
    name,
    identity: `${url.host.toLowerCase()}/${path.toLowerCase()}`,
  };
}
export const RemoteUrlInput = z.object({ url: z.string().min(1).max(2048) }).strict();
export const RemoteProjectInfo = z.object({
  url: z.string(),
  host: z.string(),
  repository: z.string(),
  name: z.string(),
  identity: z.string(),
  branch: z.string(),
  branches: z.array(z.string()),
  visibility: z.enum(["public", "private", "unknown"]),
  empty: z.boolean(),
  existingProject: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type RemoteProjectInfo = z.infer<typeof RemoteProjectInfo>;
export const RemoteCloneInput = RemoteUrlInput.extend({
  name: z.string().trim().min(1).max(120),
  branch: z.string().max(256),
  idempotencyKey: z.string().uuid(),
}).strict();
export const RemoteCloneJob = z.object({
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  url: z.string(),
  identity: z.string(),
  branch: z.string(),
  status: z.enum(["cloning", "ready", "failed", "cancelled", "interrupted"]),
  startedAt: z.string(),
  progress: z.string(),
  error: z.string().nullable(),
  requestKey: z.string().optional(),
  requestDigest: z.string().optional(),
  localPath: z.string().optional(),
});
export type RemoteCloneJob = z.infer<typeof RemoteCloneJob>;
