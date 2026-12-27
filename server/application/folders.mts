import { opendir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { BrowseFoldersInput, BrowseFoldersResult } from "../../shared/folders.mts";

function failure(code: string, status = 400): never {
  throw Object.assign(Error(code), { status });
}

export function contains(root: string, path: string) {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

/** Explicit roots replace defaults. Invalid configuration fails closed on every request. */
export class FolderBrowser {
  private roots: string[];

  constructor(projectDirectory: string, configured = process.env.FLOWTORY_FOLDER_ROOTS) {
    try {
      const roots: unknown =
        configured === undefined ? [homedir(), projectDirectory] : JSON.parse(configured);
      if (
        !Array.isArray(roots) ||
        !roots.length ||
        roots.length > 20 ||
        !roots.every((p) => typeof p === "string" && isAbsolute(p))
      )
        throw Error();
      this.roots = roots;
    } catch {
      this.roots = [];
    }
  }

  async browse(input: unknown) {
    const parsed = BrowseFoldersInput.safeParse(input);
    if (!parsed.success) failure("INVALID_PATH");
    let roots: string[];
    try {
      if (!this.roots.length) throw Error();
      roots = [
        ...new Set(
          await Promise.all(
            this.roots.map(async (p) => {
              const canonical = await realpath(p);
              if (!(await stat(canonical)).isDirectory()) throw Error();
              return canonical;
            }),
          ),
        ),
      ];
    } catch {
      failure("CONFIGURATION", 503);
    }
    const requested = parsed.data.path ?? roots[0];
    if (!isAbsolute(requested)) failure("INVALID_PATH");
    // Reject lexical escapes before touching paths outside configured roots.
    if (
      !roots.some((r) => contains(r, requested)) &&
      !this.roots.some((r) => contains(r, requested))
    )
      failure("OUTSIDE_ROOT", 403);
    let current: string;
    try {
      current = await realpath(requested);
      if (!roots.some((r) => contains(r, current))) failure("OUTSIDE_ROOT", 403);
      if (!(await stat(current)).isDirectory()) failure("UNAVAILABLE");
    } catch (error) {
      if (error instanceof Error && error.message === "OUTSIDE_ROOT") throw error;
      failure("UNAVAILABLE");
    }
    const directories: { name: string; path: string }[] = [];
    let scanned = 0;
    let truncated = false;
    try {
      const handle = await opendir(current);
      for await (const entry of handle) {
        if (++scanned > 2000 || directories.length >= 200) {
          truncated = true;
          break;
        }
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        try {
          const candidate = await realpath(join(current, entry.name));
          if (roots.some((r) => contains(r, candidate)) && (await stat(candidate)).isDirectory())
            directories.push({ name: entry.name, path: candidate });
        } catch {
          // A disappearing or inaccessible child is not a selectable directory.
        }
      }
      if ((await realpath(requested)) !== current) failure("UNAVAILABLE");
    } catch {
      failure("UNAVAILABLE");
    }
    directories.sort((a, b) => a.name.localeCompare(b.name));
    const parent = dirname(current);
    return BrowseFoldersResult.parse({
      roots: roots.map((path) => ({ name: path, path })),
      path: current,
      parent: parent !== current && roots.some((r) => contains(r, parent)) ? parent : null,
      directories,
      truncated,
    });
  }
}
