import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { LegacyRecord, type LegacyRecordDef } from "../../shared/legacy.mts";
import { digest } from "../domain/compiler.mts";
import type { Storage } from "../storage/store.mts";
export function listLegacy(storage: Storage): LegacyRecordDef[] {
  return (
    storage.db.prepare("SELECT value FROM settings WHERE key LIKE 'legacy:%'").all() as {
      value: string;
    }[]
  ).map((row) => {
    const old = JSON.parse(row.value);
    const record = old.value?.record || {};
    return LegacyRecord.parse({
      id: old.id || "legacy-" + digest(old.source),
      originalId: old.originalId || record.id,
      source: old.source,
      importedAt: old.importedAt || "unknown",
      sourceDigest: old.sourceDigest || "unknown",
      sourceSchema: old.sourceSchema ?? old.value?.schemaVersion ?? "unknown",
      historicalOutcome:
        old.historicalOutcome ??
        record.verdict ??
        record.outcome ??
        old.value?.outcome ??
        "unknown",
      currentOutcome: "review",
      freshness: "unknown",
      readOnly: true,
      value: old.value,
    });
  });
}
export function importLegacy(storage: Storage, folder: string) {
  const root = realpathSync(resolve(folder));
  const imported: string[] = [],
    skipped: string[] = [];
  const errors: { entry: string; error: string }[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(root, entry.name, "record.json");
    if (!existsSync(path)) continue;
    try {
      if (lstatSync(path).isSymbolicLink() || !realpathSync(path).startsWith(root + sep))
        throw Error("Legacy record must be a regular file inside the import directory");
      if (lstatSync(path).size > 2e6) throw Error("Legacy record exceeds 2 MB");
      const source = resolve(path);
      if (storage.db.prepare("SELECT source FROM imports WHERE source=?").get(source)) {
        skipped.push(entry.name);
        continue;
      }
      const raw = readFileSync(path, "utf8");
      const value = JSON.parse(raw);
      const record = value.record;
      if (
        !record ||
        typeof record.id !== "string" ||
        !record.id ||
        !record.endedAt ||
        ["running", "starting", "queued", "awaiting_approval", "cancelling"].includes(
          value.status || record.state,
        )
      ) {
        skipped.push(entry.name);
        continue;
      }
      const importedAt = new Date().toISOString(),
        id = "legacy-" + digest(source);
      const item = LegacyRecord.parse({
        id,
        originalId: record.id,
        source,
        importedAt,
        sourceDigest: digest(raw),
        sourceSchema: value.schemaVersion ?? "unknown",
        historicalOutcome: record.verdict ?? record.outcome ?? value.outcome ?? "unknown",
        currentOutcome: "review",
        freshness: "unknown",
        readOnly: true,
        value,
      });
      storage.transaction(() => {
        storage.db.prepare("INSERT INTO imports VALUES(?,?)").run(source, importedAt);
        storage.db
          .prepare("INSERT INTO settings VALUES(?,?,1)")
          .run("legacy:" + id, JSON.stringify(item));
      });
      imported.push(record.id);
    } catch (error) {
      errors.push({ entry: entry.name, error: (error as Error).message });
    }
  }
  return { imported, skipped, errors, source: root, readOnly: true };
}
