import { randomUUID } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { HumanAcceptance } from "../../shared/acceptance.mts";
import { McpServer } from "../../shared/contracts.mts";
import { RevealRunWorktreeInput } from "../../shared/project-actions.mts";
import { StoreSchema } from "../../shared/studio.mts";
import { RunBatches } from "../application/batches.mts";
import { detail, legacyStatus, record } from "../application/dto.mts";
import { FolderBrowser } from "../application/folders.mts";
import { importLegacy, listLegacy } from "../application/legacy.mts";
import { folderOwner, inspectProjectFolder } from "../application/project-folder.mts";
import { RemoteProjects } from "../application/remote-projects.mts";
import { revealProject, revealRunWorktree } from "../application/reveal-project.mts";
import { adoptRunMethod, previewRunMethod } from "../application/run-method.mts";
import { scanSkills } from "../application/skill-scan.mts";
import { RunEngine } from "../engine/engine.mts";
import { Storage } from "../storage/store.mts";
import { AccessPolicy } from "./access.mts";
import { serveStatic } from "./static.mts";

const access = new AccessPolicy();
const root = fileURLToPath(new URL("../../", import.meta.url)),
  storage = new Storage(),
  engine = new RunEngine(storage),
  batches = new RunBatches(storage, engine),
  remoteProjects = new RemoteProjects(storage),
  port = access.port,
  origin = access.origin,
  token = randomUUID(),
  instanceId = randomUUID();
