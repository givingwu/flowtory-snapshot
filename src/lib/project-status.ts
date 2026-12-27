import type { RunRow } from "@/lib/run-types";
export type ProjectStatus =
  | "idle"
  | "unknown"
  | "awaiting_approval"
  | "running"
  | "queued"
  | "cancelling"
  | "pass"
  | "review"
  | "fail"
  | "failed"
  | "interrupted"
  | "cancelled"
  | "finished";
export function projectStatus(
  projectId: string,
  rows: RunRow[],
  unavailable = false,
): ProjectStatus {
  if (unavailable) return "unknown";
  const runs = rows
    .filter((run) => run.project === projectId)
    .toSorted(
      (a, b) => (Date.parse(b.startedAt || "") || 0) - (Date.parse(a.startedAt || "") || 0),
    );
  if (!runs.length) return "idle";
  for (const [states, status] of [
    [["awaiting_approval", "waiting"], "awaiting_approval"],
    [["running"], "running"],
    [["cancelling"], "cancelling"],
    [["queued", "starting"], "queued"],
  ] as const)
    if (runs.some((run) => !run.endedAt && (states as readonly string[]).includes(run.state)))
      return status;
  const latest = runs[0];
  if (["failed", "interrupted", "cancelled"].includes(latest.state))
    return latest.state as ProjectStatus;
  if (["pass", "review", "fail"].includes(latest.verdict)) return latest.verdict as ProjectStatus;
  return ["finished", "completed"].includes(latest.state) ? "finished" : "unknown";
}
