import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = mkdtempSync(join(tmpdir(), "flowtory-container-test-"));
const project = "flowtory-test-" + randomUUID().slice(0, 8),
  restoredProject = project + "-restored";
const image = process.env.FLOWTORY_TEST_IMAGE || "flowtory:validation";
const dataDirectory = process.env.FLOWTORY_TEST_DATA_DIR || "/data";
const tokenFile = process.env.FLOWTORY_TEST_AUTH_FILE || "/data/operator-token";
const compose = join(root, "compose.yaml"),
  archive = join(root, "backup.tar.gz");
let cookie = "",
  origin = "",
  csrf = "";
const env = { ...process.env, COMPOSE_FILE: compose, COMPOSE_PROJECT_NAME: project };
function command(argv: string[], commandEnv = env) {
  const result = spawnSync(argv[0], argv.slice(1), {
    env: commandEnv,
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
    timeout: 180000,
  });
  if (result.status !== 0) throw Error(`${argv[0]} failed: ${result.stderr.slice(-1500)}`);
  return result.stdout.trim();
}
async function request(path: string, body?: unknown) {
  const response = await fetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Cookie: cookie,
      ...(body === undefined
        ? {}
        : { Origin: origin, "Content-Type": "application/json", "X-Flowcraft-Token": csrf }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.ok(response.ok, `HTTP ${response.status} at ${path}`);
  return response.json();
}
async function healthy() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin + "/api/health")).ok) return;
    } catch {
      /* Container is starting. */
    }
    await delay(500);
  }
  throw Error("Container health timeout");
}
async function login() {
  const token = command(["docker", "compose", "exec", "-T", "flowtory", "cat", tokenFile]);
  const response = await fetch(origin + "/auth/login", {
    method: "POST",
    redirect: "manual",
    headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  });
  assert.equal(response.status, 303);
  cookie = response.headers.get("set-cookie")!.split(";")[0];
  csrf = (await request("/api/v1/session")).token;
}
const port = await new Promise<number>((done, reject) => {
  const probe = createServer();
  probe.once("error", reject);
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address();
    const value = typeof address === "object" && address ? address.port : 0;
    probe.close(() => done(value));
  });
});
origin = `http://127.0.0.1:${port}`;
writeFileSync(
  compose,
  `services:\n  flowtory:\n    image: ${image}\n    ports: ["127.0.0.1:${port}:4173"]\n    environment:\n      FLOWTORY_PUBLIC_ORIGIN: ${origin}\n      FLOWTORY_DATA_DIR: ${JSON.stringify(dataDirectory)}\n      FLOWTORY_AUTH_TOKEN_FILE: ${JSON.stringify(tokenFile)}\n    volumes: ["data:/data"]\n    read_only: true\n    tmpfs: ["/tmp:mode=1777", "/home/node:uid=1000,gid=1000"]\n    cap_drop: [ALL]\n    security_opt: ["no-new-privileges:true"]\nvolumes:\n  data:\n`,
  { mode: 0o600 },
);
try {
  command(["docker", "compose", "up", "-d", "--wait", "--wait-timeout", "90"]);
  await healthy();
  assert.equal((await fetch(origin + "/api/v1/state")).status, 401);
  await login();
  assert.equal(command(["docker", "compose", "exec", "-T", "flowtory", "id", "-u"]), "1000");
  assert.ok(
    command(["docker", "compose", "exec", "-T", "flowtory", "codex", "--version"]).includes(
      "codex",
    ),
  );
  command(["docker", "compose", "exec", "-T", "flowtory", "claude", "--version"]);
  console.log("PASS non-root container, authentication, Git and installed AI CLIs");
  const fixture = `const fs=require('node:fs'),cp=require('node:child_process');fs.mkdirSync('/data/fixture');fs.writeFileSync('/data/fixture/README.md','container fixture');for(const args of [['init','-q'],['add','.'],['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture']])cp.execFileSync('git',args,{cwd:'/data/fixture'});`;
  command(["docker", "compose", "exec", "-T", "flowtory", "node", "-e", fixture]);
  const draft = {
    task: "Container acceptance",
    project: {
      id: "container-fixture",
      name: "Container fixture",
      source: { kind: "local", localPath: "/data/fixture" },
    },
    workflow: {
      schemaVersion: 2,
      id: "container-check",
      name: "Container check",
      revision: 1,
      agents: [],
      steps: [
        {
          id: "check",
          title: "Check",
          type: "command.check",
          config: {},
          dependsOn: [],
          capabilityProfile: "commands",
        },
      ],
    },
    criteria: [
      {
        id: "AC",
        description: "A real process runs inside the container checkout",
        command: ["node", "-e", "console.log('container-evidence')"],
        required: true,
      },
    ],
  };
  const preview = await request("/api/v1/runs/preview", draft);
  const { id } = await request("/api/v1/runs", {
    ...draft,
    preflightToken: preview.preflightToken,
    confirmed: true,
    idempotencyKey: randomUUID(),
  });
  let detail = await request("/api/v1/runs/" + id);
  for (let i = 0; i < 100; i++) {
    detail = await request("/api/v1/runs/" + id);
    if (detail.executionStatus === "completed") break;
    assert.notEqual(detail.executionStatus, "failed");
    await delay(100);
  }
  assert.equal(detail.executionStatus, "completed");
  assert.equal(detail.evidence[0].exitCode, 0);
  assert.ok(detail.evidence[0].output.includes("container-evidence"));
  console.log("PASS actual project checkout, process execution and evidence in Docker");
  command(["docker", "compose", "restart", "flowtory"]);
  await healthy();
  assert.equal(
    (await fetch(origin + "/api/v1/state", { headers: { Cookie: cookie } })).status,
    401,
  );
  await login();
  assert.equal((await request("/api/v1/runs/" + id)).executionStatus, "completed");
  console.log("PASS persisted SQLite/artifacts across restart; old login sessions invalidated");
  command(["docker", "compose", "kill", "--signal", "SIGKILL", "flowtory"]);
  command(["docker", "compose", "start", "--wait", "flowtory"]);
  await healthy();
  await login();
  assert.equal((await request("/api/v1/runs/" + id)).executionStatus, "completed");
  console.log("PASS recovery after SIGKILL with a reused container PID");

  command(["sh", resolve("scripts/deploy.sh"), "backup", archive]);
  command(["docker", "compose", "down"]);
  env.COMPOSE_PROJECT_NAME = restoredProject;
  command(["sh", resolve("scripts/deploy.sh"), "restore", archive]);
  command(["docker", "compose", "up", "-d", "--wait", "--wait-timeout", "90"]);
  await healthy();
  await login();
  const restored = await request("/api/v1/runs/" + id);
  assert.equal(restored.executionStatus, "completed");
  assert.equal(restored.evidence[0].exitCode, 0);
  assert.ok(!restored.error);
  console.log("PASS offline backup and restore into an empty disposable volume");
  // Refuse accidental replacement of an existing data volume.
  command(["docker", "compose", "stop", "flowtory"]);
  const refusal = spawnSync("sh", [resolve("scripts/deploy.sh"), "restore", archive], {
    env,
    encoding: "utf8",
  });
  assert.notEqual(refusal.status, 0);
  console.log("PASS restore refuses to overwrite existing data");
} finally {
  for (const name of [project, restoredProject])
    spawnSync("docker", ["compose", "down", "--volumes", "--remove-orphans"], {
      env: { ...env, COMPOSE_PROJECT_NAME: name },
      stdio: "ignore",
      timeout: 60000,
    });
  rmSync(root, { recursive: true, force: true });
}
