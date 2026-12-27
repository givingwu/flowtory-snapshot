import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const envFile = process.env.FLOWTORY_ENV_FILE || join(root, ".env");
// Shell environment wins over the private file; neither file is evaluated as code.
const env = {
  ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {}),
  ...process.env,
};
// Keep bootstrap dependency-free: a fresh clone can build before npm ci on the host.
function parsePort(value: string | number): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Deployment ports must be integers between 1 and 65535");
  }
  return port;
}
const listenPort = parsePort(env.FLOWTORY_PORT || 4173);
const httpPort = parsePort(env.FLOWTORY_HTTP_PORT || listenPort);
const nodeVersion = /^>=(\d+\.\d+\.\d+)$/.exec(manifest.engines.node)?.[1];
if (!nodeVersion)
  throw new Error("Expected an exact minimum Node version in package.json engines.node");
Object.assign(env, {
  FLOWTORY_PORT: String(listenPort),
  FLOWTORY_HTTP_PORT: String(httpPort),
  FLOWTORY_PUBLIC_ORIGIN: env.FLOWTORY_PUBLIC_ORIGIN || `http://127.0.0.1:${httpPort}`,
  FLOWTORY_NODE_VERSION: env.FLOWTORY_NODE_VERSION || nodeVersion,
  FLOWTORY_CODEX_VERSION: env.FLOWTORY_CODEX_VERSION || manifest.config.runtimeVersions.codex,
  FLOWTORY_CLAUDE_VERSION: env.FLOWTORY_CLAUDE_VERSION || manifest.config.runtimeVersions.claude,
  FLOWTORY_IMAGE_TAG: env.FLOWTORY_IMAGE_TAG || manifest.version,
  FLOWTORY_DEPLOY_CONFIGURED: "1",
});
const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error("Usage: node scripts/deployment.mts COMMAND [ARGS...]");
const result = spawnSync(command, args, { cwd: root, env, stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
