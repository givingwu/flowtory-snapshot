import type { IncomingMessage, ServerResponse } from "node:http";
("use strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Runtime, terminateChildren } = require("./runtime-core.js");

const runtime = new Runtime({dataDir:process.env.FLOWTORY_DATA_DIR});
const token = crypto.randomBytes(32).toString("hex");
const port = Number(process.env.FLOWCRAFT_PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("FLOWCRAFT_PORT 无效");
const origin = `http://127.0.0.1:${port}`;
function json(res: ServerResponse, code: number, value: unknown) {
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(value));
}
function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100000) {
        reject(new Error("请求过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        const parsed: unknown = JSON.parse(body);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw new Error("object required");
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error("请求 JSON 无效"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(
  async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (
        req.headers.host !== `127.0.0.1:${port}` ||
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        return json(res, 403, { error: "仅允许本机同源访问" });
      const url = new URL(req.url || "/", origin);
      if (req.method === "GET" && url.pathname === "/api/session")
        return json(res, 200, { token });
      if (req.method === "GET" && url.pathname === "/api/runs") {
        const states = [...runtime.runs.values()];
        const views = await Promise.all(
          states.map((state: { record: { id: string }; status: string }) =>
            runtime.evidenceView(state),
          ),
        );
        return json(res, 200, {
          schema: "flowcraft.runs.v1",
          runs: views.map((view: { record: unknown }) => view.record),
          statuses: Object.fromEntries(
            states.map((state: { record: { id: string }; status: string }) => [
              state.record.id,
              state.status,
            ]),
          ),
        });
      }
      if (
        req.method === "GET" &&
        /^\/api\/runs\/run-[a-f0-9-]+$/.test(url.pathname)
      ) {
        const state = runtime.get(url.pathname.split("/").pop());
        if (!state) return json(res, 404, { error: "找不到运行记录" });
        const view = await runtime.evidenceView(state);
        return json(res, 200, {
          record: view.record,
          historicalOutcome: state.record.outcome,
          freshness: view.freshness,
          verifiedSnapshot: state.verifiedSnapshot || null,
          baseCommit: state.baseCommit || null,
          criteria: state.input.criteria,
          workflow: state.input.workflow || null,
          stepOutputs: state.stepOutputs || [],
          approvalKind: state.approvalKind || null,
          pendingStep: state.pendingStep || null,
          verification: runtime.verificationView(state, view.freshness),
          checkout: state.checkout || null,
          projectSnapshot: state.input.projectSnapshot || null,
          status: state.status,
          worktree: state.worktree,
          plan: state.plan || null,
          riskTriggers: state.riskTriggers || [],
          events: state.events,
          checks: state.checks,
        });
      }
      if (req.method === "POST") {
        if (
          req.headers.origin !== origin ||
          req.headers["x-flowcraft-token"] !== token ||
          !(req.headers["content-type"] || "").startsWith("application/json")
        )
          return json(res, 403, { error: "需要本机同源会话" });
        const body = await readBody(req);
        if (url.pathname === "/api/projects/preview") {
          return json(res, 200, await runtime.prepareProject(body.project));
        }
        if (url.pathname === "/api/folders/check") {
          if (
            typeof body.path !== "string" ||
            !path.isAbsolute(body.path) ||
            body.path.includes("\0")
          )
            throw new Error("请输入文件夹绝对路径");
          let resolved;
          try {
            resolved = fs.realpathSync(body.path);
            if (!fs.statSync(resolved).isDirectory())
              throw new Error("not directory");
          } catch {
            throw new Error("文件夹不存在或无法访问");
          }
          const root = await runtime.process("git", [
            "-C",
            resolved,
            "rev-parse",
            "--show-toplevel",
          ]);
          let gitRoot = null;
          let hasCommit = false;
          let baseCommit = null;
          let dirty = false;
          if (!root.error) {
            gitRoot = root.stdout.trim();
            const head = await runtime.process("git", [
              "-C",
              gitRoot,
              "rev-parse",
              "--verify",
              "HEAD",
            ]);
            hasCommit = !head.error;
            baseCommit = hasCommit ? head.stdout.trim() : null;
            const status = await runtime.process("git", [
              "-C",
              gitRoot,
              "status",
              "--porcelain",
            ]);
            dirty = !!status.stdout.trim();
          }
          return json(res, 200, {
            path: resolved,
            gitRoot,
            hasCommit,
            baseCommit,
            dirty,
          });
        }
        if (/^\/api\/runs\/run-[a-f0-9-]+\/stop$/.test(url.pathname)) {
          const state = runtime.get(url.pathname.split("/")[3]);
          if (
            !state ||
            state.status !== "awaiting_approval" ||
            state.record.endedAt !== null
          )
            throw new Error("Only a paused run may be ended by this adapter");
          runtime.finish(
            state,
            "aborted",
            "Human ended the paused run. No later step was executed.",
          );
          return json(res, 200, { record: state.record });
        }
        if (url.pathname === "/api/runs") {
          const state = runtime.start(body);
          return json(res, 202, { id: state.record.id });
        }
        if (/^\/api\/runs\/run-[a-f0-9-]+\/approve$/.test(url.pathname))
          return json(res, 202, {
            record: runtime.approve(url.pathname.split("/")[3]),
          });
        if (/^\/api\/runs\/run-[a-f0-9-]+\/human-time$/.test(url.pathname))
          return json(res, 200, {
            record: runtime.updateHumanMinutes(
              url.pathname.split("/")[3],
              body.humanMinutes,
            ),
          });
        if (/^\/api\/runs\/run-[a-f0-9-]+\/reuse$/.test(url.pathname))
          return json(res, 200, {
            record: runtime.updateReuse(url.pathname.split("/")[3], body.reuse),
          });
      }
      return json(res, 404, { error: "未找到" });
    } catch (error) {
      return json(res, 400, {
        error: error instanceof Error ? error.message : "未知错误",
      });
    }
  },
);
server.listen(port, "127.0.0.1", () => console.log(`FlowCraft: ${origin}`));
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    terminateChildren();
    server.close();
  });

server.on("error", (error: Error) => {
  console.error("本地服务启动失败：" + error.message);
  process.exitCode = 1;
});
