import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { methodStep } from "../server/application/run-method.mts";
import { compile } from "../src/lib/workflow-model";
import { setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
// Deterministic browser fixtures: no model invocation, command execution or real project reads.
test("quick run uses an executor and submits an explicitly marked one-off contract", async ({
  page,
}) => {
  const state = structuredClone(defaults);
  state.projects = [
    {
      id: "fixture",
      name: "Fixture",
      source: { kind: "local", localPath: "/tmp/flowtory-method-fixture" },
    },
  ];
  await page.route("**/api/v1/state", (route) =>
    route.fulfill({ json: { value: state, revision: 1 } }),
  );
  await page.route("**/api/v1/projects/scripts", (route) =>
    route.fulfill({ json: { scripts: [] } }),
  );
  let preview: unknown;
  await page.route("**/api/v1/runs/preview", (route) => {
    preview = route.request().postDataJSON();
    return route.fulfill({ status: 400, json: { error: "Fixture: preview only" } });
  });
  await page.goto("/runs/quick");
  await expect(page.getByRole("heading", { name: "Quick run", exact: true })).toBeVisible();
  await expect(page.getByLabel("Executor", { exact: true })).toHaveValue("verifier");
  await expect(page.getByText("No method attached", { exact: false })).toBeVisible();
  await page.getByLabel("Task description", { exact: true }).fill("Verify the payments tests");
  await page.getByRole("button", { name: "Suggest from task", exact: true }).click();
  await page.getByRole("button", { name: "Preview this run", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Fixture: preview only");
  expect(preview).toMatchObject({
    workflow: {
      runKind: "ad-hoc",
      agents: [{ id: "verifier" }],
      steps: [{ type: "human.approval" }, { type: "command.check" }, { type: "artifact.summary" }],
    },
  });
  await expect(page.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
});

test("detour editing creates a separate draft requiring explicit promotion", async ({ page }) => {
  let state = structuredClone(defaults);
  const original = structuredClone(state.flows[0]);
  let saved: typeof state | undefined;
  await page.route("**/api/v1/state", async (route) => {
    if (route.request().method() === "POST") {
      saved = route.request().postDataJSON().state;
      state = saved;
      return route.fulfill({ json: { revision: 2 } });
    }
    return route.fulfill({ json: { value: state, revision: 1 } });
  });
  await page.goto(`/workflows/${original.id}/detours`);
  await expect(page.getByRole("heading", { name: "Detours", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit policy", exact: true }).click();
  await page.getByRole("button", { name: "Save policy as a new draft", exact: true }).click();
  await expect(page.getByRole("button", { name: "Promote draft", exact: true })).toBeEnabled();
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Start run", exact: true }),
  ).toBeDisabled();
  expect(saved.flows.find((flow: { id: string }) => flow.id === original.id)).toEqual(original);
  expect(saved.flows.at(-1)).toMatchObject({
    lifecycle: "draft",
    version: original.version + 1,
    detourPolicy: { fromStepId: "04", toStepId: "05", maxDetours: 2 },
  });
  expect(saved.flows.at(-1).id).not.toBe(original.id);
  await page.getByRole("button", { name: "Promote draft", exact: true }).click();
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Start run", exact: true }),
  ).toBeEnabled();
  await expect.poll(() => saved?.flows.at(-1).lifecycle).toBe("promoted");
});

for (const theme of ["light", "dark"]) {
  test(`adopting a recorded run preserves gates and snapshots in ${theme}`, async ({
    page,
  }, info) => {
    let state = structuredClone(defaults);
    state.theme = theme;
    const flow = state.flows[0];
    const original = structuredClone(flow);
    const runId = "run-method-fixture";
    const detail = {
      record: {
        id: runId,
        task: "Recorded one-off fixture",
        runKind: "ad-hoc",
        status: "completed",
        outcome: "review",
        startedAt: "2026-11-28T01:00:00Z",
        endedAt: "2026-11-28T01:41:00Z",
      },
      status: "completed",
      executionStatus: "completed",
      revision: 1,
      workflow: {
        name: flow.name,
        steps: flow.steps.map((s: { id: string; name: string; agentId: string }) => ({
          id: s.id,
          title: s.name,
          role: s.agentId,
        })),
        studioSnapshot: { workflow: structuredClone(flow), agents: structuredClone(state.agents) },
      },
      attempts: [],
      artifacts: [],
      events: [],
      approvals: [],
      criteria: [],
      checks: [],
      stepOutputs: [],
      operations: [],
      riskTriggers: [],
      pendingStep: null,
      plan: null,
    };
    const contract = compile(flow, state.agents);
    const copiedAgents = contract.agents.map((agent) => ({ ...agent, id: `copy-${agent.id}` }));
    const template = contract.steps.map((step) => ({
      ...step,
      agentId: step.agentId ? `copy-${step.agentId}` : undefined,
    }));
    const draftFixture = {
      ...structuredClone(flow),
      id: "method-draft-fixture",
      version: flow.version + 1,
      lifecycle: "draft",
      adoptedFromRunId: runId,
      executionTemplate: template,
      steps: template.map(methodStep),
    };
    const methodPreview = {
      runId,
      runRevision: 1,
      studioRevision: 1,
      digest: "fixture-digest",
      baseVersion: flow.version,
      sourceRunCount: 1,
      draft: draftFixture,
      agents: contract.agents,
      changes: contract.steps.map((step, i) => ({
        kind: step.type === "human.approval" ? "gate" : "unchanged",
        stepId: step.id,
        name: step.title,
        reason:
          step.type === "human.approval"
            ? "gate preserved — approval stays human"
            : "Recorded exact configuration",
        after: step,
        evidence: {
          attemptIds: [`attempt-${i}`],
          eventSeqs: [i + 1],
          artifactIds: [],
          approvalIds: step.type === "human.approval" ? [`approval-${i}`] : [],
        },
      })),
    };
    let saved: typeof state | undefined;
    let rejected = false;
    let firstKey: string | undefined;
    await page.route(`**/api/v1/runs/${runId}/method`, (route) => {
      if (route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toMatchObject({
          expectedRunRevision: 1,
          expectedStudioRevision: 1,
          operationDigest: "fixture-digest",
        });
        if (theme === "light" && !rejected) {
          rejected = true;
          firstKey = route.request().postDataJSON().idempotencyKey;
          return route.fulfill({
            status: 409,
            json: { error: "Fixture: source revision changed; reload evidence" },
          });
        }
        if (firstKey) expect(route.request().postDataJSON().idempotencyKey).toBe(firstKey);
        saved = {
          ...state,
          flows: [...state.flows, structuredClone(draftFixture)],
          agents: [...state.agents, ...copiedAgents],
        };
        state = saved;
        return route.fulfill({ json: { id: draftFixture.id, studioRevision: 2 } });
      }
      return route.fulfill({ json: methodPreview });
    });
    await page.route("**/api/v1/state", (route) => {
      if (route.request().method() === "POST") {
        state = route.request().postDataJSON().state;
        return route.fulfill({ json: { revision: 3 } });
      }
      return route.fulfill({ json: { value: state, revision: 1 } });
    });
    await page.route(`**/api/runs/${runId}`, (route) => route.fulfill({ json: detail }));
    await page.route(`**/api/v1/runs/${runId}/events?*`, (route) =>
      route.fulfill({ contentType: "text/event-stream", body: "" }),
    );
    await page.goto(`/runs/${runId}`);
    await page.getByRole("button", { name: "Turn into method", exact: true }).click();
    await setTheme(page, theme);
    await expect(page.getByRole("heading", { name: "From a run", exact: true })).toBeVisible();
    await expect(
      page.getByText("gate preserved — approval stays human", { exact: false }),
    ).toHaveCount(flow.steps.filter((s: { gate: boolean }) => s.gate).length);
    await page.screenshot({ path: info.outputPath(`from-run-${theme}.png`), fullPage: true });
    await page
      .getByRole("button", { name: `Save as v1.${flow.version + 1} draft`, exact: true })
      .click();
    if (theme === "light") {
      await expect(page.getByRole("alert")).toContainText("Fixture: source revision changed");
      expect(saved).toBeUndefined();
      await page.getByRole("button", { name: "Reload evidence preview", exact: true }).click();
      await page
        .getByRole("button", { name: `Save as v1.${flow.version + 1} draft`, exact: true })
        .click();
    }
    await expect(page.getByRole("button", { name: "Promote draft", exact: true })).toBeEnabled();
    expect(saved.flows.find((f: { id: string }) => f.id === flow.id)).toEqual(original);
    const draft = saved.flows.at(-1);
    expect(draft).toMatchObject({ lifecycle: "draft", adoptedFromRunId: runId });
    expect(draft.executionTemplate).toEqual(template);
    await expect(page.getByText("⚠ missing Bot", { exact: true })).toHaveCount(0);
    expect(
      draft.steps.filter((s: { operation: string }) => s.operation === "approval"),
    ).toHaveLength(contract.steps.filter((step) => step.type === "human.approval").length);
    expect(draft.steps[0].agentId).not.toBe(original.steps[0].agentId);
    await page.getByRole("button", { name: "Promote draft", exact: true }).click();
    await expect(page.getByRole("button", { name: "Promote draft", exact: true })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= innerWidth))
      .toBe(true);
  });
}

test("recorded policy history links a finished workflow run to evidence-based adoption", async ({
  page,
}, info) => {
  let state = structuredClone(defaults);
  const flow = state.flows[0];
  flow.detourPolicy = {
    trigger: "retryable-verification",
    fromStepId: "04",
    toStepId: "05",
    maxDetours: 2,
  };
  await page.route("**/api/v1/state", (route) => {
    if (route.request().method() === "POST") state = route.request().postDataJSON().state;
    return route.fulfill({ json: { value: state, revision: 2 } });
  });
  await page.route(`**/api/v1/workflows/${flow.id}/detours`, (route) =>
    route.fulfill({
      json: {
        records: [
          {
            runId: "run-history-fixture",
            number: 1,
            cap: 2,
            reentryStepId: "04",
            reason: "Recorded retryable check failure",
            durationMs: 240000,
            verdict: "pass",
            status: "completed",
          },
        ],
      },
    }),
  );
  await page.goto(`/workflows/${flow.id}/detours`);
  await expect(page.getByRole("link", { name: "From a run", exact: true })).toHaveAttribute(
    "href",
    "/runs/run-history-fixture/method",
  );
  await expect(page.getByText(/Recorded retryable check failure/)).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    await page.screenshot({ path: info.outputPath(`detour-policy-${theme}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= innerWidth))
    .toBe(true);
});
