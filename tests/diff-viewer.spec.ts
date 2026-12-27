import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
// Deterministic renderer fixture: this is not a model run or execution evidence.
test("diff design fixture renders files, line numbers and both layouts", async ({
  page,
}, testInfo) => {
  const runId = "run-artifact-design-fixture",
    flow = defaults.flows[0],
    start = "2026-11-23T04:42:00Z",
    end = "2026-11-23T05:00:00Z";
  const md =
    "# Diagnosis — double charge on retry\n\nRetrying a timed-out payment can create a second authorisation before the idempotency key is persisted.\n\n## What happens today\n\n1. The client retries after a slow provider response.\n2. The provider sees a new charge.\n3. Persist the key before the call.\n\n## Proposed fix\n\n```ts\nconst key = idempotencyKey(input);\nawait locks.acquire(key);\nreturn chargeOnce(key);\n```\n\n| Scenario | Before | After |\n| --- | --- | --- |\n| First request | 1 authorisation | 1 authorisation |\n| Client retries | 2 authorisations | 1 authorisation |\n\n> Design implication\n>\n> Keep the recorded evidence separate from inferred conclusions.\n\n## Related artifacts\n\nRecorded command output and the read-only script are listed in the artifact index.";
  const contents: Record<string, string> = {
    diff: "diff --git a/README.md b/README.md\nindex 123..456 100644\n--- a/README.md\n+++ b/README.md\n@@ -1,2 +1,3 @@\n # Readme\n-old text\n+new text\n+extra text\ndiff --git a/src/theme.css b/src/theme.css\n--- a/src/theme.css\n+++ b/src/theme.css\n@@ -1 +1 @@\n-red\n+green\n",
    diagnosis: md,
    previous: "# Earlier recorded diagnosis\n\nInitial observation.",
    script: "#!/usr/bin/env bash\nset -euo pipefail\nnode verify.mjs",
    command: JSON.stringify({
      argv: ["npm", "test"],
      code: 0,
      stdout: "42 tests passed\n",
      stderr: "",
    }),
    asset: "%PDF-fixture",
  };
  const artifacts = Object.entries(contents).map(([id, content], i) => ({
    id: `artifact-${id}`,
    kind:
      id === "diff"
        ? "diff"
        : id === "script"
          ? "script"
          : id === "asset"
            ? "asset"
            : id === "command"
              ? "command"
              : "report",
    relativePath:
      id === "diff"
        ? "diff.patch"
        : id === "diagnosis" || id === "previous"
          ? "diagnosis.md"
          : id === "script"
            ? "attach-evidence.sh"
            : id === "asset"
              ? "checkout-flow.pdf"
              : "command.json",
    attemptId: "attempt-05",
    createdAt: `2026-11-23T04:${i === 1 ? "55" : "58"}:02Z`,
    digest: createHash("sha256").update(content).digest("hex"),
    size: Buffer.byteLength(content),
  }));
  const detail = {
    record: {
      id: runId,
      task: "Fix double charge on payment retry",
      status: "completed",
      outcome: "review",
      startedAt: start,
      endedAt: end,
    },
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
    attempts: flow.steps.map((step: { id: string }, i: number) => ({
      id: `attempt-${step.id}`,
      stepId: step.id,
      attemptNo: 1,
      status: "succeeded",
      startedAt: `2026-11-23T04:${42 + i * 2}:00Z`,
      endedAt: `2026-11-23T04:${44 + i * 2}:00Z`,
    })),
    artifacts,
    events: [],
    approvals: [],
    criteria: [
      { id: "AC01", description: "Only one charge is recorded", command: ["npm", "test"] },
    ],
    checks: [],
    stepOutputs: [],
    operations: [],
    freshness: "stale",
    verification: {
      evidence: [
        {
          id: "evidence-1",
          criterionId: "AC01",
          artifactRefs: ["artifact-command", "artifact-diagnosis"],
        },
      ],
      assessments: [{ criterionId: "AC01", outcome: "review" }],
    },
    worktree: "/fixture/worktree",
    baseCommit: null,
    plan: null,
    pendingStep: null,
    riskTriggers: [],
  };
  await page.route(`**/api/runs/${runId}`, (route) => route.fulfill({ json: detail }));
  await page.context().route(`**/api/v1/runs/${runId}/artifacts/*`, (route) => {
    const key = route.request().url().split("/").at(-1)!.split("?")[0].replace("artifact-", "");
    return route.fulfill({ contentType: "text/plain", body: contents[key] || "" });
  });
  let revealed = false;
  await page.route("**/api/v1/runs/reveal", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ runId });
    revealed = true;
    await route.fulfill({ json: { revealed: true } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/runs/${runId}/artifacts/artifact-diff`);
  await setTheme(page, "light");
  const viewer = page.getByTestId("diff-viewer");
  await expect(viewer).toBeVisible();
  await expect(page.getByRole("button", { name: /^README.md/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  const second = page.getByRole("button", { name: /^src\/theme.css/ });
  await expect(second).toHaveAttribute("aria-expanded", "false");
  await expect(viewer.locator('[data-diff-mode="unified"]')).toContainText("new text");
  await second.click();
  await expect(viewer).toContainText("green");
  await page.screenshot({ path: testInfo.outputPath("diff-light.png"), animations: "disabled" });
  await setTheme(page, "dark");
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(viewer.locator('[data-diff-mode="split"]')).toHaveCount(2);
  await page.screenshot({
    path: testInfo.outputPath("diff-dark-split.png"),
    animations: "disabled",
  });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const download = await downloadPromise;
  expect(readFileSync((await download.path())!, "utf8")).toBe(contents.diff);
  await page.getByRole("button", { name: "Open worktree", exact: true }).click();
  await expect.poll(() => revealed).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(viewer).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
});
