import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { executionProject } from "@/lib/project-execution";
import { revealProject, revealRunWorktree } from "../../server/application/reveal-project.mts";

// Inject the native launcher: tests never open Finder or unrelated folders.
test("Finder opens only a saved local folder and reports unsupported platforms and errors", async () => {
  const folder = await mkdtemp(join(tmpdir(), "flowtory-reveal-"));
  const run = vi.fn(async () => ({ code: 0, error: false, stdout: "", stderr: "", reason: null }));
  const project = {
    id: "p",
    name: "P",
    source: { kind: "local" as const, localPath: folder },
    pinned: true,
    archived: true,
  };
  try {
    await expect(
      revealProject({ projectId: "p" }, [project], { platform: "darwin", run }),
    ).resolves.toEqual({ revealed: true });
    expect(run).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith(await realpath(folder));
    await expect(
      revealProject({ projectId: "unknown" }, [project], { platform: "darwin", run }),
    ).rejects.toThrow("Project not found");
    await expect(
      revealProject({ projectId: "p", path: "/unregistered" }, [project], {
        platform: "darwin",
        run,
      }),
    ).rejects.toThrow();
    await expect(
      revealProject({ projectId: "p" }, [project], { platform: "linux", run }),
    ).rejects.toThrow("requires macOS");
    await expect(
      revealProject({ projectId: "p" }, [project], {
        platform: "darwin",
        run: async () => ({ code: 1, error: true, stdout: "", stderr: "", reason: null }),
      }),
    ).rejects.toThrow("Finder could not open");
    expect(executionProject(project)).toEqual({ id: "p", name: "P", source: project.source });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("run reveal uses only the stored worktree and never resumes the run", async () => {
  const folder = await mkdtemp(join(tmpdir(), "flowtory-reveal-run-"));
  const run = vi.fn(async () => ({ code: 0, error: false, stdout: "", stderr: "", reason: null }));
  try {
    await expect(
      revealRunWorktree({ id: "run-fixture", worktree: folder }, { platform: "darwin", run }),
    ).resolves.toEqual({ revealed: true });
    expect(run).toHaveBeenCalledWith(await realpath(folder));
    await expect(revealRunWorktree(null, { platform: "darwin", run })).rejects.toThrow(
      "Run not found",
    );
    await expect(
      revealRunWorktree({ id: "r", worktree: null }, { platform: "darwin", run }),
    ).rejects.toThrow("no recorded worktree");
    expect(run).toHaveBeenCalledOnce();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
