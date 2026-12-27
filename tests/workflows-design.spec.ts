import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setLanguage, setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
// All mutations use the disposable Playwright server, never the user's projects.
test.beforeEach(async ({ request, page }) => {
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  const response = await request.post("/api/state", {
    headers: {
      Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
      "X-Flowcraft-Token": token,
    },
    data: { state: structuredClone(defaults), expectedRevision: current.revision },
  });
  expect(response.ok()).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/workflows");
  await setLanguage(page, "en");
});

test("ReAct is opt-in and survives saving a workflow revision", async ({ page }) => {
  await page.goto("/workflows/bugfix/edit");
  const toggle = page.getByRole("switch", { name: "Main Agent · ReAct" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(page.getByTestId("bot-roster")).toContainText("Implement the fix");
  await expect(page.getByTestId("workflow-step-rail")).toHaveCount(0);
  await page.getByRole("button", { name: /Save as v/ }).click();
  await expect(page).toHaveURL(/\/workflows\/bugfix$/);
  await page.goto("/workflows/bugfix/edit");
  await expect(toggle).toBeChecked();
  await page.goto("/new");
  const selector = page.locator('select:has(option[value="main-agent"])');
  await selector.selectOption("main-agent");
  await expect(page.getByText(/No preset steps/)).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`workflow ${theme}: list, detail, editor and actual export`, async ({ page }, info) => {
    await setTheme(page, theme);
    await expect(page.getByRole("columnheader", { name: "RUNS", exact: true })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "PASS", exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`workflows-${theme}.png`) });
    await page.goto("/workflows/bugfix");
    await expect(page.getByRole("main")).toContainText("Copy & provenance");
    await page.getByRole("main").getByRole("button", { name: "Export .flow", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Checked before it leaves");
    await page.screenshot({ path: info.outputPath(`export-${theme}.png`) });
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download .flow", exact: true }).click();
    const download = await downloadPromise;
    const bundle = JSON.parse(readFileSync((await download.path())!, "utf8"));
    expect(bundle.workflow.id).toBe("bugfix");
    expect(bundle.agents.length).toBe(
      new Set(bundle.workflow.steps.map((s: { agentId: string }) => s.agentId)).size,
    );
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Edit steps", exact: true }).click();
    await page.getByRole("button", { name: /Verify acceptance/ }).click();
    await expect(page.getByRole("main")).toContainText("A condition counts as verified only when");
    await expect(
      page.getByRole("spinbutton", { name: "Timeout (minutes)", exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath(`editor-${theme}.png`), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= innerWidth))
      .toBe(true);
    await page.goto("/workflows");
    await expect
      .poll(() => page.locator("body").evaluate((body) => body.scrollWidth <= innerWidth))
      .toBe(true);
  });
}

test("create is a recoverable local draft; first save is v1 and template copies are independent", async ({
  page,
  request,
}) => {
  await page.getByRole("button", { name: "New workflow", exact: true }).click();
  await page.getByLabel("WORKFLOW NAME", { exact: true }).fill("Draft proof");
  await page.getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/[^/]+\/edit$/);
  expect((await (await request.get("/api/state")).json()).value.flows).toEqual(defaults.flows);
  await page.getByLabel("Step name", { exact: true }).fill("Edited local step");
  await page.reload();
  await expect(page.getByLabel("Step name", { exact: true })).toHaveValue("Edited local step");
  await page.getByRole("button", { name: "Save as v1.1", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/[^/]+$/);
  const saved = (await (await request.get("/api/state")).json()).value.flows.find(
    (f: { name: string }) => f.name === "Draft proof",
  );
  expect(saved.version).toBe(1);
  expect(saved.updatedAt).toBeTruthy();
  await page.goto("/workflows");
  await page.getByRole("button", { name: "Template library", exact: true }).click();
  await page.getByLabel("WORKFLOW NAME", { exact: true }).fill("Independent copy");
  await page.getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page.getByLabel("Workflow name", { exact: true })).toHaveValue("Independent copy");
  await page.getByRole("button", { name: "Save as v1.1", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/[^/]+$/);
  const flows = (await (await request.get("/api/state")).json()).value.flows;
  expect(
    flows.find((f: { name: string }) => f.name === "Independent copy").provenance.sourceWorkflowId,
  ).toBe(defaults.flows[0].id);
  expect(flows.find((f: { id: string }) => f.id === defaults.flows[0].id)).toEqual(
    defaults.flows[0],
  );
});

test("deletion requires the name; archive hides the definition without modifying copies", async ({
  page,
  request,
}, info) => {
  const original = defaults.flows[0];
  await page.locator(`[data-workflow-id="${original.id}"]`).hover();
  await page
    .getByRole("button", { name: `More actions for ${original.name}`, exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("button", { name: `Delete v1.${original.version}`, exact: true });
  await expect(confirm).toBeDisabled();
  await page.screenshot({ path: info.outputPath("workflow-delete.png") });
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  let flows = (await (await request.get("/api/state")).json()).value.flows;
  expect(flows.find((f: { id: string }) => f.id === original.id).archived).toBe(true);
  expect(flows.filter((f: { id: string }) => f.id !== original.id)).toEqual(
    defaults.flows.slice(1),
  );
  await page.goto(`/workflows/${original.id}`);
  await page.getByRole("button", { name: "Delete workflow", exact: true }).click();
  await page.getByLabel(`Type “${original.name}” to confirm`, { exact: true }).fill(original.name);
  await confirm.click();
  await expect(page).toHaveURL(/\/workflows$/);
  flows = (await (await request.get("/api/state")).json()).value.flows;
  expect(flows.some((f: { id: string }) => f.id === original.id)).toBe(false);
});

// Fixture metrics verify presentation, never claim real-model acceptance results.
test("workflow table aligns columns and reveals actions only on hover or keyboard focus", async ({
  page,
  request,
}, info) => {
  const { token } = await (await request.get("/api/session")).json();
  const state = await (await request.get("/api/state")).json();
  state.value.flows[0].source = "local";
  state.value.flows[0].updatedAt = new Date(Date.now() - 3 * 86400000).toISOString();
  const saved = await request.post("/api/state", {
    headers: {
      Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
      "X-Flowcraft-Token": token,
    },
    data: { state: state.value, expectedRevision: state.revision },
  });
  expect(saved.ok()).toBeTruthy();
  await page.route("**/api/runs", (route) =>
    route.fulfill({
      json: {
        runs: ["pass", "fail", "running"].map((outcome, index) => ({
          id: `workflow-table-${index}`,
          templateId: "bugfix",
          projectId: "fixture",
          task: "Table fixture",
          outcome,
          status: outcome === "running" ? "running" : "completed",
          startedAt: "2026-11-23T00:00:00Z",
          endedAt: outcome === "running" ? null : "2026-11-23T00:01:00Z",
        })),
        statuses: {},
      },
    }),
  );
  await page.reload();
  await setTheme(page, "light");
  const row = page.locator('[data-workflow-id="bugfix"]');
  const actions = row.getByTestId("workflow-actions");
  await page.mouse.move(700, 80);
  await expect(actions).toHaveCSS("opacity", "0");
  await expect(actions).toHaveCSS("pointer-events", "none");
  await expect(row.locator("td").nth(3)).toHaveText("3");
  await expect(row.locator("td").nth(4)).toHaveText("50%");
  await expect(row.locator("td").nth(5)).toHaveText("3 days ago");
  await row.hover();
  await expect(actions).toHaveCSS("opacity", "1");
  await expect(
    actions.getByRole("button", { name: "Open Bug fix with verification", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("workflow-table-hover-light.png") });
  const more = actions.getByRole("button", {
    name: "More actions for Bug fix with verification",
    exact: true,
  });
  await more.click();
  await page.mouse.move(700, 80);
  await expect(actions).toHaveCSS("opacity", "1");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem")).toHaveText(["Edit", "Copy", "Delete"]);
  await page.keyboard.press("Escape");
  await actions
    .getByRole("button", { name: "Open Bug fix with verification", exact: true })
    .focus();
  await expect(actions).toHaveCSS("opacity", "1");
  await more.click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/workflows\/bugfix\/edit$/);
});

test("editor follows nSL6N and preserves input, gate and reordered step changes", async ({
  page,
  request,
}) => {
  await page.goto("/workflows/bugfix/edit");
  await page.getByRole("button", { name: /Verify acceptance/ }).click();
  expect(Math.round((await page.getByTestId("workflow-step-rail").boundingBox())!.width)).toBe(288);
  const card = page.getByTestId("workflow-agent-card");
  expect(Math.round((await card.boundingBox())!.x)).toBe(562);
  await expect(card.getByRole("combobox", { name: "Bot", exact: true })).toHaveValue("verifier");
  await expect(page.getByRole("switch", { name: "enabled", exact: true })).toBeDisabled();
  await expect(
    page.getByRole("radio", { name: /Stop when commands change local state/ }),
  ).toBeDisabled();
  await expect(page.getByRole("combobox", { name: "On failure", exact: true })).toHaveValue("stop");
  await page.getByRole("button", { name: "add input", exact: true }).click();
  await page.getByLabel("Input name", { exact: true }).fill("recorded-input.md");
  await page.getByLabel("Input name", { exact: true }).press("Enter");
  await expect(
    page.getByRole("button", { name: "Remove input recorded-input.md", exact: true }),
  ).toBeVisible();
  await page.getByRole("radio", { name: /No extra step gate/ }).check();
  const handle = page.locator('[data-editor-step="05"] [draggable="true"]');
  await handle.press("ArrowUp");
  await expect(page.locator("[data-editor-step]").nth(3)).toHaveAttribute("data-editor-step", "05");
  await expect(page.getByTestId("workflow-editor-heading")).toContainText("Verify acceptance");
  await handle.dragTo(page.locator('[data-editor-step="06"]'));
  await expect(page.locator("[data-editor-step]").nth(5)).toHaveAttribute("data-editor-step", "05");
  await page
    .getByRole("button", { name: `Save as v1.${defaults.flows[0].version + 1}`, exact: true })
    .click();
  await expect(page).toHaveURL(/\/workflows\/bugfix$/);
  const state = await (await request.get("/api/state")).json();
  const saved = state.value.flows.find((flow: { id: string }) => flow.id === "bugfix");
  expect(saved.steps[5].id).toBe("05");
  expect(saved.steps[5].inputs).toContain("recorded-input.md");
  expect(saved.steps[5].gate).toBe(false);
  expect(state.value.agents).toEqual(defaults.agents);
});
