import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ProcessManager } from "../../server/adapters/process.mts";

it("streams real subprocess output before completion and preserves a verifiable log", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-process-audit-"));
  const pm = new ProcessManager(root);
  try {
    const pending = pm.run(
      "run-audit",
      [
        process.execPath,
        "-e",
        "const fs=require('node:fs');console.log('started');const timer=setInterval(()=>{if(fs.existsSync('release')){clearInterval(timer);console.log('finished')}},10)",
      ],
      { cwd: root, attemptId: "attempt-audit" },
    );
    let file = "";
    for (let i = 0; i < 200; i++) {
      const files = readdirSync(join(root, "runs/run-audit/processes"));
      if (!files.length) {
        await new Promise((r) => setTimeout(r, 10));
        continue;
      }
      file = join(root, "runs/run-audit/processes", files[0]);
      if (readFileSync(file, "utf8").includes("started\\n")) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    const partial = readFileSync(file, "utf8");
    expect(partial).toContain("started\\n");
    expect(partial).not.toContain('"type":"ended"');
    writeFileSync(join(root, "release"), "ready");
    const result = await pending;
    const content = readFileSync(join(root, result.log!.relativePath));
    expect(result.error).toBe(false);
    expect(result.log!.digest).toBe(createHash("sha256").update(content).digest("hex"));
    expect(result.log!.size).toBe(content.length);
  } finally {
    pm.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("bounds UTF-8 stderr by bytes and distinguishes signals from ordinary failure", async () => {
  const pm = new ProcessManager();
  const result = await pm.run(
    "unicode",
    [process.execPath, "-e", "process.stderr.write('汉'.repeat(5000))"],
    { cwd: tmpdir(), maxOutput: 100 },
  );
  expect(result.reason).toBe("output_limit");
  expect(Buffer.byteLength(result.stderr)).toBeLessThanOrEqual(100);
  expect(result.stderr).not.toContain("�");
  const signal = await pm.run(
    "signal",
    [process.execPath, "-e", "process.kill(process.pid,'SIGTERM')"],
    { cwd: tmpdir() },
  );
  expect(signal.reason).toBe("signal:SIGTERM");
  const failed = await pm.run("fail", [process.execPath, "-e", "process.exit(1)"], {
    cwd: tmpdir(),
  });
  expect(failed.code).toBe(1);
  expect(failed.reason).toBe(null);
});

it("owner cancellation escalates when a real child ignores SIGTERM", async () => {
  const pm = new ProcessManager();
  const pending = pm.run(
    "cancel",
    [
      process.execPath,
      "-e",
      "process.on('SIGTERM',()=>{});console.log('ready');setInterval(()=>{},1000)",
    ],
    { cwd: tmpdir(), onLine: () => pm.cancel("cancel") },
  );
  const result = await pending;
  expect(result.reason).toBe("cancelled");
  expect(result.error).toBe(true);
}, 5000);
