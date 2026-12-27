import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { scanSkills } from "../../server/application/skill-scan.mts";

it("scans bounded private declarations without following symlinks or altering files", async () => {
  const root = await mkdtemp(join(tmpdir(), "flowtory-skill-scan-"));
  try {
    const folder = join(root, "skills");
    await mkdir(join(folder, "review"), { recursive: true });
    const source =
      "---\nname: code-review\ndescription: Review selected changes\n---\nReview the diff.\n\nKeep assertions intact.\n";
    await writeFile(join(folder, "review", "SKILL.md"), source);
    await mkdir(join(folder, "oversized"));
    await writeFile(join(folder, "oversized", "SKILL.md"), "x".repeat(256_001));
    await mkdir(join(root, "outside"));
    await writeFile(join(root, "outside", "SKILL.md"), "# Must not follow");
    await symlink(join(root, "outside"), join(folder, "linked"));
    const result = await scanSkills({}, [folder, join(root, "missing")]);
    expect(result.skills).toHaveLength(1);
    expect(result.skills[0].skill).toMatchObject({
      name: "code-review",
      description: "Review selected changes",
      sourcePath: join(folder, "review", "SKILL.md"),
      execution: { kind: "instructions", text: "Review the diff.\n\nKeep assertions intact." },
    });
    expect(result.folders.map((folder) => folder.status)).toEqual(["scanned", "missing"]);
    expect(await readFile(join(folder, "review", "SKILL.md"), "utf8")).toBe(source);
    expect((await scanSkills({ path: folder }, [])).skills).toHaveLength(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
