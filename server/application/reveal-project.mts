import { realpath, stat } from "node:fs/promises";
import { RevealProjectInput } from "../../shared/project-actions.mts";
import type { Project } from "../../shared/studio.mts";
import { ProcessManager } from "../adapters/process.mts";

const processes = new ProcessManager();
/** Resolve the saved folder and launch Finder once, without a shell or automatic retries. */
export async function revealProject(
  input: unknown,
  projects: Project[],
  options = {
    platform: process.platform,
    run: (path: string) =>
      processes.run("reveal-project", ["/usr/bin/open", path], { cwd: path, timeoutMs: 10000 }),
  },
) {
  const { projectId } = RevealProjectInput.parse(input);
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw Object.assign(Error("Project not found"), { status: 404 });
  if (project.source.kind !== "local")
    throw Object.assign(Error("Remote projects have no local folder"), { status: 400 });
  if (options.platform !== "darwin")
    throw Object.assign(Error("Reveal in Finder requires macOS on the server"), { status: 501 });
  const path = await realpath(project.source.localPath);
  if (!(await stat(path)).isDirectory()) throw Error("Project folder is unavailable");
  const result = await options.run(path);
  if (result.error) throw Error("Finder could not open the project folder");
  return { revealed: true };
}

/** Reveal the worktree recorded by the service, without changing or resuming the run. */
export async function revealRunWorktree(
  run: { id: string; worktree: string | null } | null | undefined,
  options = {
    platform: process.platform,
    run: (path: string) =>
      processes.run("reveal-run-worktree", ["/usr/bin/open", path], {
        cwd: path,
        timeoutMs: 10000,
      }),
  },
) {
  if (!run) throw Object.assign(Error("Run not found"), { status: 404 });
  if (!run.worktree) throw Object.assign(Error("Run has no recorded worktree"), { status: 409 });
  if (options.platform !== "darwin")
    throw Object.assign(Error("Reveal in Finder requires macOS on the server"), { status: 501 });
  const path = await realpath(run.worktree);
  if (!(await stat(path)).isDirectory()) throw Error("Run worktree is unavailable");
  const result = await options.run(path);
  if (result.error) throw Error("Finder could not open the run worktree");
  return { revealed: true };
}
