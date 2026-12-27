import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
// Four deterministic preview fixtures; these are not model outputs or executed checks.
test("step Overview previews match light and dark layouts, filter, sort and open full content", async ({
  page,
}, testInfo) => {
  const runId = "run-step-artifacts-fixture",
    flow = defaults.flows[0];
  const contents: Record<string, Buffer> = {
    md: Buffer.from(
      "## Retry path\n\nRetries reuse the idempotency key captured before the first charge, so a retried request returns the original authorisation.\n\n- `charge.retry.ts` — key stored before capture",
    ),
    script: Buffer.from(
      [
        "set -euo pipefail",
        'ft exec --dir "$FT_WORKTREE" \\',
        "  pnpm test charge.retry --reporter=json",
        ...Array.from({ length: 11 }, (_, i) => `# recorded line ${i + 4}`),
      ].join("\n"),
    ),
    command: Buffer.from(
      JSON.stringify({
        argv: ["pnpm", "test", "charge.idempotency"],
        code: 0,
        stdout: "8 passed · 12.4s",
        stderr: "",
      }),
    ),
    asset: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMIaHD4DwAERAIQK2gqqQAAAABJRU5ErkJggg==",
      "base64",
    ),
  };
  const names = {
    md: "diagnosis.md",
    script: "attach-evidence.sh",
    command: "command.json",
    asset: "auth-retry.png",
  };
  const artifacts = Object.entries(contents).map(([key, bytes], i) => ({
    id: `artifact-${key}`,
    relativePath: names[key as keyof typeof names],
    kind: key === "md" ? "report" : key === "asset" ? "screenshot" : key,
    attemptId: "attempt-05",
    createdAt: `2026-11-23T04:${58 - i}:00Z`,
    digest: createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
  }));
  const detail = {
    record: {
      id: runId,
      task: "Fix double charge on payment retry\n\n## Full task details\n\nPreserve the recorded idempotency key.",
      status: "completed",
      outcome: "review",
      startedAt: "2026-11-23T04:42:00Z",
      endedAt: "2026-11-23T05:00:30Z",
    },
    input: { userId: "Yan Li" },
    status: "completed",
    executionStatus: "completed",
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
    attempts: flow.steps.slice(0, 5).map((step: { id: string }, i: number) => {
      const offsets = [
        [0, 44],
        [53, 281],
        [281, 435],
        [448, 645],
        [647, 1080],
        [1080, 1098],
        [1098, 1110],
      ][i];
      return {
        id: `attempt-${step.id}`,
        stepId: step.id,
        attemptNo: 1,
        status: "succeeded",
        startedAt: new Date(Date.parse("2026-11-23T04:42:00Z") + offsets[0] * 1000).toISOString(),
        endedAt: new Date(Date.parse("2026-11-23T04:42:00Z") + offsets[1] * 1000).toISOString(),
      };
    }),
    artifacts,
    events: [
      ...["AC01", "AC02", "AC03"].map((criterionId, i) => ({
        seq: 8 + i,
        type: "check.started",
        step: "05",
        at: "2026-11-23T04:53:00Z",
        message: criterionId,
      })),
      {
        seq: 1,
        type: "approval.requested",
        step: "03",
        at: "2026-11-23T04:47:23Z",
        message: "Plan gate",
        payload: { approvalId: "approval-plan" },
      },
      {
        seq: 2,
        type: "approval.approved",
        step: "03",
        at: "2026-11-23T04:49:15Z",
        message: "Approved",
      },
      ...["04:53:00", "04:54:00", "04:55:00", "04:56:00"].map((at, i) => ({
        seq: i + 3,
        type: "command.completed",
        step: "05",
        at: `2026-11-23T${at}Z`,
        message: "Recorded fixture command",
      })),
      {
        seq: 7,
        type: "worktree.changed",
        step: "05",
        at: "2026-11-23T04:57:00Z",
        message: "Recorded fixture edit",
      },
    ].map((event) => ({ ...event, attemptId: `attempt-${event.step}` })),
    approvals: ["03", "05"].map((stepId) => ({
      id: `approval-${stepId}`,
      stepId,
      attemptId: `attempt-${stepId}`,
      status: "approved",
      decisionAt: stepId === "03" ? "2026-11-23T04:49:15Z" : "2026-11-23T04:52:47Z",
    })),
    criteria: [
      {
        id: "AC01",
        description: "Retry produces a single charge",
        command: ["pnpm", "test", "charge.retry"],
      },
      {
        id: "AC02",
        description: "Idempotency key survives retry",
        command: ["pnpm", "test", "charge.idempotency"],
      },
      {
        id: "AC03",
        description: "Checkout remains responsive",
        command: ["pnpm", "test", "checkout"],
      },
    ],
    checks: [],
    stepOutputs: [
      {
        id: "05",
        text: "Ran approved commands in a fresh checkout and attached the recorded results. The retry suite passed; the idempotency evidence predates the edit.",
      },
    ],
    operations: [],
    freshness: "stale",
    verification: {
      evidence: [{ id: "evidence-1", criterionId: "AC02", artifactRefs: ["artifact-command"] }],
      assessments: [{ criterionId: "AC02", outcome: "review" }],
    },
    baseCommit: null,
    plan: null,
    pendingStep: null,
    riskTriggers: [],
  };
  await page.route(`**/api/runs/${runId}`, (route) => route.fulfill({ json: detail }));
  await page.route(`**/api/v1/runs/${runId}/artifacts/*`, (route) => {
    const key = route.request().url().split("/").at(-1)!.replace("artifact-", "");
    return route.fulfill({
      contentType: key === "asset" ? "image/png" : "text/plain",
      body: contents[key],
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/runs/${runId}`);
  await page.locator('[data-timeline-step="05"]').click();
  const timeline = page.getByTestId("run-timeline");
  const layout = page.locator("[data-inspected=true]");
  const inspector = page.getByRole("region", { name: "Step inspector", exact: true }),
    cards = inspector.locator("[data-artifact-type]");
  await expect(cards).toHaveCount(4);
  await expect(inspector.getByRole("button", { name: "Overview", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(inspector.getByRole("button", { name: /^Artifacts(?: \d+)?$/ })).toHaveCount(0);

  await expect(timeline.getByRole("heading", { name: "Run process", exact: true })).toBeVisible();
  await expect(timeline.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "71");
  await expect(
    timeline.getByText("5 of 7 steps · 2 of 2 gates approved", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("run-identity").getByRole("heading")).toHaveCSS(
    "font-size",
    "13px",
  );
  await expect(page.getByTestId("run-identity-meta")).toContainText(
    "run #STEP-ART · bugfix v1.4 · started",
  );
  await expect(page.getByTestId("run-identity-meta")).toContainText("Yan Li");
  await expect(page.locator('[data-timeline-step="05"]')).toContainText(
    "verifier · 4 cmds · 1 md · 1 sh · 1 png",
  );
  expect(Math.round((await page.locator('[data-timeline-step="05"]').boundingBox())!.height)).toBe(
    54,
  );
  await page.getByRole("button", { name: "view task →", exact: true }).click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Full task details" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inspector).toBeVisible();

  expect(Math.round((await timeline.boundingBox())!.width)).toBe(676);
  expect(Math.round((await inspector.boundingBox())!.width)).toBe(460);
  expect(Math.round((await timeline.boundingBox())!.height)).toBe(504);
  expect(Math.round((await inspector.boundingBox())!.height)).toBe(808);
  expect(
    Math.round((await page.locator('[class~="group/run-acceptance"]').boundingBox())!.width),
  ).toBe(676);
  const acceptance = page.locator('[class~="group/run-acceptance"]');
  const conditions = acceptance.locator('[class~="group/workspace-condition"]');
  const observations = acceptance.locator("details");
  await expect(conditions).toHaveCount(detail.criteria.length);
  await expect(observations).toHaveCount(detail.criteria.length);
  // Observation controls and wrapped evidence make the panel content-sized.
  // Verify containment and expansion rather than freezing the old pixel height.
  for (const criterion of detail.criteria)
    await expect(conditions.filter({ hasText: criterion.description })).toBeVisible();
  expect(
    await acceptance.evaluate((panel) => {
      const bounds = panel.getBoundingClientRect();
      return (
        panel.scrollWidth <= panel.clientWidth &&
        [...panel.querySelectorAll("button, summary")].every((element) => {
          if (!element.checkVisibility()) return true;
          const child = element.getBoundingClientRect();
          return child.top >= bounds.top && child.bottom <= bounds.bottom;
        })
      );
    }),
  ).toBe(true);
  const collapsedHeight = (await acceptance.boundingBox())!.height;
  await observations.first().locator("summary").click();
  await expect(acceptance.getByRole("textbox", { name: "Observation and evidence" })).toBeVisible();
  expect((await acceptance.boundingBox())!.height).toBeGreaterThan(collapsedHeight);
  await observations.first().locator("summary").click();
  await expect(acceptance.getByRole("textbox", { name: "Observation and evidence" })).toBeHidden();
  expect((await acceptance.boundingBox())!.height).toBeCloseTo(collapsedHeight, 0);
  expect(Math.round((await layout.boundingBox())!.x)).toBe(268);
  await expect(timeline.locator("[data-timeline-wait]")).toHaveCount(1);
  await expect(timeline.locator("[data-timeline-edit]")).toHaveCount(1);
  const idle = timeline.locator('[data-timeline-step="01"] [data-timeline-bar]');
  await expect(idle).toBeVisible();
  await expect(timeline.getByText("1 step over its contract", { exact: true })).toBeVisible();
  expect(
    await idle.evaluate((el) => {
      const swatch = document.createElement("span");
      swatch.style.color = "var(--bar-idle)";
      el.append(swatch);
      const color = getComputedStyle(swatch).color;
      swatch.remove();
      return getComputedStyle(el).backgroundColor === color;
    }),
  ).toBe(true);

  await expect(inspector.getByText("bash · 14 lines", { exact: true })).toBeVisible();
  await expect(inspector.getByText("PNG · 1 × 1", { exact: false })).toBeVisible();
  expect(Math.round((await cards.first().boundingBox())!.width)).toBe(432);
  for (const [type, height] of [
    ["markdown", 110],
    ["script", 119],
    ["command", 119],
    ["asset", 80],
  ] as const)
    expect(
      Math.round((await inspector.locator(`[data-artifact-type="${type}"]`).boundingBox())!.height),
    ).toBe(height);
  const parallel = timeline.getByTestId("parallel-conditions");
  const toggle = parallel.getByRole("button", { name: /Acceptance conditions/ });
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    const frame = (await timeline.boundingBox())!;
    const band = (await parallel.boundingBox())!;
    expect(band.x - frame.x).toBeGreaterThanOrEqual(1);
    expect(frame.x + frame.width - band.x - band.width).toBeGreaterThanOrEqual(1);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(parallel.getByRole("button", { name: /AC01/ })).toBeVisible();
    expect(await parallel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await parallel.screenshot({ path: testInfo.outputPath(`parallel-conditions-${theme}.png`) });
    await toggle.click();
  }
  await setTheme(page, "light");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath("timeline-layout-light.png"),
    animations: "disabled",
  });
  await inspector.screenshot({
    path: testInfo.outputPath("20-artifacts-light.png"),
    animations: "disabled",
  });
  await setTheme(page, "dark");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath("timeline-layout-dark.png"),
    animations: "disabled",
  });
  await inspector.screenshot({
    path: testInfo.outputPath("20-artifacts-dark.png"),
    animations: "disabled",
  });
  await inspector.getByRole("button", { name: "Filter artifacts" }).click();
  await inspector
    .getByRole("group", { name: "Filter artifacts" })
    .getByRole("button", { name: "SCRIPTS" })
    .click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute("data-artifact-type", "script");
  await inspector.getByRole("button", { name: "Open script →" }).click();
  await expect(page).toHaveURL(/artifacts\/artifact-script$/);
  await expect(page.getByTestId("artifact-document")).toContainText("recorded line 14");
  await page.goto(`/runs/${runId}`);
  await page.locator('[data-timeline-step="05"]').click();
  await inspector.getByRole("button", { name: "newest first" }).click();
  await expect(cards.first()).toHaveAttribute("data-artifact-type", "asset");
  await inspector.getByRole("button", { name: "Preview", exact: true }).last().click();
  await expect(page).toHaveURL(/artifacts\/artifact-asset$/);
  await expect(
    page.getByTestId("artifact-document").getByRole("img", { name: "auth-retry.png" }),
  ).toHaveJSProperty("naturalWidth", 1);
  await page.unroute(`**/api/runs/${runId}`);
  await page.route(`**/api/runs/${runId}`, (route) =>
    route.fulfill({
      json: {
        ...detail,
        status: "awaiting_approval",
        record: { ...detail.record, status: "awaiting_approval" },
        pendingStep: { id: "03", title: "Propose fix plan" },
      },
    }),
  );
  await page.goto(`/runs/${runId}`);
  await expect(timeline).toBeVisible();
  await page.locator('[data-timeline-step="05"]').click();
  expect(Math.round((await inspector.boundingBox())!.width)).toBe(460);
  expect(Math.round((await timeline.boundingBox())!.width)).toBe(676);
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(timeline).toBeVisible();
});
