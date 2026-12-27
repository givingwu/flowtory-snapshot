import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";

let child: ChildProcess, root: string, origin: string, secret: string;
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "flowtory-auth-http-"));
  secret = randomBytes(32).toString("hex");
  const file = join(root, "operator-token");
  writeFileSync(file, secret, { mode: 0o600 });
  const assets = join(root, "assets");
  mkdirSync(assets);
  writeFileSync(
    join(assets, "index.html"),
    "<!doctype html><html><main>Private workspace</main></html>",
  );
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
  child = spawn(process.execPath, [resolve("server/api/server.mts")], {
    env: {
      ...process.env,
      FLOWTORY_BIND_HOST: "0.0.0.0",
      FLOWTORY_PORT: String(port),
      FLOWTORY_DATA_DIR: join(root, "data"),
      FLOWTORY_STATIC_DIR: assets,
      FLOWTORY_AUTH_TOKEN_FILE: file,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((done, reject) => {
    const timer = setTimeout(() => reject(Error("Auth service readiness timeout")), 10000);
    child.stdout?.on("data", (data) => {
      if (String(data).includes("SQLite")) {
        clearTimeout(timer);
        done();
      }
    });
    child.once("exit", () => {
      clearTimeout(timer);
      reject(Error("Auth service exited"));
    });
  });
});
afterAll(async () => {
  if (child && child.exitCode === null) {
    const exited = new Promise<void>((done) => child.once("exit", () => done()));
    child.kill("SIGTERM");
    await exited;
  }
  if (root) rmSync(root, { recursive: true, force: true });
});
test("authenticated network deployment protects state, assets, CSRF, logout and health metadata", async () => {
  expect((await fetch(origin + "/api/v1/state")).status).toBe(401);
  expect((await fetch(origin + "/api/session")).status).toBe(401);
  const publicHealth = await (await fetch(origin + "/api/health")).json();
  expect(publicHealth.dataDirectory).toBeUndefined();
  expect(publicHealth.pid).toBeUndefined();
  expect(await (await fetch(origin + "/workflows")).text()).toContain("Access token");
  const login = (token: string, pageOrigin = origin) =>
    fetch(origin + "/auth/login", {
      method: "POST",
      redirect: "manual",
      headers: { Origin: pageOrigin, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    });
  expect((await login(secret, "https://evil.invalid")).status).toBe(403);
  expect((await login("incorrect")).status).toBe(401);
  const response = await login(secret);
  expect(response.status).toBe(303);
  const setCookie = response.headers.get("set-cookie")!;
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("SameSite=Strict");
  expect(setCookie).not.toContain(secret);
  const cookie = setCookie.split(";")[0],
    headers = { Cookie: cookie };
  expect((await fetch(origin + "/api/v1/state", { headers })).status).toBe(200);
  const session = await (await fetch(origin + "/api/v1/session", { headers })).json();
  expect(
    (
      await fetch(origin + "/api/v1/state", {
        method: "POST",
        headers: { ...headers, Origin: origin, "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await fetch(origin + "/api/v1/state", {
        method: "POST",
        headers: {
          ...headers,
          Origin: "https://evil.invalid",
          "Content-Type": "application/json",
          "X-Flowcraft-Token": session.token,
        },
        body: "{}",
      })
    ).status,
  ).toBe(403);
  expect(await (await fetch(origin + "/workflows", { headers })).text()).toContain(
    "Private workspace",
  );
  await fetch(origin + "/auth/logout", {
    method: "POST",
    headers: { ...headers, Origin: origin },
    redirect: "manual",
  });
  expect((await fetch(origin + "/api/v1/state", { headers })).status).toBe(401);
});
test("invalid logins are rate limited and never echo submitted tokens", async () => {
  for (let i = 0; i < 5; i++) {
    const result = await fetch(origin + "/auth/login", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: "wrong-private-value" }),
    });
    expect(result.status).toBe(401);
    expect(await result.text()).not.toContain("wrong-private-value");
  }
  expect(
    (
      await fetch(origin + "/auth/login", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: secret }),
      })
    ).status,
  ).toBe(429);
});
