import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import "@/i18n";
import { bugfix } from "@/lib/workflow-model";
import { Timeline } from "@/routes/runs/[id]/_components/timeline";
import type { RunDetail } from "@/types";

it("renders a recorded detour and a distinct unselected repeated attempt", () => {
  const attempt = {
    stepId: "05",
    status: "succeeded",
    startedAt: "2026-11-28T01:00:00Z",
    endedAt: "2026-11-28T01:04:00Z",
  };
  const detail = {
    status: "completed",
    record: { startedAt: attempt.startedAt, endedAt: "2026-11-28T01:10:00Z" },
    attempts: [
      { ...attempt, id: "first" },
      { ...attempt, id: "second" },
    ],
    events: [
      {
        type: "detour.completed",
        at: attempt.endedAt,
        step: "04",
        payload: {
          number: 1,
          cap: 2,
          reentryStepId: "04",
          reason: "retryable verify failure",
          durationMs: 240000,
        },
      },
    ],
    approvals: [],
    artifacts: [],
    criteria: [],
  } as unknown as RunDetail;
  render(<Timeline flow={bugfix} detail={detail} selectedId="05" onStep={() => {}} />);
  expect(screen.getByText(/detour 1 of 2 — retryable verify failure/)).toBeVisible();
  const repeated = screen.getByText("05b").closest("button")!;
  expect(repeated).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("+4 min")).toBeVisible();
});
