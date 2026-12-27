import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
// Deterministic renderer fixture: this is not a model run or execution evidence.
test("artifact design fixture renders Markdown, recorded history, provenance and each artifact body", async ({
  page,
}, testInfo) => {
  const runId = "run-artifact-design-fixture",
    flow = defaults.flows[0],
    start = "2026-11-23T04:42:00Z",
    end = "2026-11-23T05:00:00Z";
  const md =
    "# Diagnosis — double charge on retry\n\nRetrying a timed-out payment can create a second authorisation before the idempotency key is persisted.\n\n## What happens today\n\n1. The client retries after a slow provider response.\n2. The provider sees a new charge.\n3. Persist the key before the call.\n\n## Proposed fix\n\n```ts\nconst key = idempotencyKey(input);\nawait locks.acquire(key);\nreturn chargeOnce(key);\n```\n\n| Scenario | Before | After |\n| --- | --- | --- |\n| First request | 1 authorisation | 1 authorisation |\n| Client retries | 2 authorisations | 1 authorisation |\n\n> Design implication\n>\n> Keep the recorded evidence separate from inferred conclusions.\n\n## Related artifacts\n\nRecorded command output and the read-only script are listed in the artifact index.";
  const contents: Record<string, string> = {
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
      id === "script"
        ? "script"
        : id === "asset"
          ? "asset"
          : id === "command"
            ? "command"
            : "report",
    relativePath:
      id === "diagnosis" || id === "previous"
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
    baseCommit: null,
    plan: null,
    pendingStep: null,
    riskTriggers: [],
  };
  await page.route(`**/api/runs/${runId}`, (route) => route.fulfill({ json: detail }));
  await page.route(`**/api/v1/runs/${runId}/artifacts/*`, (route) => {
    const key = route.request().url().split("/").at(-1)!.split("?")[0].replace("artifact-", "");
    return route.fulfill({ contentType: "text/plain", body: contents[key] || "" });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/runs/${runId}/artifacts/artifact-diagnosis`);
  await setTheme(page, "light");
  const sheet = page.getByTestId("artifact-sheet"),
    doc = page.getByTestId("artifact-document"),
    rail = page.getByTestId("artifact-rail");
  await expect(
    doc.getByRole("heading", { name: "Diagnosis — double charge on retry" }),
  ).toBeVisible();
  await expect(doc.getByRole("table")).toContainText("2 authorisations");
  await expect(doc.locator("blockquote")).toContainText("Design implication");
  await expect(page.getByTestId("artifact-provenance")).toContainText("AC01");
  await expect(doc.getByRole("link", { name: "attach-evidence.sh", exact: true })).toHaveAttribute(
    "href",
    `/runs/${runId}/artifacts/artifact-script`,
  );
  expect(Math.round((await rail.boundingBox())!.width)).toBe(236);
  expect(Math.round((await sheet.boundingBox())!.width)).toBe(900);
  const downloadPromise = page.waitForEvent("download");
  await rail.getByRole("button", { name: /Export bundle/ }).click();
  const download = await downloadPromise;
  const bundle = JSON.parse(readFileSync((await download.path())!, "utf8"));
  expect(bundle.files).toHaveLength(5);
  expect(
    Buffer.from(
      bundle.files.find((item: { id: string }) => item.id === "artifact-diagnosis").content,
      "base64",
    ).toString(),
  ).toBe(md);
  await page.screenshot({
    path: testInfo.outputPath("21-markdown-light.png"),
    animations: "disabled",
  });
  await setTheme(page, "dark");
  await page.screenshot({
    path: testInfo.outputPath("21-markdown-dark.png"),
    animations: "disabled",
  });
  await sheet.getByRole("button", { name: /^Source/ }).click();
  await sheet.getByRole("button", { name: "Search artifact source" }).click();
  await sheet.getByRole("textbox", { name: "Search artifact source" }).fill("provider");
  await expect(doc.locator("mark").first()).toHaveText("provider");
  await sheet.getByRole("button", { name: /^History/ }).click();
  await expect(doc.getByRole("link")).toHaveCount(2);
  for (const [id, text] of [
    ["script", "set -euo pipefail"],
    ["command", "42 tests passed"],
    ["asset", "Download"],
  ]) {
    await page.goto(`/runs/${runId}/artifacts/artifact-${id}`);
    await expect(doc).toContainText(text);
  }
});
