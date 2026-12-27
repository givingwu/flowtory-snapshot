import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// Local capability checks only: never read credentials, initialize user data or call a model.
const root = fileURLToPath(new URL("../", import.meta.url));
let failed = false;
function report(name: string, ok: boolean, detail: string, required = true) {
  console.log(`${ok ? "OK" : required ? "FAIL" : "OPTIONAL"} ${name}: ${detail}`);
  if (!ok && required) failed = true;
}
const [major, minor] = process.versions.node.split(".").map(Number);
report("Node", major > 24 || (major === 24 && minor >= 20), process.versions.node);
for (const [name, required] of [
  ["git", true],
  ["codex", false],
  ["claude", false],
] as const) {
  const result = spawnSync(name, ["--version"], { encoding: "utf8", timeout: 10000 });
  report(
    name,
    result.status === 0,
    result.status === 0 ? "executable available" : "not available on PATH",
    required,
  );
}
const temporary = mkdtempSync(join(tmpdir(), "flowtory-doctor-"));
try {
  const db = new DatabaseSync(join(temporary, "probe.sqlite"));
  try {
    db.exec("CREATE TABLE probe (value INTEGER); INSERT INTO probe VALUES (1)");
    report(
      "SQLite",
      db.prepare("SELECT value FROM probe").get()?.value === 1,
      "private disposable write/read",
    );
  } finally {
    db.close();
  }
} catch (error) {
  report("SQLite", false, (error as Error).message);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
report("Frontend", existsSync(join(root, "dist/index.html")), "run npm run build if missing");
console.log(
  "CLI availability does not establish login or model access. Use npm run test:real for an explicit real-model check.",
);
process.exitCode = failed ? 1 : 0;
