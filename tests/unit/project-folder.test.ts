import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ProcessManager } from "../../server/adapters/process.mts";
import { Repository } from "../../server/adapters/repository.mts";
import { inspectProjectFolder } from "../../server/application/project-folder.mts";

test("folder reads use canonical ownership, actual Git facts and never refresh the index", async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "flowtory-project-inspect-")));
  const git = (args: string[]) => execFileSync("git", args, { stdio: "ignore" });
  try {
    const path = join(base, "repo"),
      alias = join(base, "alias");
    git(["init", "-qb", "main", path]);
    writeFileSync(join(path, "README.md"), "before\n");
    git(["-C", path, "add", "."]);
    git([
      "-C",
      path,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "base",
    ]);
    symlinkSync(path, alias);
    const project = {
      id: "owner",
      name: "Owner",
      source: { kind: "local" as const, localPath: alias },
    };
    writeFileSync(join(path, "README.md"), "changed\n");
    const index = join(path, ".git/index"),
      contents = readFileSync(index),
      modified = statSync(index).mtimeMs;
    const info = await inspectProjectFolder(alias, [project]);
    expect(info).toMatchObject({
      path,
      name: "repo",
      gitRoot: path,
      branch: "main",
      dirty: true,
      hasCommit: true,
      existingProject: { id: "owner", name: "Owner" },
    });
    expect(readFileSync(index)).toEqual(contents);
    expect(statSync(index).mtimeMs).toBe(modified);
    const repository = new Repository(base, new ProcessManager());
    await expect(
      repository.preview({ ...project, runDefaults: { dirtyPolicy: "refuse" } }),
    ).rejects.toThrow(/refuses uncommitted/);
    expect(
      (await repository.preview({ ...project, runDefaults: { dirtyPolicy: "exclude" } })).dirty,
    ).toBe(true);
    expect((await inspectProjectFolder(base)).gitRoot).toBeNull();
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
