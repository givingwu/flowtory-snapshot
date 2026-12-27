import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vitest";

it("resolves code versions and private configuration with exported overrides", () => {
  const directory = mkdtempSync(join(tmpdir(), "flowtory-deploy-config-"));
  try {
    const file = join(directory, ".env");
    writeFileSync(
      file,
      "FLOWTORY_PORT=5137\nFLOWTORY_HTTP_PORT=8137\nFLOWTORY_CODEX_VERSION=1.2.3\n",
    );
    // Strip inherited deployment settings so this check never depends on operator state.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith("FLOWTORY_")),
    );
    const result = spawnSync(
      process.execPath,
      [
        "scripts/deployment.mts",
        process.execPath,
        "-e",
        'console.log(JSON.stringify(Object.fromEntries(Object.entries(process.env).filter(([k])=>k.startsWith("FLOWTORY_")))))',
      ],
      {
        env: { ...env, FLOWTORY_ENV_FILE: file, FLOWTORY_CODEX_VERSION: "4.5.6" },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(result.stdout);
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    assert.equal(config.FLOWTORY_PORT, "5137");
    assert.equal(config.FLOWTORY_HTTP_PORT, "8137");
    assert.equal(config.FLOWTORY_PUBLIC_ORIGIN, "http://127.0.0.1:8137");
    assert.equal(config.FLOWTORY_NODE_VERSION, manifest.engines.node.slice(2));
    assert.equal(config.FLOWTORY_CLAUDE_VERSION, manifest.config.runtimeVersions.claude);
    assert.equal(config.FLOWTORY_CODEX_VERSION, "4.5.6");
    assert.equal(config.FLOWTORY_IMAGE_TAG, manifest.version);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("rejects an invalid deployment port before launching a command", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/deployment.mts", process.execPath, "-e", ""],
    {
      env: { ...process.env, FLOWTORY_PORT: "65536" },
      encoding: "utf8",
    },
  );
  assert.notEqual(result.status, 0);
});
