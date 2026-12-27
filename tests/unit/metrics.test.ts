import { expect, it } from "vitest";
import { type MetricRun, summarizeRuns } from "@/lib/metrics";

const run = (id: string, values: Partial<MetricRun> = {}): MetricRun => ({
  id,
  verdict: "pass",
  endedAt: "2026-11-23T00:00:00Z",
  executed: true,
  humanMinutes: 5,
  ...values,
});
it("uses all ended executed effort, including failures, with Pass as the shared denominator", () => {
  const result = summarizeRuns([
    run("pass"),
    run("fail", { verdict: "fail", humanMinutes: 10 }),
    run("cancelled", { verdict: "cancelled", humanMinutes: 3 }),
    run("active", { endedAt: null, humanMinutes: 100 }),
    run("before-start", { executed: false, humanMinutes: 100 }),
  ]);
  expect(result.completed).toBe(3);
  expect(result.passed).toBe(1);
  expect(result.passRate).toBeCloseTo(1 / 3);
  expect(result.humanMinutesPerPass).toBe(18);
});
it("does not turn unknown effort or a zero Pass cohort into a fabricated zero", () => {
  expect(summarizeRuns([run("unknown", { humanMinutes: null })]).humanMinutesPerPass).toBeNull();
  expect(summarizeRuns([run("failed", { verdict: "fail" })]).humanMinutesPerPass).toBeNull();
  expect(summarizeRuns([]).passRate).toBeNull();
});
it("counts only declared independent teams with copy provenance and no prior author help", () => {
  const declaration = {
    humanMinutes: 5,
    reuse: { teamId: "external", externalTeam: true, authorAssistance: "none" as const },
    declaredBy: "receiver",
    declaredAt: "2026-11-23T00:00:00Z",
  };
  const copied = run("copy", { annotations: declaration, provenance: { copyId: "copy-1" } });
  expect(
    summarizeRuns([
      copied,
      run("again", { annotations: declaration, provenance: { copyId: "copy-1" } }),
    ]).independentTeams,
  ).toBe(1);
  expect(
    summarizeRuns([run("without-origin", { annotations: declaration })]).independentTeams,
  ).toBe(0);
  expect(
    summarizeRuns([
      run("helped", {
        verdict: "review",
        endedAt: "2026-11-22T00:00:00Z",
        annotations: { ...declaration, reuse: { ...declaration.reuse, authorAssistance: "used" } },
        provenance: { copyId: "copy-1" },
      }),
      copied,
    ]).independentTeams,
  ).toBe(0);
});
