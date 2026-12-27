import { expect, it } from "vitest";
import { projectStatus } from "@/lib/project-status";
import type { RunRow } from "@/lib/run-types";

const run = (values: Partial<RunRow> = {}): RunRow => ({
  id: "r",
  task: "fixture",
  project: "p",
  state: "finished",
  verdict: "pass",
  time: "1m",
  progress: "",
  startedAt: "2026-11-23T02:00:00Z",
  endedAt: "2026-11-23T02:01:00Z",
  ...values,
});
it("uses the latest result and never lets an old failure or another project override it", () => {
  expect(
    projectStatus("p", [
      run({ startedAt: "2026-11-23T01:00:00Z", verdict: "fail" }),
      run(),
      run({ project: "other", state: "running", endedAt: null }),
    ]),
  ).toBe("pass");
  expect(projectStatus("p", [])).toBe("idle");
  expect(projectStatus("p", [run()], true)).toBe("unknown");
});
it("prioritizes approval and active runs over completed results, and preserves technical failures", () => {
  const running = run({ state: "running", endedAt: null });
  expect(projectStatus("p", [run(), running])).toBe("running");
  expect(projectStatus("p", [running, run({ state: "awaiting_approval", endedAt: null })])).toBe(
    "awaiting_approval",
  );
  expect(projectStatus("p", [run({ state: "queued", endedAt: null })])).toBe("queued");
  expect(projectStatus("p", [run({ state: "interrupted", verdict: "review" })])).toBe(
    "interrupted",
  );
});
