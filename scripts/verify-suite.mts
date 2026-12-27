import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Capture the actual configuration alongside fresh reports; never synthesize test outcomes.
const suite = process.argv[2];
if (suite !== "coverage" && suite !== "browser") throw Error("Choose coverage or browser");
const directory = suite === "coverage" ? "coverage" : "test-results";
const configurations =
  suite === "coverage"
    ? [
        "package.json",
        "vitest.config.mts",
        "tests/unit/folders.test.ts",
        "tests/components/folder-picker.test.tsx",
        "server/tests/system.test.mts",
      ]
    : [
        "package.json",
        "playwright.config.ts",
        "e2e.config.ts",
        "scripts/test-server.mts",
        "tests/folder-picker.spec.ts",
      ];
// Freeze configuration contents before execution, then retain them even when a command fails.
const configuration = configurations
  .map((path) => `===== ${path} =====\n${readFileSync(path, "utf8")}`)
  .join("\n\n");
const commands =
  suite === "coverage"
    ? [["run", "test:coverage"]]
    : [
        ["run", "build"],
        ["run", "test:e2e"],
        ["run", "test:regression"],
      ];
let exitCode = 0;
for (const args of commands) {
  const result = spawnSync("npm", args, {
    stdio: "inherit",
    env: { ...process.env, FLOWTORY_PORT: "4287", E2E_TELEMETRY_DISABLED: "1" },
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) {
    exitCode = result.status ?? 1;
    break;
  }
}
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, "verification-config.txt"), configuration);
process.exitCode = exitCode;