const folders = new FolderBrowser(root);
const defaults = StoreSchema.parse(
  JSON.parse(readFileSync(join(root, "shared/default-studio.json"), "utf8")),
);
if (!storage.setting("studio")) storage.saveSetting("studio", defaults, 0);
function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(value));
}
async function body(req: IncomingMessage) {
  let data = "";
  for await (const chunk of req) {
    data += String(chunk);
    if (data.length > 2e6) throw Object.assign(Error("Request exceeds 2 MB"), { status: 413 });
  }
  return JSON.parse(data || "{}") as Record<string, unknown>;
}
const server = createServer(async (req, res) => {
  try {
    if (!access.matches(req))
      return json(res, 403, { error: "Only requests to the configured same origin are allowed" });
    const url = new URL(req.url || "/", origin),
      path = url.pathname.replace(/^\/api\/v1/, "/api");
    if (req.method === "GET" && path === "/api/health" && !access.authenticated(req))
      return json(res, 200, { status: "ok", schemaVersion: 2 });
    if (await access.handle(req, res, path)) return;
    if (req.method === "GET" && path === "/api/session") return json(res, 200, { token });
    if (req.method === "GET" && path === "/api/health")
      return json(res, 200, {
        status: "ok",
        pid: process.pid,
        instanceId,
        schemaVersion: 2,
        storage: "sqlite",
        dataDirectory: storage.root,
        runtimes: ["codex", "claude"],
      });
    if (req.method === "GET" && path === "/api/batches")
      return json(res, 200, { batches: await batches.list() });
    const batchMatch = /^\/api\/batches\/(batch-[\w-]+)$/.exec(path);
    if (req.method === "GET" && batchMatch)
      return json(res, 200, await batches.view(batchMatch[1]));
    if (req.method === "GET" && path === "/api/history")
      return json(res, 200, { records: listLegacy(storage) });
    const historyMatch = /^\/api\/history\/(legacy-[a-f0-9]+)$/.exec(path);
    if (req.method === "GET" && historyMatch) {
      const record = listLegacy(storage).find((item) => item.id === historyMatch[1]);
      return json(res, record ? 200 : 404, record || { error: "History record not found" });
    }
    if (req.method === "GET" && path === "/api/projects/remote/jobs")
      return json(res, 200, remoteProjects.list());
    if (req.method === "GET" && path === "/api/state")
      return json(res, 200, storage.setting("studio"));
    if (req.method === "GET" && path === "/api/runs") {
      const agentId = url.searchParams.get("agentId");
      // Match immutable execution snapshots, including runs of deleted agents.
      const states = await Promise.all(
        storage
          .list()
          .filter(
            (s) =>
              !agentId ||
              s.input.workflow.steps.some((step) => step.agentId === agentId) ||
              s.attempts.some((a) => a.definition?.agentId === agentId),
          )
          .map((s) => engine.view(s.id)),
      );
      return json(res, 200, {
        runs: states.map((s) => record(s, s.currentOutcome)),
        statuses: Object.fromEntries(states.map((s) => [s.id, legacyStatus(s.status)])),
      });
    }
    const runMatch = /^\/api\/runs\/(run-[\w-]+)$/.exec(path);
    if (req.method === "GET" && runMatch)
      return json(res, 200, detail(await engine.view(runMatch[1])));
    const artifactMatch = /^\/api\/runs\/(run-[\w-]+)\/artifacts\/(artifact-[\w-]+)$/.exec(path);
    if (req.method === "GET" && artifactMatch) {
      const s = storage.get(artifactMatch[1]),
        a = s?.artifacts.find((a) => a.id === artifactMatch[2]);
      if (!a) return json(res, 404, { error: "Artifact not found" });
      const data = storage.readArtifact(a);
      res.writeHead(200, {
        "content-type": "text/plain; charset=utf-8",
        "x-content-type-options": "nosniff",
        "content-disposition": `inline; filename="${a.id}.txt"`,
      });
      return res.end(data);
    }
    const method = /^\/api\/runs\/(run-[\w-]+)\/method$/.exec(path);
    if (req.method === "GET" && method) return json(res, 200, previewRunMethod(storage, method[1]));
    const detourHistory = /^\/api\/workflows\/([^/]+)\/detours$/.exec(path);
    if (req.method === "GET" && detourHistory)
      return json(res, 200, {
        records: storage
          .list()
          .filter((s) => s.input.workflow.id === detourHistory[1])
          .flatMap((s) =>
            (s.detours || []).map((d) => ({
              ...d,
              exhausted: !!s.detourExhausted,
              runId: s.id,
              verdict: s.outcome,
              status: s.status,
            })),
          ),
      });
    const eventsMatch = /^\/api\/runs\/(run-[\w-]+)\/events$/.exec(path);
    if (req.method === "GET" && eventsMatch) {
      if (!storage.get(eventsMatch[1])) return json(res, 404, { error: "Run not found" });
      const after = Number(url.searchParams.get("after") || req.headers["last-event-id"] || 0);
      if (!Number.isSafeInteger(after) || after < 0) throw Error("Invalid event cursor");
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      });
      const send = (e: { runId: string; seq: number }) => {
        if (e.runId === eventsMatch[1])
          res.write(`id: ${e.seq}\nevent: run-event\ndata: ${JSON.stringify(e)}\n\n`);
      };
      for (const e of storage.events(eventsMatch[1], after)) send(e);
      const off = storage.subscribe(send),
        heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 15000);
      req.on("close", () => {
        clearInterval(heartbeat);
        off();
      });
      return;
    }
    if (req.method === "POST") {
      if (
        req.headers.origin !== origin ||
        req.headers["x-flowcraft-token"] !== token ||
        !req.headers["content-type"]?.startsWith("application/json")
      )
        return json(res, 403, { error: "A same-origin local session is required" });
      const input = await body(req);
      if (method) return json(res, 200, adoptRunMethod(storage, method[1], input));
      if (path === "/api/runs/reveal") {
        const { runId } = RevealRunWorktreeInput.parse(input);
        return json(res, 200, await revealRunWorktree(storage.get(runId)));
      }
      if (path === "/api/projects/reveal") {
        const state = StoreSchema.parse(storage.setting("studio")?.value);
        return json(res, 200, await revealProject(input, state.projects));
      }
      if (path === "/api/projects/remote/inspect")
        return json(res, 200, await remoteProjects.inspect(input));
      if (path === "/api/projects/remote/clone")
        return json(res, 202, await remoteProjects.start(input));
      const cloneCancel = /^\/api\/projects\/remote\/jobs\/(clone-[\w-]+)\/cancel$/.exec(path);
      if (cloneCancel) return json(res, 200, remoteProjects.cancel(cloneCancel[1]));
      if (path === "/api/batches/preview") return json(res, 200, await batches.preview(input));
      if (path === "/api/batches") return json(res, 202, await batches.start(input));
      const batchCancel = /^\/api\/batches\/(batch-[\w-]+)\/cancel$/.exec(path);
      if (batchCancel)
        return json(
          res,
          200,
          await batches.cancel(batchCancel[1], z.string().min(8).parse(input.idempotencyKey)),
        );
      if (path === "/api/skills/scan")
        return json(
          res,
          200,
          await scanSkills(
            input,
            process.env.FLOWTORY_SKILL_ROOTS
              ? JSON.parse(process.env.FLOWTORY_SKILL_ROOTS)
              : undefined,
          ),
        );
      if (path === "/api/state") {
        const value = StoreSchema.parse(input.state),
          expected = z.number().int().nonnegative().parse(input.expectedRevision);
        const previous = storage.setting("studio")?.value as
          | import("../../shared/studio.mts").Store
          | undefined;
        for (const project of value.projects) {
          const old = previous?.projects.find((item) => item.id === project.id);
          if (
            project.source.kind !== "local" ||
            (old?.source.kind === "local" && old.source.localPath === project.source.localPath)
          )
            continue;
          let canonical: string;
          try {
            canonical = realpathSync(project.source.localPath);
          } catch {
            continue;
          }
          const owner = await folderOwner(canonical, value.projects, project.id);
          if (owner)
            return json(res, 409, {
              error: "This folder already belongs to " + owner.name,
              projectId: owner.id,
            });
          project.source.localPath = canonical;
        }
        const saved = storage.saveSetting("studio", value, expected);
        return json(res, 200, saved);
      }
      if (path === "/api/projects/scripts")
        return json(res, 200, await engine.repository.scripts(input.project));
      if (path === "/api/projects/preview")
        return json(res, 200, await engine.repository.preview(input.project));
      if (path === "/api/runs/preview") return json(res, 200, await engine.preview(input));
      if (path === "/api/runs") return json(res, 202, await engine.start(input));
      if (path === "/api/folders/browse") return json(res, 200, await folders.browse(input));
      if (path === "/api/folders/check") {
        const local = z.string().min(1).parse(input.path);
        const state = storage.setting("studio")?.value as
          | { projects: import("../../shared/contracts.mts").ProjectDef[] }
          | undefined;
        return json(res, 200, await inspectProjectFolder(local, state?.projects || []));
      }
      if (path === "/api/mcp/test") {
        const spec = McpServer.parse(input.server);
        return json(res, 200, { tools: await engine.mcp.tools(spec) });
      }
      if (path === "/api/history/import")
        return json(res, 200, importLegacy(storage, z.string().parse(input.path)));
      const humanAcceptance = /^\/api\/runs\/(run-[\w-]+)\/acceptance$/.exec(path);
      if (humanAcceptance)
        return json(
          res,
          200,
          await engine.accept(humanAcceptance[1], HumanAcceptance.parse(input)),
        );
      const annotation = /^\/api\/runs\/(run-[\w-]+)\/annotations$/.exec(path);
      if (annotation) {
        const data = z
          .object({
            expectedRevision: z.number().int(),
            humanMinutes: z.number().nonnegative().nullable(),
            reuse: z.unknown(),
            actor: z.string().min(1),
            idempotencyKey: z.string().min(8),
          })
          .strict()
          .parse(input);
        return json(res, 200, engine.annotate(annotation[1], data));
      }
      const reconciliation =
        /^\/api\/runs\/(run-[\w-]+)\/operations\/(operation-[\w-]+)\/reconcile$/.exec(path);
      if (reconciliation) {
        const data = z
          .object({
            expectedRevision: z.number().int(),
            idempotencyKey: z.string().min(8),
            actor: z.string().min(1),
          })
          .strict()
          .parse(input);
        return json(res, 200, await engine.reconcile(reconciliation[1], reconciliation[2], data));
      }
      const action = /^\/api\/runs\/(run-[\w-]+)\/(decision|approve|cancel|stop)$/.exec(path);
      if (action) {
        if (action[2] === "cancel" || action[2] === "stop")
          return json(
            res,
            200,
            await engine.cancel(action[1], z.string().min(8).parse(input.idempotencyKey)),
          );
        const data = z
          .object({
            approvalId: z.string(),
            decision: z.enum(["approve", "reject"]),
            expectedRevision: z.number().int(),
            operationDigest: z.string(),
            actor: z.string(),
            comment: z.string().optional(),
            idempotencyKey: z.string().min(8),
          })
          .strict()
          .parse(input);
        return json(res, 200, await engine.decision(action[1], data));
      }
    }
    if (!path.startsWith("/api") && ["GET", "HEAD"].includes(req.method || "")) {
      return serveStatic(
        req,
        res,
        process.env.FLOWTORY_STATIC_DIR || join(root, "dist"),
        url.pathname,
      );
    }
    json(res, 404, { error: "Route not found" });
  } catch (e) {
    const error = e as Error & { status?: number };
    json(res, error.status || 400, { error: error.message });
  }
});
server.requestTimeout = 300000;
server.listen(port, access.host, () =>
  console.log(`Flowtory ${origin} · SQLite · ${storage.root}`),
);
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  server.close();
  server.closeAllConnections();
  await remoteProjects.shutdown();
  await engine.close();
  storage.close();
  process.exit(0);
}
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => void close());
server.on("error", (e) => {
  console.error(e.message);
  storage.close();
  process.exitCode = 1;
});
