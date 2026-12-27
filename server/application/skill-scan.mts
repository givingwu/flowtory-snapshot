import { randomUUID } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { SkillScanRequest, SkillScanResult } from "../../shared/skills.mts";

/** Bound reads and skip symlinks; scanning never imports, edits or executes a skill. */
export async function scanSkills(input: unknown, commonRoots?: string[]) {
  const request = SkillScanRequest.parse(input);
  const expand = (path: string) =>
    resolve(path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);
  const roots = request.path
    ? [expand(request.path)]
    : commonRoots || [
        join(homedir(), ".claude/skills"),
        join(homedir(), ".agents/skills"),
        join(homedir(), "Flowtory/skills"),
      ];
  const result: import("../../shared/skills.mts").SkillScanResponse = {
    folders: [],
    skills: [],
    truncated: false,
  };
  for (const root of roots.slice(0, 10)) {
    const folder: (typeof result.folders)[number] = { path: root, count: 0, status: "scanned" };
    result.folders.push(folder);
    try {
      if (!(await lstat(root)).isDirectory()) throw Error("Not a directory");
      const entries = await readdir(root, { withFileTypes: true });
      const children = entries
        .filter((entry) => entry.isDirectory())
        .sort((a, b) => a.name.localeCompare(b.name));
      if (children.length > 100) result.truncated = true;
      const candidates = [
        join(root, "SKILL.md"),
        ...children.slice(0, 100).map((entry) => join(root, entry.name, "SKILL.md")),
      ];
      for (const path of candidates) {
        if (result.skills.length >= 100) {
          result.truncated = true;
          break;
        }
        try {
          const stat = await lstat(path);
          if (!stat.isFile() || stat.size > 256_000) continue;
          const text = await readFile(path, "utf8");
          const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
          if (!body) continue;
          const name =
            /^name:\s*["']?([^\n"']+)/m.exec(text)?.[1]?.trim() ||
            /^#\s+(.+)$/m.exec(body)?.[1] ||
            path.split("/").at(-2) ||
            "skill";
          const description =
            /^description:\s*["']?([^\n"']+)/m.exec(text)?.[1]?.trim() ||
            body.split(/\r?\n\s*\r?\n/)[0].replace(/^#+\s*/, "");
          result.skills.push({
            path,
            skill: {
              id: randomUUID(),
              name,
              description,
              sourcePath: path,
              execution: { kind: "instructions", text: body },
            },
          });
          folder.count++;
        } catch {
          /* Missing or unreadable individual declarations do not stop other results. */
        }
      }
    } catch (error) {
      folder.status =
        (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unavailable";
    }
  }
  return SkillScanResult.parse(result);
}
