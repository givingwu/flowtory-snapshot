import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { ProcessManager } from "../../server/adapters/process.mts";
import { RemoteProjects } from "../../server/application/remote-projects.mts";
import { Storage } from "../../server/storage/store.mts";
import { parseRemoteUrl } from "../../shared/remote-projects.mts";

afterEach(() => vi.restoreAllMocks());
test("clone URL normalization refuses embedded credentials and keeps a stable repository identity", () => {
  expect(parseRemoteUrl("github.com/Team/repo").identity).toBe(
    parseRemoteUrl("git@github.com:team/repo.git").identity,
  );
  expect(parseRemoteUrl("ssh://git@github.com/Team/repo").url).toBe(
    "ssh://git@github.com/Team/repo.git",
  );
  for (const url of [
    "https://token@github.com/team/repo",
    "https://user:secret@github.com/team/repo",
    "https://github.com/team/repo?token=secret",
    "file:///tmp/repo",
    "--upload-pack=anything",
    "https://github.com/team/repo#secret",
  ])
    expect(() => parseRemoteUrl(url)).toThrow();
});
test("remote project inspection and background clone use an isolated real Git repository via a URL routing fixture", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-remote-project-"));
  const previous = process.env.FLOWTORY_DATA_DIR;
  process.env.FLOWTORY_DATA_DIR = join(root, "data");
  const storage = new Storage();
  const projects = new RemoteProjects(storage);
  try {
    storage.saveSetting(
      "studio",
      JSON.parse(readFileSync("shared/default-studio.json", "utf8")),
      0,
    );
    const repo = join(root, "repo");
    execFileSync("git", ["init", "-qb", "main", repo]);
    writeFileSync(join(repo, "README.md"), "# Isolated Git fixture\n");
    execFileSync("git", ["-C", repo, "add", "."]);
    execFileSync("git", [
      "-C",
      repo,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    const original = ProcessManager.prototype.run;
    const calls: string[][] = [];
    vi.spyOn(ProcessManager.prototype, "run").mockImplementation(function (owner, argv, options) {
      calls.push(argv);
      if (argv[0] === "gh")
        return Promise.resolve({
          code: 1,
          stdout: "",
          stderr: "fixture: no gh metadata",
          reason: null,
          error: false,
        });
      return original.call(
        this,
        owner,
        argv.map((arg) => (arg === "https://github.com/fixture/repo.git" ? repo : arg)),
        options,
      );
    });
    const info = await projects.inspect({ url: "github.com/fixture/repo" });
    expect(info).toMatchObject({
      name: "repo",
      branch: "main",
      empty: false,
      visibility: "unknown",
    });
    expect(calls.some((argv) => argv.includes("clone"))).toBe(false);
    const input = {
      url: info.url,
      name: "Cloned fixture",
      branch: "main",
      idempotencyKey: crypto.randomUUID(),
    };
    const job = await projects.start(input);
    await vi.waitFor(() => expect(projects.list()[0].status).toBe("ready"));
    expect(readFileSync(join(job.localPath!, "README.md"), "utf8")).toContain(
      "Isolated Git fixture",
    );
    expect((storage.setting("studio")!.value as { projects: unknown[] }).projects).toHaveLength(0);
    expect((await projects.inspect({ url: info.url })).existingProject?.id).toBe(job.projectId);
    expect((await projects.start(input)).id).toBe(job.id);
    expect(calls.filter((argv) => argv.includes("clone"))).toHaveLength(1);
    await expect(projects.start({ ...input, branch: "other" })).rejects.toThrow("different inputs");
  } finally {
    await projects.shutdown();
    storage.close();
    if (previous === undefined) delete process.env.FLOWTORY_DATA_DIR;
    else process.env.FLOWTORY_DATA_DIR = previous;
    rmSync(root, { recursive: true, force: true });
  }
});
test("credential failures never clone, and interrupted jobs are not automatically resumed", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-remote-failure-"));
  const previous = process.env.FLOWTORY_DATA_DIR;
  process.env.FLOWTORY_DATA_DIR = root;
  const storage = new Storage();
  try {
    storage.saveSetting(
      "studio",
      JSON.parse(readFileSync("shared/default-studio.json", "utf8")),
      0,
    );
    const run = vi.spyOn(ProcessManager.prototype, "run").mockResolvedValue({
      code: 128,
      stdout: "",
      stderr: "fixture denied",
      reason: null,
      error: false,
    });
    const manager = new RemoteProjects(storage);
    await expect(manager.inspect({ url: "github.com/fixture/repo" })).rejects.toThrow(
      "credentials",
    );
    expect(run).toHaveBeenCalledTimes(1);
    const requestKey = crypto.randomUUID();
    const input = {
      url: "https://github.com/fixture/repo.git",
      name: "Fixture",
      branch: "main",
      idempotencyKey: requestKey,
    };
    storage.saveSetting(
      "remote-clone-jobs",
      [
        {
          id: "clone-fixture",
          projectId: "p",
          name: "Fixture",
          url: input.url,
          identity: "github.com/fixture/repo",
          branch: "main",
          startedAt: new Date().toISOString(),
          progress: "Cloning",
          error: null,
          status: "cloning",
          requestKey,
          requestDigest: JSON.stringify({ url: input.url, name: input.name, branch: input.branch }),
        },
      ],
      0,
    );
    const restored = new RemoteProjects(storage);
    expect(restored.list()[0].status).toBe("interrupted");
    await restored.start(input);
    expect(run).toHaveBeenCalledTimes(1);
  } finally {
    storage.close();
    if (previous === undefined) delete process.env.FLOWTORY_DATA_DIR;
    else process.env.FLOWTORY_DATA_DIR = previous;
    rmSync(root, { recursive: true, force: true });
  }
});
