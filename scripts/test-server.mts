import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FLOWTORY_PORT ||= "4175";
const temporary = mkdtempSync(join(tmpdir(), "flowtory-e2e-"));
process.env.FLOWTORY_DATA_DIR = join(temporary, "data");
const folders = join(temporary, "folders");
for (const name of ["child", "child-chromium", "child-firefox", "child-webkit"])
  mkdirSync(join(folders, name), { recursive: true });
process.env.FLOWTORY_SKILL_ROOTS = JSON.stringify([join(temporary, "skills")]);
process.env.FLOWTORY_FOLDER_ROOTS = JSON.stringify([folders]);
process.on("exit", () => rmSync(temporary, { recursive: true, force: true }));
await import("../server/api/server.mts");
