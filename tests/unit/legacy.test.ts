import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { importLegacy, listLegacy } from "../../server/application/legacy.mts";
import { Storage } from "../../server/storage/store.mts";

it("imports ended legacy records without ID collisions, source changes, or invented validity", () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-legacy-audit-"));
  const storage = new Storage(join(root, "data"));
  try {
    const source = join(root, "records");
    mkdirSync(source);
    for (const id of ["a", "b", "active", "bad"]) mkdirSync(join(source, id));
    const original = JSON.stringify({
      schemaVersion: 1,
      record: {
        id: "same-original-id",
        endedAt: "2025-01-01",
        verdict: "pass",
        logs: ["old/log.jsonl"],
      },
    });
    for (const id of ["a", "b"]) writeFileSync(join(source, id, "record.json"), original);
    writeFileSync(
      join(source, "active/record.json"),
      JSON.stringify({ status: "running", record: { id: "active", endedAt: null } }),
    );
    writeFileSync(join(source, "bad/record.json"), "invalid JSON");
    const result = importLegacy(storage, source);
    expect(result.imported).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    const records = listLegacy(storage);
    expect(records).toHaveLength(2);
    expect(new Set(records.map((r) => r.id)).size).toBe(2);
    expect(records[0]).toMatchObject({
      originalId: "same-original-id",
      historicalOutcome: "pass",
      currentOutcome: "review",
      freshness: "unknown",
      readOnly: true,
      sourceSchema: 1,
    });
    expect(readFileSync(join(source, "a/record.json"), "utf8")).toBe(original);
    expect(importLegacy(storage, source).imported).toHaveLength(0);
    expect(storage.list()).toHaveLength(0);
  } finally {
    storage.close();
    rmSync(root, { recursive: true, force: true });
  }
});
