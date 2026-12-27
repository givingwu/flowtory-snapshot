import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { plannedChecks } from "../../shared/acceptance.mts";
import { BatchDraft, BatchStart, type RunBatch } from "../../shared/batches.mts";
import { terminals } from "../../shared/contracts.mts";
import { digest } from "../domain/compiler.mts";
import type { RunEngine } from "../engine/engine.mts";
import type { Storage } from "../storage/store.mts";

/** Coordinates independent single-project Runs; never promises an atomic cross-repository release. */
export class RunBatches {
  private secret = randomUUID();
  private storage: Storage;
  private engine: RunEngine;
  constructor(storage: Storage, engine: RunEngine) {
    this.storage = storage;
    this.engine = engine;
    for (const row of storage.db.prepare("SELECT payload FROM run_batches").all() as {
      payload: string;
    }[]) {
      const batch = JSON.parse(row.payload) as RunBatch;
      if (batch.status === "staging") {
        batch.status = "interrupted";
        batch.error = "Service stopped during batch staging; create a new confirmed batch.";
        this.save(batch);
      }
    }
  }
  private save(batch: RunBatch) {
    this.storage.db
      .prepare(
        "INSERT INTO run_batches(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
      )
      .run(batch.id, JSON.stringify(batch));
  }
  async preview(value: unknown) {
    const draft = BatchDraft.parse(value),
      previews: Awaited<ReturnType<RunEngine["preview"]>>[] = [];
    for (const item of draft.items) previews.push(await this.engine.preview(item));
    const encoded = Buffer.from(
      JSON.stringify({ draft, previews, expiresAt: Date.now() + 900000 }),
    ).toString("base64url");
    if (encoded.length > 1800000)
      throw Error("Batch preview exceeds the request limit; reduce task size or split the batch");
    return {
      name: draft.name,
      projects: draft.items.map((item, index) => ({
        id: item.project.id,
        name: item.project.name,
        baseCommit: previews[index].baseCommit,
        dirty: previews[index].dirty,
        task: item.task,
        commands: plannedChecks(item).map((check) => check.command),
      })),
      preflightToken:
        encoded + "." + createHmac("sha256", this.secret).update(encoded).digest("hex"),
    };
  }
  async start(value: unknown) {
    const input = BatchStart.parse(value),
      key = "batch:" + input.idempotencyKey;
    const prior = this.storage.db
      .prepare("SELECT hash,result_json FROM requests WHERE key=?")
      .get(key) as { hash: string; result_json: string } | undefined;
    if (prior) {
      if (prior.hash !== digest(input))
        throw Object.assign(Error("Batch idempotency conflict"), { status: 409 });
      return JSON.parse(prior.result_json) as { id: string };
    }
    const [encoded, signature] = input.preflightToken.split("."),
      expected = createHmac("sha256", this.secret)
        .update(encoded || "")
        .digest("hex");
    if (
      !signature ||
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    )
      throw Error("Preview this exact batch before starting");
    const envelope = JSON.parse(Buffer.from(encoded, "base64url").toString()) as {
      draft: unknown;
      previews: { preflightToken: string }[];
      expiresAt: number;
    };
    if (envelope.expiresAt < Date.now()) throw Error("Batch preview expired");
    const draft = BatchDraft.parse(envelope.draft),
      batch: RunBatch = {
        id: "batch-" + randomUUID(),
        name: draft.name,
        status: "staging",
        createdAt: new Date().toISOString(),
        items: [],
      };
    this.storage.idempotent(key, input, () => {
      this.save(batch);
      return { id: batch.id };
    });
    try {
      // Stage every immutable Run before allowing any checkout or executable step to start.
      for (const [index, item] of draft.items.entries()) {
        const run = await this.engine.start(
          {
            ...item,
            preflightToken: envelope.previews[index].preflightToken,
            confirmed: true,
            idempotencyKey: batch.id + ":" + index,
          },
          { defer: true },
        );
        batch.items.push({
          projectId: item.project.id,
          projectName: item.project.name,
          runId: run.id,
        });
        this.save(batch);
      }
      batch.status = "running";
      this.save(batch);
      for (const item of batch.items) this.engine.activate(item.runId);
    } catch (error) {
      batch.status = "failed";
      batch.error = (error as Error).message;
      for (const item of batch.items)
        await this.engine.cancel(item.runId, batch.id + ":staging-cancel:" + item.runId);
      this.save(batch);
    }
    return { id: batch.id };
  }
  async view(id: string) {
    const row = this.storage.db.prepare("SELECT payload FROM run_batches WHERE id=?").get(id) as
      | { payload: string }
      | undefined;
    if (!row) throw Object.assign(Error("Batch not found"), { status: 404 });
    const batch = JSON.parse(row.payload) as RunBatch;
    const runs = await Promise.all(batch.items.map((item) => this.engine.view(item.runId)));
    if (batch.status !== "failed" && runs.length && runs.every((run) => terminals.has(run.status)))
      batch.status = runs.some((run) => run.status === "interrupted")
        ? "interrupted"
        : runs.some((run) => run.status !== "completed")
          ? "failed"
          : "completed";
    return {
      ...batch,
      items: batch.items.map((item, index) => ({
        ...item,
        status: runs[index].status,
        outcome: runs[index].currentOutcome,
        revision: runs[index].revision,
      })),
      overallOutcome:
        runs.length && runs.every((run) => run.status === "completed")
          ? runs.some((run) => run.currentOutcome === "fail")
            ? "fail"
            : runs.every((run) => run.currentOutcome === "pass")
              ? "pass"
              : "review"
          : null,
      atomic: false,
      limitation:
        "Each project has its own checkout, approval and verification. This batch does not grant a combined deployment approval.",
    };
  }
  async list() {
    const rows = this.storage.db
      .prepare("SELECT id FROM run_batches ORDER BY rowid DESC")
      .all() as { id: string }[];
    return Promise.all(rows.map((row) => this.view(row.id)));
  }
  async cancel(id: string, key: string) {
    const batch = await this.view(id);
    for (const item of batch.items)
      await this.engine.cancel(item.runId, "batch-cancel:" + key + ":" + item.runId);
    return this.view(id);
  }
}
