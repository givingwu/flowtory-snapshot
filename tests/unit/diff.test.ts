import { expect, it } from "vitest";
import { artifactType } from "@/lib/artifacts";
import { parseDiff, splitDiffLines } from "@/lib/diff";
import type { Artifact } from "@/shared/contracts.mts";

it("parses real unified line numbers and stats without counting file headers as additions", () => {
  const [file] = parseDiff(
    "diff --git a/a.txt b/a.txt\nindex 123..456 100644\n--- a/a.txt\n+++ b/a.txt\n@@ -10,3 +10,4 @@ title\n same\n-old\n+new\n+extra\n tail\n",
  );
  expect(file.path).toBe("a.txt");
  expect([file.additions, file.deletions]).toEqual([2, 1]);
  expect(file.hunks[0].lines.map((l) => [l.kind, l.old, l.new])).toEqual([
    ["context", 10, 10],
    ["delete", 11, null],
    ["add", null, 11],
    ["add", null, 12],
    ["context", 12, 13],
  ]);
  const split = splitDiffLines(file.hunks[0].lines);
  expect(split[1].old?.text).toBe("old");
  expect(split[1].new?.text).toBe("new");
  expect(split[2].old).toBeNull();
  expect(split[2].new?.text).toBe("extra");
});
it("handles new files, deletion, rename-only and binary metadata without fabricated text", () => {
  const files = parseDiff(
    "diff --git a/new.txt b/new.txt\nnew file mode 100644\n--- /dev/null\n+++ b/new.txt\n@@ -0,0 +1 @@\n+new\n\\ No newline at end of file\ndiff --git a/old.txt b/old.txt\ndeleted file mode 100644\n--- a/old.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\ndiff --git a/a/name b/a/renamed\nsimilarity index 100%\nrename from a/name\nrename to a/renamed\ndiff --git a/image.png b/image.png\nBinary files a/image.png and b/image.png differ\n",
  );
  expect(files).toHaveLength(4);
  expect(files[0].hunks[0].lines[0]).toMatchObject({ old: null, new: 1 });
  expect(files[0].hunks[0].lines[1].kind).toBe("note");
  expect(files[1].path).toBe("old.txt");
  expect(files[2]).toMatchObject({ renamed: true, oldPath: "a/name", newPath: "a/renamed" });
  expect(files[3]).toMatchObject({ binary: true, additions: 0, deletions: 0, hunks: [] });
});
it("decodes Git quoted Unicode paths, preserves CRLF raw patch and accepts plain unified files", () => {
  const text =
    'diff --git "a/\\344\\270\\255.txt" "b/\\344\\270\\255.txt"\r\n--- "a/\\344\\270\\255.txt"\r\n+++ "b/\\344\\270\\255.txt"\r\n@@ -1 +1 @@\r\n-old\r\n+new\r\n';
  expect(parseDiff(text)[0].path).toBe("中.txt");
  expect(parseDiff(text)[0].raw).toBe(text);
  expect(
    parseDiff("--- a/a\n+++ b/a\n@@ -1 +1 @@\n-a\n+b\n--- a/c\n+++ b/c\n@@ -1 +1 @@\n-c\n+d\n"),
  ).toHaveLength(2);
  expect(parseDiff("plain unstructured output")).toEqual([]);
  expect(artifactType({ relativePath: "diff.patch", kind: "artifact" } as Artifact)).toBe("diff");
});
