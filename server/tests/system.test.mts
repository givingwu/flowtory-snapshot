import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";

let child: ChildProcess, origin: string, root: string, token: string, project: unknown;
async function post(
  path: string,
  data: unknown,
  options: { origin?: string; token?: string } = {},
) {
  return fetch(origin + "/api/v1" + path, {
    method: "POST",
    headers: {
      Origin: options.origin || origin,
      "Content-Type": "application/json",
      "X-Flowcraft-Token": options.token ?? token,
    },
    body: JSON.stringify(data),
  });
}
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "flowtory-system-"));
  const port = await new Promise<number>((resolvePort, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const address = s.address();
      const p = typeof address === "object" && address ? address.port : 0;
      s.close(() => resolvePort(p));
    });
  });
  origin = "http://127.0.0.1:" + port;
  // Route fallback is a server contract: use private assets, independent of concurrent Vite builds.
  const assets = join(root, "assets");
  mkdirSync(assets);
  writeFileSync(
    join(assets, "index.html"),
    '<!doctype html><html><body><div id="root">routing fixture</div></body></html>',
  );
  mkdirSync(join(assets, "assets"));
  mkdirSync(join(assets, "fonts"));
  writeFileSync(join(assets, "assets", "app-a1B2c3D4.js"), "export const fixture = true;");
  writeFileSync(join(assets, "fonts", "fixture.woff2"), "font fixture");
  writeFileSync(join(assets, "favicon.ico"), "icon fixture");
  child = spawn(process.execPath, [resolve("server/api/server.mts")], {
    env: {
      ...process.env,
      FLOWTORY_PORT: String(port),
      FLOWTORY_DATA_DIR: join(root, "data"),
      FLOWTORY_STATIC_DIR: assets,
      FLOWTORY_FOLDER_ROOTS: JSON.stringify([root]),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((ready, reject) => {
    let log = "";
    const timer = setTimeout(() => reject(Error("Service readiness timeout: " + log)), 10000);
    child.stdout?.on("data", (data) => {
      log += String(data);
      if (log.includes("SQLite")) {
        clearTimeout(timer);
        ready();
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(Error("Service exited " + code));
    });
  });
  token = (await (await fetch(origin + "/api/session")).json()).token;
  const repo = join(root, "repo");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q", repo]);
  writeFileSync(join(repo, "README.md"), "system fixture");
  execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", [
    "-C",
    repo,
    "-c",
    "user.name=System",
    "-c",
    "user.email=system@example.invalid",
    "commit",
    "-qm",
    "fixture",
  ]);
  project = { id: "system", name: "System project", source: { kind: "local", localPath: repo } };
});
afterAll(async () => {
  if (child && child.exitCode === null) {
    const done = new Promise<void>((r) => child.once("exit", () => r()));
    child.kill("SIGTERM");
    await done;
  }
  if (root) rmSync(root, { recursive: true, force: true });
});
test("loopback/session protection rejects cross-origin reads and unauthenticated writes", async () => {
  expect(
    (await fetch(origin + "/api/v1/health", { headers: { Origin: "https://attacker.invalid" } }))
      .status,
  ).toBe(403);
  expect((await post("/state", {}, { token: "invalid" })).status).toBe(403);
  expect((await post("/state", {}, { origin: "https://attacker.invalid" })).status).toBe(403);
  expect((await fetch(origin + "/api/v1/health")).status).toBe(200);
});
test("configuration uses revision CAS and never silently overwrites another client", async () => {
  const current = await (await fetch(origin + "/api/v1/state")).json();
  expect(
    (await post("/state", { state: current.value, expectedRevision: current.revision })).status,
  ).toBe(200);
  expect(
    (await post("/state", { state: current.value, expectedRevision: current.revision })).status,
  ).toBe(409);
});
test("HTTP contract freezes a real run, replays SSE, serves artifact and refreshes deep links", async () => {
  const draft = {
    task: "System-level command verification",
    project,
    workflow: {
      schemaVersion: 2,
      id: "system-workflow",
      name: "System workflow",
      revision: 1,
      agents: [],
      steps: [
        {
          id: "actual-check",
          title: "Actual check",
          type: "command.check",
          dependsOn: [],
          config: { parallel: true },
          capabilityProfile: "commands",
        },
      ],
    },
    criteria: [
      {
        id: "AC",
        description: "actual process",
        command: [process.execPath, "-e", 'console.log("system-evidence")'],
        required: true,
      },
    ],
  };
  const previewResponse = await post("/runs/preview", draft);
  expect(previewResponse.status).toBe(200);
  const preview = await previewResponse.json();
  const input = {
    ...draft,
    preflightToken: preview.preflightToken,
    confirmed: true,
    idempotencyKey: randomUUID(),
  };
  const created = await post("/runs", input);
  expect(created.status).toBe(202);
  const { id } = await created.json();
  expect((await (await post("/runs", input)).json()).id).toBe(id);
  let detail: Record<string, unknown> = {};
  for (let i = 0; i < 200; i++) {
    detail = await (await fetch(origin + "/api/v1/runs/" + id)).json();
    if ((detail.record as { endedAt: string })?.endedAt) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  expect(detail.executionStatus).toBe("completed");
  expect(detail.outcome).toBe("review");
  const evidence = (detail.evidence as { passed: boolean; artifactIds: string[] }[])[0];
  expect(evidence.passed).toBe(true);
  const artifact = await fetch(
    origin + "/api/v1/runs/" + id + "/artifacts/" + evidence.artifactIds[0],
  );
  expect(artifact.status).toBe(200);
  expect(await artifact.text()).toContain("system-evidence");
  const stream = await fetch(origin + "/api/v1/runs/" + id + "/events?after=2"),
    reader = stream.body!.getReader();
  const chunk = await reader.read();
  const text = new TextDecoder().decode(chunk.value);
  expect(text).toContain("event: run-event");
  expect(text).not.toContain("id: 1\n");
  expect(text).toContain("id: 3\n");
  await reader.cancel();
  const method = await (await fetch(origin + `/api/v1/runs/${id}/method`)).json();
  expect(method.changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "unchanged", stepId: "actual-check" }),
    ]),
  );
  const adoption = {
    expectedRunRevision: method.runRevision,
    expectedStudioRevision: method.studioRevision,
    operationDigest: method.digest,
    idempotencyKey: randomUUID(),
  };
  expect(
    (
      await post(`/runs/${id}/method`, {
        ...adoption,
        operationDigest: "tampered",
        idempotencyKey: randomUUID(),
      })
    ).status,
  ).toBe(409);
  const response = await post(`/runs/${id}/method`, adoption);
  expect(response.status).toBe(200);
  const saved = await response.json();
  expect(await (await post(`/runs/${id}/method`, adoption)).json()).toEqual(saved);
  const studio = await (await fetch(origin + "/api/v1/state")).json();
  const methodDraft = studio.value.flows.find((flow: { id: string }) => flow.id === saved.id);
  expect(methodDraft.lifecycle).toBe("draft");
  expect(methodDraft.adoptedFromRunId).toBe(id);
  expect(methodDraft.acceptanceTemplate.map((criterion: { id: string }) => criterion.id)).toEqual([
    "AC",
  ]);
  const methodRun = {
    ...draft,
    workflow: {
      ...draft.workflow,
      id: methodDraft.id,
      revision: methodDraft.version,
      steps: methodDraft.executionTemplate,
    },
  };
  expect((await post("/runs/preview", methodRun)).status).toBe(409);
  const promoted = {
    ...studio.value,
    flows: studio.value.flows.map((flow: { id: string }) =>
      flow.id === saved.id ? { ...flow, lifecycle: "promoted" } : flow,
    ),
  };
  expect(
    (await post("/state", { state: promoted, expectedRevision: studio.revision })).status,
  ).toBe(200);
  expect((await post("/runs/preview", methodRun)).status).toBe(200);
  const unchangedSource = await (await fetch(origin + `/api/v1/runs/${id}`)).json();
  expect(unchangedSource.input).toEqual(detail.input);
  const deep = await fetch(origin + "/workflows/bugfix/edit");
  expect(deep.status).toBe(200);
  expect(deep.headers.get("content-type")).toContain("text/html");
  expect(await deep.text()).toContain('<div id="root">');
});

