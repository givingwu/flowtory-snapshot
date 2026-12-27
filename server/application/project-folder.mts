import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, sep } from "node:path";
import type { ProjectDef } from "../../shared/contracts.mts";
import { ProjectFolderInfo } from "../../shared/project-options.mts";
import { ProcessManager } from "../adapters/process.mts";

const processes = new ProcessManager();
export async function folderOwner(
  path: string,
  projects: Pick<ProjectDef, "id" | "name" | "source">[],
  exclude?: string,
) {
  for (const project of projects) {
    if (project.id === exclude || project.source.kind !== "local") continue;
    try {
      if ((await realpath(project.source.localPath)) === path)
        return { id: project.id, name: project.name };
    } catch {
      /* Existing unavailable folders remain registered. */
    }
  }
  return null;
}
export async function inspectProjectFolder(
  value: string,
  projects: Pick<ProjectDef, "id" | "name" | "source">[] = [],
) {
  if (!isAbsolute(value)) throw Error("Use an absolute folder path");
  const path = await realpath(value);
  if (!(await stat(path)).isDirectory()) throw Error("Folder is not a directory");
  const git = async (args: string[]) => {
    const result = await processes.run(
      "folder-inspect",
      ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-C", path, ...args],
      {
        cwd: path,
        timeoutMs: 10000,
      },
    );
    return result.error ? null : result.stdout.trim();
  };
  const top = await git(["rev-parse", "--show-toplevel"]);
  const gitRoot = top && (await realpath(top)) === path ? path : null;
  const baseCommit = gitRoot ? await git(["rev-parse", "--verify", "HEAD"]) : null;
  const branch = gitRoot
    ? (await git(["branch", "--show-current"])) || baseCommit?.slice(0, 8) || null
    : null;
  const home = homedir();
  return ProjectFolderInfo.parse({
    path,
    name: basename(path) || path,
    displayPath:
      path === home ? "~" : path.startsWith(home + sep) ? "~" + path.slice(home.length) : path,
    gitRoot,
    branch,
    hasCommit: !!baseCommit,
    baseCommit,
    dirty: gitRoot ? !!(await git(["status", "--porcelain"])) : false,
    existingProject: await folderOwner(path, projects),
  });
}
