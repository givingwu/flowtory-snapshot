import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const directory = process.env.FLOWTORY_DATA_DIR || "/data";
mkdirSync(directory, { recursive: true, mode: 0o700 });
const token = process.env.FLOWTORY_AUTH_TOKEN_FILE || join(directory, "operator-token");
if (!existsSync(token)) {
  writeFileSync(token, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
  console.log(
    "Created a private operator token. Retrieve it with: docker compose exec flowtory cat /data/operator-token",
  );
}
chmodSync(token, 0o600);
process.env.FLOWTORY_AUTH_TOKEN_FILE = token;
await import("../server/api/server.mts");