test("folder HTTP browsing validates paths, sessions and persistence", async () => {
  const response = await post("/folders/browse", {});
  expect(response.status).toBe(200);
  const listing = await response.json();
  expect(listing.directories.some((d: { name: string }) => d.name === "repo")).toBe(true);
  expect((await post("/folders/browse", { path: "/" })).status).toBe(403);
  expect((await post("/folders/browse", { path: 1 })).status).toBe(400);
  expect((await post("/folders/browse", {}, { token: "" })).status).toBe(403);
  expect((await post("/folders/browse", {}, { token: "wrong" })).status).toBe(403);
  expect((await post("/folders/browse", {}, { origin: "https://attacker.invalid" })).status).toBe(
    403,
  );
  const rejectedHeaders: Record<string, string>[] = [
    { Host: "attacker.invalid" },
    { "Sec-Fetch-Site": "cross-site" },
  ];
  for (const headers of rejectedHeaders) {
    // Native fetch may normalize Host / Sec-Fetch-*; raw HTTP verifies bytes on the wire.
    const status = await new Promise<number>((resolveStatus, reject) => {
      const req = httpRequest(
        origin + "/api/folders/browse",
        {
          method: "POST",
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            "X-Flowcraft-Token": token,
            ...headers,
          },
        },
        (res) => {
          res.resume();
          resolveStatus(res.statusCode || 0);
        },
      );
      req.on("error", reject);
      req.end("{}");
    });
    expect(status).toBe(403);
  }
  for (const headers of [
    { "Content-Type": "application/json", "X-Flowcraft-Token": token },
    { Origin: origin, "X-Flowcraft-Token": token },
    { Origin: origin, "Content-Type": "application/json" },
  ] as Record<string, string>[]) {
    expect(
      (
        await fetch(origin + "/api/folders/browse", {
          method: "POST",
          headers,
          body: "{}",
        })
      ).status,
    ).toBe(403);
  }
  expect((await fetch(origin + "/api/folders/browse")).status).toBe(404);
  const selected = await (await post("/folders/browse", { path: listing.path + "/repo" })).json();
  const current = await (await fetch(origin + "/api/state")).json();
  current.value.projects.push({
    id: "folder-selection",
    name: "Selection",
    source: { kind: "local", localPath: selected.path },
  });
  expect(
    (await post("/state", { state: current.value, expectedRevision: current.revision })).status,
  ).toBe(200);
  const saved = await (await fetch(origin + "/api/state")).json();
  const project = saved.value.projects.find((p: { id: string }) => p.id === "folder-selection");
  expect(project.source.localPath).toBe(selected.path);
});

