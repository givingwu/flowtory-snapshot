import { useEffect, useRef, useState } from "react";
import type { RunRow } from "@/lib/run-types";

/** Compare authoritative run snapshots; elapsed-time labels never count as updates. */
export function useProjectUpdates(rows: RunRow[], ready: boolean, activeProject?: string | null) {
  const previous = useRef<Map<string, string> | null>(null);
  const [unread, setUnread] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!ready) return;
    const grouped = new Map<string, string[]>();
    for (const row of rows) {
      const entries = grouped.get(row.project) ?? [];
      entries.push(JSON.stringify([row.id, row.state, row.verdict, row.endedAt]));
      grouped.set(row.project, entries);
    }
    const current = new Map([...grouped].map(([id, entries]) => [id, entries.sort().join("\n")]));
    const last = previous.current;
    previous.current = current;
    // Initial loading establishes a baseline rather than marking all historical runs unread.
    setUnread((existing) => {
      const next = new Set(existing);
      if (last)
        for (const [id, value] of current) {
          if (last.get(id) !== value) next.add(id);
        }
      if (activeProject) next.delete(activeProject);
      return next.size === existing.size && [...next].every((id) => existing.has(id))
        ? existing
        : next;
    });
  }, [rows, ready, activeProject]);
  return unread;
}
