import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const child = spawn(
  process.execPath,
  [
    fileURLToPath(new URL("../node_modules/e2e/dist/cli/bin.js", import.meta.url)),
    "run",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit", env: { ...process.env, E2E_TELEMETRY_DISABLED: "1" } },
);
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
