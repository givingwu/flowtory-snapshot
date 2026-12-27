import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { AccessPolicy } from "../api/access.mts";

const root = mkdtempSync(join(tmpdir(), "flowtory-access-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
test("network listeners fail closed without a strong file-backed access token", () => {
  expect(() => new AccessPolicy({ FLOWTORY_BIND_HOST: "0.0.0.0" })).toThrow(/requires/);
  const file = join(root, "short");
  writeFileSync(file, "short");
  expect(() => new AccessPolicy({ FLOWTORY_AUTH_TOKEN_FILE: file })).toThrow(/32/);
  expect(() => new AccessPolicy({ FLOWTORY_PUBLIC_ORIGIN: "https://example.com/path" })).toThrow(
    /origin/,
  );
});
test("only configured host and origin are trusted, including HTTPS reverse proxy deployments", () => {
  const dir = join(root, "secret");
  mkdirSync(dir);
  const file = join(dir, "token");
  writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  const policy = new AccessPolicy({
    FLOWTORY_BIND_HOST: "0.0.0.0",
    FLOWTORY_PUBLIC_ORIGIN: "https://flowtory.example.com",
    FLOWTORY_AUTH_TOKEN_FILE: file,
  });
  const request = (headers: Record<string, string>) =>
    ({ headers }) as Parameters<typeof policy.matches>[0];
  expect(
    policy.matches(
      request({ host: "flowtory.example.com", origin: "https://flowtory.example.com" }),
    ),
  ).toBe(true);
  expect(
    policy.matches(request({ host: "evil.invalid", "x-forwarded-host": "flowtory.example.com" })),
  ).toBe(false);
  expect(
    policy.matches(request({ host: "flowtory.example.com", origin: "https://evil.invalid" })),
  ).toBe(false);
  expect(
    () =>
      new AccessPolicy({
        FLOWTORY_BIND_HOST: "0.0.0.0",
        FLOWTORY_PUBLIC_ORIGIN: "http://example.com",
        FLOWTORY_AUTH_TOKEN_FILE: file,
      }),
  ).toThrow(/HTTPS/);
});