test("folder inspection reports ownership and state writes reject canonical duplicates", async () => {
  const inspected = await post("/folders/check", { path: join(root, "repo") });
  expect(inspected.status).toBe(200);
  const info = await inspected.json();
  expect(info.name).toBe("repo");
  expect(info.hasCommit).toBe(true);
  expect(info.branch).toBeTruthy();
  expect(info.existingProject).toEqual({ id: "folder-selection", name: "Selection" });
  const state = await (await fetch(origin + "/api/state")).json();
  const count = state.value.projects.length;
  state.value.projects.push({
    id: "duplicate-selection",
    name: "Duplicate",
    source: { kind: "local", localPath: info.path + "/." },
  });
  expect(
    (await post("/state", { state: state.value, expectedRevision: state.revision })).status,
  ).toBe(409);
  expect((await (await fetch(origin + "/api/state")).json()).value.projects).toHaveLength(count);
});

test("static assets have correct MIME, conditional caching, HEAD and real missing-asset responses", async () => {
  const page = await fetch(origin + "/workflows/fixture");
  expect(page.status).toBe(200);
  expect(page.headers.get("content-type")).toContain("text/html");
  expect(page.headers.get("cache-control")).toBe("no-cache");
  const asset = await fetch(origin + "/assets/app-a1B2c3D4.js");
  expect(asset.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  const etag = asset.headers.get("etag")!;
  const conditional = await fetch(origin + "/assets/app-a1B2c3D4.js", {
    headers: { "If-None-Match": etag },
  });
  expect(conditional.status).toBe(304);
  expect(await conditional.text()).toBe("");
  const head = await fetch(origin + "/assets/app-a1B2c3D4.js", { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(head.headers.get("etag")).toBe(etag);
  expect(await head.text()).toBe("");
  expect((await fetch(origin + "/fonts/fixture.woff2")).headers.get("content-type")).toBe(
    "font/woff2",
  );
  expect((await fetch(origin + "/favicon.ico")).headers.get("content-type")).toBe(
    "image/vnd.microsoft.icon",
  );
  for (const path of [
    "/assets/missing.js",
    "/fonts/missing.woff2",
    "/favicon-missing.ico",
    "/assets/missing",
  ]) {
    const missing = await fetch(origin + path);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("content-type")).toContain("text/plain");
  }
});
