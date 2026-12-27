import { spawn } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)),
  directory = join(root, ".flowtory"),
  file = join(directory, "service.json"),
  port = Number(process.env.FLOWTORY_PORT || 4173),
  origin = `http://127.0.0.1:${port}`;
type Service = {
  pid: number;
  instanceId: string;
  origin: string;
  dataDirectory: string;
  startedAt: string;
};
function record(): Service | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Service;
  } catch {
    return null;
  }
}
async function health(url = origin) {
  try {
    const response = await fetch(url + "/api/health", { signal: AbortSignal.timeout(1000) });
    return response.ok
      ? ((await response.json()) as { pid: number; instanceId: string; dataDirectory: string })
      : null;
  } catch {
    return null;
  }
}
async function start() {
  const current = await health();
  if (current) {
    const saved = record();
    if (saved?.instanceId === current.instanceId) {
      console.log("Already running: " + origin);
      return;
    }
    throw Error(
      "The port is owned by another service. Stop that service explicitly before starting this instance.",
    );
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const log = openSync(join(directory, "server.log"), "a", 0o600),
    dataDirectory = join(directory, "data"),
    child = spawn(process.execPath, ["server/api/server.mts"], {
      cwd: root,
      detached: true,
      stdio: ["ignore", log, log],
      env: { ...process.env, FLOWTORY_PORT: String(port), FLOWTORY_DATA_DIR: dataDirectory },
    });
  closeSync(log);
  child.unref();
  for (let i = 0; i < 200; i++) {
    const h = await health();
    if (h && h.dataDirectory === dataDirectory && h.instanceId) {
      writeFileSync(
        file,
        JSON.stringify(
          {
            pid: h.pid,
            instanceId: h.instanceId,
            origin,
            dataDirectory,
            startedAt: new Date().toISOString(),
          } satisfies Service,
          null,
          2,
        ),
        { mode: 0o600 },
      );
      console.log("Running: " + origin + "/workflows");
      console.log("Data: " + dataDirectory);
      return;
    }
    if (child.exitCode !== null) throw Error("Service exited; inspect .flowtory/server.log");
    await new Promise((r) => setTimeout(r, 100));
  }
  if (child.pid) process.kill(child.pid, "SIGTERM");
  throw Error("Service readiness timed out; inspect .flowtory/server.log");
}
async function stop() {
  const saved = record();
  if (!saved) {
    console.log("No managed service recorded");
    return;
  }
  const h = await health(saved.origin);
  if (!h) {
    try {
      process.kill(saved.pid, 0);
      throw Error("Recorded process is alive but cannot be identified; no signal was sent");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
      unlinkSync(file);
      console.log("Already stopped");
      return;
    }
  }
  if (h.instanceId !== saved.instanceId || h.pid !== saved.pid)
    throw Error("Service identity changed; no signal was sent");
  process.kill(saved.pid, "SIGTERM");
  for (let i = 0; i < 200; i++) {
    try {
      process.kill(saved.pid, 0);
    } catch {
      if (existsSync(file)) unlinkSync(file);
      console.log("Stopped");
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Service is still collecting process exits; inspect .flowtory/server.log");
}
try {
  switch (process.argv[2] || "status") {
    case "start":
      await start();
      break;
    case "stop":
      await stop();
      break;
    case "restart":
      await stop();
      await start();
      break;
    case "status": {
      const saved = record(),
        h = await health(saved?.origin);
      console.log(
        JSON.stringify(
          {
            running: !!h,
            managed: !!h && h.instanceId === saved?.instanceId,
            origin: saved?.origin || origin,
          },
          null,
          2,
        ),
      );
      break;
    }
    default:
      throw Error("Usage: node scripts/service.mts start|stop|restart|status");
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
