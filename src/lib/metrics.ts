import type { AnnotationDef } from "@/shared/annotations.mts";
export interface MetricRun {
  id: string;
  verdict: string;
  endedAt?: string | null;
  executed?: boolean;
  humanMinutes?: number | null;
  annotations?: AnnotationDef | null;
  provenance?: { copyId: string } | null;
}
/** All three metrics use the same visible scope. Operator declarations are never presented as verified identity. */
export function summarizeRuns(runs: MetricRun[]) {
  const completed = runs.filter((r) => r.endedAt && r.executed),
    passed = completed.filter((r) => r.verdict === "pass"),
    missingHumanTime = completed.filter(
      (r) => r.humanMinutes === null || r.humanMinutes === undefined,
    ).length,
    totalHumanMinutes = missingHumanTime
      ? null
      : completed.reduce((total, r) => total + (r.humanMinutes || 0), 0);
  const copies = new Map<string, MetricRun[]>();
  for (const run of completed) {
    const reuse = run.annotations?.reuse;
    if (!reuse?.externalTeam || !run.provenance) continue;
    const key = JSON.stringify([reuse.teamId, run.provenance.copyId]);
    copies.set(key, [...(copies.get(key) || []), run]);
  }
  const teams = new Set<string>();
  for (const copyRuns of copies.values()) {
    const first = copyRuns
      .filter((r) => r.verdict === "pass")
      .sort((a, b) => Date.parse(a.endedAt!) - Date.parse(b.endedAt!))[0];
    if (first?.annotations?.reuse?.authorAssistance !== "none") continue;
    if (
      copyRuns.some(
        (r) =>
          Date.parse(r.endedAt!) <= Date.parse(first.endedAt!) &&
          r.annotations?.reuse?.authorAssistance === "used",
      )
    )
      continue;
    teams.add(first.annotations.reuse.teamId);
  }
  return {
    completed: completed.length,
    passed: passed.length,
    passRate: completed.length ? passed.length / completed.length : null,
    missingHumanTime,
    totalHumanMinutes,
    humanMinutesPerPass:
      passed.length && totalHumanMinutes !== null ? totalHumanMinutes / passed.length : null,
    independentTeams: teams.size,
  };
}
