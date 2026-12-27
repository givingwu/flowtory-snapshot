export type DiffLine = {
  kind: "context" | "add" | "delete" | "note";
  text: string;
  old: number | null;
  new: number | null;
};
export type DiffHunk = {
  header: string;
  oldStart: number;
  newStart: number;
  oldCount: number;
  newCount: number;
  lines: DiffLine[];
};
export type DiffFile = {
  id: string;
  path: string;
  oldPath: string;
  newPath: string;
  metadata: string[];
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
  binary: boolean;
  renamed: boolean;
  raw: string;
};
function pathName(value: string, stripPrefix = true) {
  let path = value.split("\t")[0];
  if (path.startsWith('"') && path.endsWith('"')) {
    const bytes: number[] = [];
    const inside = path.slice(1, -1);
    for (let i = 0; i < inside.length; ) {
      if (inside[i] === "\\") {
        const octal = inside.slice(i + 1).match(/^[0-7]{1,3}/)?.[0];
        if (octal) {
          bytes.push(Number.parseInt(octal, 8));
          i += octal.length + 1;
          continue;
        }
        const next = inside[++i];
        bytes.push(
          ...new TextEncoder().encode(
            ({ t: "\t", n: "\n", r: "\r" } as Record<string, string>)[next] || next || "\\",
          ),
        );
        i++;
        continue;
      }
      const point = String.fromCodePoint(inside.codePointAt(i)!);
      bytes.push(...new TextEncoder().encode(point));
      i += point.length;
    }
    path = new TextDecoder().decode(new Uint8Array(bytes));
  }
  return stripPrefix ? path.replace(/^[ab]\//, "") : path;
}
export function parseDiff(text: string): DiffFile[] {
  const source = text.split("\n");
  const files: (DiffFile & { start: number; git: boolean })[] = [];
  let file: (typeof files)[number] | undefined,
    hunk: DiffHunk | undefined,
    old = 0,
    next = 0;
  function create(index: number, git: boolean) {
    file = {
      id: `file-${index}`,
      path: "",
      oldPath: "",
      newPath: "",
      metadata: [],
      hunks: [],
      additions: 0,
      deletions: 0,
      binary: false,
      renamed: false,
      raw: "",
      start: index,
      git,
    };
    files.push(file);
    hunk = undefined;
    return file;
  }
  for (let i = 0; i < source.length; i++) {
    const line = source[i].replace(/\r$/, "");
    if (line.startsWith("diff --git ")) {
      const item = create(i, true);
      const paths = line.slice(11).match(/"(?:\\.|[^"\\])*"|\S+/g);
      if (paths?.length === 2) {
        item.oldPath = pathName(paths[0]);
        item.newPath = pathName(paths[1]);
        item.path = item.newPath;
      }
      item.metadata.push(line);
      continue;
    }
    if (
      line.startsWith("--- ") &&
      (!file ||
        (!file.git &&
          hunk &&
          hunk.lines.filter((l) => l.old !== null).length >= hunk.oldCount &&
          hunk.lines.filter((l) => l.new !== null).length >= hunk.newCount))
    )
      create(i, false);
    if (!file) continue;
    const match = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (match) {
      hunk = {
        header: line,
        oldStart: Number(match[1]),
        oldCount: match[2] === undefined ? 1 : Number(match[2]),
        newStart: Number(match[3]),
        newCount: match[4] === undefined ? 1 : Number(match[4]),
        lines: [],
      };
      file.hunks.push(hunk);
      old = hunk.oldStart;
      next = hunk.newStart;
      continue;
    }
    if (hunk && /^[ +\-\\]/.test(line)) {
      if (line[0] === "\\") {
        hunk.lines.push({ kind: "note", text: line, old: null, new: null });
        continue;
      }
      const kind = line[0] === "+" ? "add" : line[0] === "-" ? "delete" : "context";
      hunk.lines.push({
        kind,
        text: line.slice(1),
        old: kind === "add" ? null : old++,
        new: kind === "delete" ? null : next++,
      });
      if (kind === "add") file.additions++;
      if (kind === "delete") file.deletions++;
      continue;
    }
    if (line.startsWith("--- ")) file.oldPath = pathName(line.slice(4));
    if (line.startsWith("+++ ")) file.newPath = pathName(line.slice(4));
    if (line.startsWith("rename from ")) {
      file.oldPath = pathName(line.slice(12), false);
      file.renamed = true;
    }
    if (line.startsWith("rename to ")) {
      file.newPath = pathName(line.slice(10), false);
      file.renamed = true;
    }
    if (line.startsWith("Binary files ") || line === "GIT binary patch") file.binary = true;
    if (line) file.metadata.push(line);
  }
  return files.map((item, index) => {
    const end = files[index + 1]?.start ?? source.length;
    const { start, git: _git, ...result } = item;
    result.raw = source.slice(start, end).join("\n") + (end < source.length ? "\n" : "");
    result.path =
      (result.newPath && result.newPath !== "/dev/null" ? result.newPath : result.oldPath) || "—";
    return result;
  });
}
export function splitDiffLines(
  lines: DiffLine[],
): { old: DiffLine | null; new: DiffLine | null }[] {
  const rows: ReturnType<typeof splitDiffLines> = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (line.kind === "context" || line.kind === "note") {
      rows.push({ old: line, new: line });
      i++;
      continue;
    }
    const removed: DiffLine[] = [],
      added: DiffLine[] = [];
    while (i < lines.length && ["delete", "add"].includes(lines[i].kind)) {
      (lines[i].kind === "delete" ? removed : added).push(lines[i++]);
    }
    for (let j = 0; j < Math.max(removed.length, added.length); j++)
      rows.push({ old: removed[j] || null, new: added[j] || null });
  }
  return rows;
}
