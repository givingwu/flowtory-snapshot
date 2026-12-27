import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
// Deterministic UI stream fixture, not a model execution.
test("step log states match the design and pause only the displayed stream", async ({
  page,
}, testInfo) => {
  const flow = defaults.flows[0],
    runId = "run-log-design-fixture";
  let running = false,
    extra = 0;
  let start = "2026-11-23T04:52:47Z";
  const event = (type: string, message: string, seconds: number, payload = {}) => ({
    type,
    message,
    step: "05",
    at: new Date(Date.parse(start) + seconds * 1000).toISOString(),
    payload,
  });
  const base = () => [
    event("step.started", "verifier", 0),
    event("skill.invoked", "Verify acceptance", 1),
    event(
      "agent.message",
      "## Verification plan\n\nRun approved checks in the frozen checkout.",
      2,
    ),
    event("tool.called", "read package.json", 3, {
      name: "read_file",
      args: { path: "package.json" },
      result: "package metadata",
      durationMs: 1300,
    }),
    event("tool.called", "pnpm test charge.retry", 10, {
      name: "exec",
      args: ["pnpm", "test", "charge.retry"],
      result: "42 tests passed · exit 0",
      durationMs: 12400,
    }),
    event("agent.message", "Retry suite passed.", 23),
    event("skill.invoked", "Attach evidence to AC01", 24),
    event("evidence.stale", "Idempotency evidence predates the edit", 25, {
      path: "charge.idempotency.ts",
      evidenceAt: "12:55:00",
      editedAt: "12:57:00",
    }),
    event("command.failed", "Optional integration service unavailable", 26, {
      args: ["pnpm", "test:integration"],
      result: "connection refused",
      code: 1,
    }),
    event("agent.message", "Review required for stale evidence.", 27),
  ];
  const events = () => [
    ...base(),
    ...Array.from({ length: extra }, (_, i) =>
      event("tool.called", `new recorded event ${i + 1}`, 28 + i, {
        args: ["read", "fixture"],
        result: "read-only",
      }),
    ),
    ...(running ? [] : [event("step.completed", "Review", 433)]),
  ];
  const detail = () => ({
    record: {
      id: runId,
      task: "Verify recorded payment retry evidence",
      status: running ? "running" : "completed",
      outcome: "review",
      startedAt: start,
      endedAt: running ? undefined : "2026-11-23T05:00:00Z",
    },
    status: running ? "running" : "completed",
    executionStatus: running ? "running" : "completed",
    revision: 1,
    workflow: {
      name: flow.name,
      steps: flow.steps.map((step: { id: string; name: string; agentId: string }) => ({
        id: step.id,
        title: step.name,
        role: step.agentId,
      })),
      studioSnapshot: { workflow: flow, agents: defaults.agents },
    },
    attempts: [
      {
        id: "attempt-05",
        stepId: "05",
        attemptNo: 1,
        status: running ? "running" : "succeeded",
        startedAt: start,
        endedAt: running ? null : "2026-11-23T05:00:00Z",
      },
    ],
    artifacts: [],
    events: events(),
    approvals: [],
    criteria: [],
    checks: [],
    stepOutputs: [],
    operations: [],
    freshness: "current",
    verification: null,
    baseCommit: null,
    plan: null,
    pendingStep: null,
    riskTriggers: [],
  });
  await page.route(`**/api/runs/${runId}`, (route) => route.fulfill({ json: detail() }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/runs/${runId}`);
  await page.locator('[data-timeline-step="05"]').click();
  const inspector = page.getByRole("region", { name: "Step inspector", exact: true });
  await inspector.getByRole("button", { name: /^Logs/ }).click();
  const stream = inspector.getByTestId("log-stream");
  await setTheme(page, "light");
  await stream.getByTitle("exec · pnpm test charge.retry").click();
  await expect(stream.getByText("42 tests passed · exit 0", { exact: true })).toBeVisible();
  expect(Math.round((await stream.getByTestId("log-toolbar").boundingBox())!.height)).toBe(34);
  expect(
    Math.round((await stream.getByTitle("exec · pnpm test charge.retry").boundingBox())!.height),
  ).toBe(24);
  await inspector.screenshot({
    path: testInfo.outputPath("23-completed-light.png"),
    animations: "disabled",
  });
  await setTheme(page, "dark");
  await inspector.screenshot({
    path: testInfo.outputPath("23-completed-dark.png"),
    animations: "disabled",
  });
  await stream.getByRole("button", { name: /^Warn/ }).click();
  await expect(stream.getByTitle("Optional integration service unavailable")).toBeVisible();
  await expect(stream.locator('[data-log-kind="TOOL"]')).toHaveCount(0);
  await expect(stream.getByText("charge.idempotency.ts", { exact: false }).first()).toBeVisible();
  await inspector.screenshot({
    path: testInfo.outputPath("23-warn-dark.png"),
    animations: "disabled",
  });
  await stream.getByRole("button", { name: "RAW" }).click();
  const raw = await stream.getByTestId("log-raw-record").allTextContents();
  expect(raw.map((line) => JSON.parse(line).type)).toEqual(["evidence.stale", "command.failed"]);
  const downloadPromise = page.waitForEvent("download");
  await inspector.getByRole("button", { name: "Download logs" }).click();
  const file = await downloadPromise;
  const downloaded = readFileSync((await file.path())!, "utf8")
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(downloaded).toEqual(events());
  await inspector.screenshot({
    path: testInfo.outputPath("23-raw-dark.png"),
    animations: "disabled",
  });
  running = true;
  start = new Date(Date.now() - 134000).toISOString();
  await page.reload();
  await page.locator('[data-timeline-step="05"]').click();
  await inspector.getByRole("button", { name: /^Logs/ }).click();
  await expect(stream.getByRole("button", { name: "FOLLOW" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await inspector.getByRole("button", { name: "Pause", exact: true }).click();
  extra = 1;
  await expect(stream.getByText("Paused · 1 new events", { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await expect(stream.getByTitle("new recorded event 1")).toHaveCount(0);
  await inspector.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(stream.getByTitle("new recorded event 1")).toBeVisible();
  await expect(stream.getByText("LIVE", { exact: true })).toBeVisible();
  await inspector.screenshot({
    path: testInfo.outputPath("23-running-dark.png"),
    animations: "disabled",
  });
  await setTheme(page, "light");
  await page.evaluate(() => window.scrollTo(0, 0));
  await inspector.screenshot({
    path: testInfo.outputPath("23-running-light.png"),
    animations: "disabled",
  });
  extra = 70;
  await expect(stream.getByTitle("new recorded event 70")).toBeVisible({ timeout: 10000 });
  const viewport = stream.getByTestId("log-viewport");
  await viewport.evaluate((element) => {
    element.scrollTop = 0;
    element.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
  await expect(stream.getByRole("button", { name: "FOLLOW" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  extra = 71;
  await expect(stream.getByRole("button", { name: /^All/ })).toContainText("81", {
    timeout: 10000,
  });
  expect(await viewport.evaluate((element) => element.scrollTop)).toBe(0);
  await stream.getByRole("button", { name: /Jump to latest/ }).click();
  await expect(stream.getByTitle("new recorded event 71")).toBeVisible();
  await expect(stream.getByRole("button", { name: "FOLLOW" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
