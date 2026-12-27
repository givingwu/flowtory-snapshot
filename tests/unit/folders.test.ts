import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { FolderBrowser } from "../../server/application/folders.mts";

const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((p) => rm(p, { recursive: true, force: true })));
});
async function fixture() {
  const base = await realpath(await mkdtemp(join(tmpdir(), "flowtory-folders-")));
  temporary.push(base);
  const root = join(base, "root");
  await mkdir(root);
  return { base, root, browser: new FolderBrowser(base, JSON.stringify([root])) };
}
test("canonical directories only, bounded parent, aliases and empty folders", async () => {
  const { root, browser } = await fixture();
  await mkdir(join(root, "child"));
  await writeFile(join(root, "file"), "fixture");
  await symlink(join(root, "child"), join(root, "alias"));
  const listing = await browser.browse({});
  expect(listing.path).toBe(root);
  expect(listing.parent).toBeNull();
  expect(listing.directories.map((d) => d.name)).toEqual(["alias", "child"]);
  const child = await browser.browse({ path: join(root, "alias") });
  expect(child.path).toBe(join(root, "child"));
  expect(child.parent).toBe(root);
  expect(child.directories).toEqual([]);
});
test("rejects sibling prefixes, traversal, symlink escape, files and missing paths", async () => {
  const { base, root, browser } = await fixture();
  const outside = join(base, "root-other");
  await mkdir(outside);
  await symlink(outside, join(root, "escape"));
  await writeFile(join(root, "file"), "");
  for (const path of [outside, join(root, ".."), join(root, "escape")])
    await expect(browser.browse({ path })).rejects.toThrow("OUTSIDE_ROOT");
  for (const path of [join(root, "missing"), join(root, "file")])
    await expect(browser.browse({ path })).rejects.toThrow("UNAVAILABLE");
  expect((await browser.browse({})).directories).toEqual([]);
  for (const input of [{ path: "relative" }, { path: 1 }, { path: root, extra: true }])
    await expect(browser.browse(input)).rejects.toThrow("INVALID_PATH");
});
test("invalid explicit configuration never widens roots", async () => {
  const { root } = await fixture();
  for (const config of ["", "[]", '["relative"]', JSON.stringify([join(root, "missing")])])
    await expect(new FolderBrowser(root, config).browse({})).rejects.toThrow("CONFIGURATION");
});
test("large listings are bounded and marked truncated", async () => {
  const { root, browser } = await fixture();
  await Promise.all(Array.from({ length: 205 }, (_, i) => mkdir(join(root, String(i)))));
  const listing = await browser.browse({});
  expect(listing.directories).toHaveLength(200);
  expect(listing.truncated).toBe(true);
});

test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
  "unreadable directories fail without exposing children",
  async () => {
    const { root, browser } = await fixture();
    const locked = join(root, "locked");
    await mkdir(locked);
    await chmod(locked, 0);
    try {
      await expect(browser.browse({ path: locked })).rejects.toThrow("UNAVAILABLE");
    } finally {
      await chmod(locked, 0o700);
    }
  },
);
