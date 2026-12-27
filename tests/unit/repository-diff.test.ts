import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ProcessManager } from "../../server/adapters/process.mts";
import { Repository } from "../../server/adapters/repository.mts";

test("delivery patch reproduces tracked and new text, binary and symlink files without staging", async () => {
  const directory = mkdtempSync(join(tmpdir(), "flowtory-diff-"));
  const git = (args: string[]) => execFileSync("git", args, { encoding: "utf8" });
  try {
    const source = join(directory, "source"),
      destination = join(directory, "destination");
    git(["init", "-q", source]);
    writeFileSync(join(source, "README.md"), "before\n");
    git(["-C", source, "add", "."]);
    git([
      "-C",
      source,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "base",
    ]);
    git(["clone", "-q", source, destination]);
    writeFileSync(join(source, "README.md"), "after\n");
    writeFileSync(join(source, "new file.txt"), "new source\n");
    const binary = Buffer.from([0, 1, 255, 42]);
    writeFileSync(join(source, "new.bin"), binary);
    symlinkSync("new file.txt", join(source, "new-link"));
    const patch = await new Repository(directory, new ProcessManager()).diff("patch", source);
    const file = join(directory, "delivery.patch");
    writeFileSync(file, patch);
    git(["-C", destination, "apply", "--binary", file]);
    expect(readFileSync(join(destination, "README.md"), "utf8")).toBe("after\n");
    expect(readFileSync(join(destination, "new file.txt"), "utf8")).toBe("new source\n");
    expect(readFileSync(join(destination, "new.bin"))).toEqual(binary);
    expect(readlinkSync(join(destination, "new-link"))).toBe("new file.txt");
    expect(git(["-C", source, "diff", "--cached", "--name-only"])).toBe("");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("managed Git checkouts do not execute repository post-checkout hooks", async () => {
  const directory = mkdtempSync(join(tmpdir(), "flowtory-hook-boundary-"));
  const source = join(directory, "source"),
    marker = join(directory, "hook-ran");
  const git = (args: string[]) => execFileSync("git", args, { encoding: "utf8" });
  try {
    git(["init", "-q", source]);
    writeFileSync(join(source, "app.txt"), "fixture");
    git(["-C", source, "add", "."]);
    git([
      "-C",
      source,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    writeFileSync(
      join(source, ".git/hooks/post-checkout"),
      `#!/bin/sh\nprintf ran > '${marker}'\n`,
      { mode: 0o700 },
    );
    const repository = new Repository(directory, new ProcessManager());
    const preview = await repository.preview({
      id: "fixture",
      name: "fixture",
      source: { kind: "local", localPath: source },
    });
    await repository.checkout(
      "fixture",
      preview.repoRoot,
      preview.baseCommit,
      new AbortController().signal,
    );
    expect(() => readFileSync(marker)).toThrow();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
