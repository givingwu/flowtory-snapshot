import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  parseRemoteUrl,
  RemoteCloneInput,
  RemoteCloneJob,
  RemoteProjectInfo,
  RemoteUrlInput,
} from "../../shared/remote-projects.mts";
import { StoreSchema } from "../../shared/studio.mts";
import { ProcessManager } from "../adapters/process.mts";
import type { Storage } from "../storage/store.mts";
export class RemoteProjects {
  private processes = new ProcessManager();
  private jobs = new Map<string, RemoteCloneJob>();
  private controllers = new Map<string, AbortController>();
  private keys = new Map<string, { digest: string; id: string }>();
  private storage: Storage;
  private tasks = new Map<string, Promise<void>>();
  constructor(storage: Storage) {
    this.storage = storage;
    const saved = storage.setting("remote-clone-jobs")?.value;
    if (Array.isArray(saved))
      for (const raw of saved) {
        const parsed = RemoteCloneJob.safeParse(raw);
        if (!parsed.success) continue;
        const job = parsed.data;
        if (job.status === "cloning") {
          job.status = "interrupted";
          job.error = "Service restarted; cloning was not resumed";
        }
        this.jobs.set(job.id, job);
        if (job.requestKey && job.requestDigest)
          this.keys.set(job.requestKey, { digest: job.requestDigest, id: job.id });
      }
  }
  private persist() {
    const state = this.storage.setting("remote-clone-jobs");
    this.storage.saveSetting(
      "remote-clone-jobs",
      [...this.jobs.values()].slice(-100),
      state?.revision || 0,
    );
  }
  list() {
    return [...this.jobs.values()];
  }
  private duplicate(identity: string) {
    const store = StoreSchema.parse(this.storage.setting("studio")!.value);
    const job = this.list().find(
      (item) => item.identity === identity && ["ready", "cloning"].includes(item.status),
    );
    if (job) return { id: job.projectId, name: job.name };
    for (const project of store.projects)
      if (project.source.kind === "remote") {
        try {
          if (parseRemoteUrl(project.source.remoteUrl).identity === identity)
            return { id: project.id, name: project.name };
        } catch {
          /* Keep legacy records readable. */
        }
      }
    return null;
  }
  async inspect(raw: unknown): Promise<RemoteProjectInfo> {
    const parsed = parseRemoteUrl(RemoteUrlInput.parse(raw).url);
    const result = await this.processes.run(
      "remote-inspect",
      [
        "git",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "credential.interactive=false",
        "ls-remote",
        "--symref",
        "--",
        parsed.url,
        "HEAD",
        "refs/heads/*",
      ],
      { cwd: this.storage.root, timeoutMs: 8000, stdin: "" },
    );
    if (result.error || result.code !== 0)
      throw Object.assign(
        Error(
          `The repository could not be read. Check the URL and this machine's Git credentials for ${parsed.host}. No repository was cloned.`,
        ),
        { status: 422 },
      );
    const branches = [
      ...new Set([...result.stdout.matchAll(/\srefs\/heads\/([^\s]+)/g)].map((match) => match[1])),
    ].slice(0, 500);
    let branch = /ref:\s+refs\/heads\/([^\s]+)\s+HEAD/.exec(result.stdout)?.[1] || "";
    let visibility: "private" | "public" | "unknown" = "unknown";
    if (parsed.host === "github.com") {
      const metadata = await this.processes.run(
        "remote-metadata",
        [
          "gh",
          "api",
          `repos/${parsed.repository}`,
          "--jq",
          "{visibility: .visibility, default_branch: .default_branch}",
        ],
        { cwd: this.storage.root, timeoutMs: 3000 },
      );
      try {
        const value = JSON.parse(metadata.stdout);
        if (["public", "private"].includes(value.visibility)) visibility = value.visibility;
        if (!branch && typeof value.default_branch === "string") branch = value.default_branch;
      } catch {
        /* Git credentials may exist without GitHub CLI authentication. */
      }
    }
    return RemoteProjectInfo.parse({
      ...parsed,
      branch,
      branches,
      visibility,
      empty: !branches.length,
      existingProject: this.duplicate(parsed.identity),
    });
  }
  async start(raw: unknown) {
    const input = RemoteCloneInput.parse(raw),
      parsed = parseRemoteUrl(input.url);
    if (
      input.branch &&
      (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(input.branch) ||
        /\.\.|\/\//.test(input.branch) ||
        input.branch.endsWith("/"))
    )
      throw Error("Enter a valid branch name");
    const digest = JSON.stringify({ url: parsed.url, name: input.name, branch: input.branch });
    const previous = this.keys.get(input.idempotencyKey);
    if (previous) {
      if (previous.digest !== digest)
        throw Error("This clone request was already used with different inputs");
      return this.jobs.get(previous.id)!;
    }
    const duplicate = this.duplicate(parsed.identity);
    if (duplicate)
      throw Object.assign(Error("This repository already belongs to " + duplicate.name), {
        status: 409,
        projectId: duplicate.id,
      });
    if (this.controllers.size >= 3)
      throw Object.assign(Error("Three repositories are already cloning; wait or cancel one"), {
        status: 429,
      });
    const projectId = randomUUID();
    const job: RemoteCloneJob = {
      id: "clone-" + randomUUID(),
      projectId,
      name: input.name,
      url: parsed.url,
      identity: parsed.identity,
      branch: input.branch,
      status: "cloning",
      startedAt: new Date().toISOString(),
      progress: "Cloning repository…",
      error: null,
      requestKey: input.idempotencyKey,
      requestDigest: digest,
    };
    const controller = new AbortController();
    this.jobs.set(job.id, job);
    this.controllers.set(job.id, controller);
    this.keys.set(input.idempotencyKey, { digest, id: job.id });
    this.persist();
    const task = this.clone(job, controller);
    this.tasks.set(job.id, task);
    void task.finally(() => this.tasks.delete(job.id));
    return job;
  }
  private async clone(job: RemoteCloneJob, controller: AbortController) {
    const path = join(this.storage.root, "projects", job.projectId);
    try {
      await mkdir(join(this.storage.root, "projects"), { recursive: true, mode: 0o700 });
      const argv = [
        "git",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "credential.interactive=false",
        "clone",
        "--progress",
        ...(job.branch ? ["--branch", job.branch] : []),
        "--",
        job.url,
        path,
      ];
      const result = await this.processes.run(job.id, argv, {
        cwd: this.storage.root,
        timeoutMs: 300000,
        signal: controller.signal,
      });
      if (controller.signal.aborted) throw Error("Clone cancelled");
      if (result.error || result.code !== 0)
        throw Error(
          "Clone failed. Check the repository, branch and this machine's Git credentials.",
        );
      job.localPath = path;
      job.status = "ready";
      job.progress = "Ready";
    } catch (error) {
      job.status = controller.signal.aborted ? "cancelled" : "failed";
      job.error = (error as Error).message;
      job.progress = "";
      await rm(path, { recursive: true, force: true });
    } finally {
      this.controllers.delete(job.id);
      this.persist();
    }
  }
  cancel(id: string) {
    const controller = this.controllers.get(id);
    if (!controller) throw Object.assign(Error("This clone is no longer running"), { status: 409 });
    controller.abort();
    return { id, status: "cancelling" };
  }
  async shutdown() {
    for (const controller of this.controllers.values()) controller.abort();
    await Promise.allSettled([...this.tasks.values()]);
  }
}
