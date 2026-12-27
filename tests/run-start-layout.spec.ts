import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("revision conflicts explain recovery and preserve the run draft", async ({ page }) => {
  const state = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
  state.projects = [
    {
      id: "revision-fixture",
      name: "Revision fixture",
      source: { kind: "local", localPath: "/tmp/flowtory-revision-fixture" },
    },
  ];
  await page.route("**/api/v1/state", (route) =>
    route.fulfill({ json: { value: state, revision: 1 } }),
  );
  await page.route("**/api/v1/projects/scripts", (route) =>
    route.fulfill({ json: { scripts: [] } }),
  );
  await page.route("**/api/v1/runs/preview", (route) =>
    route.fulfill({
      status: 409,
      json: { error: "This workflow revision is immutable; save a new version" },
    }),
  );
  await page.goto("/new");
  const task = page.getByLabel("Task description", { exact: true });
  await task.fill("Check the UI preview contract");
  await page.getByRole("button", { name: "Suggest from task", exact: true }).click();
  await page.getByRole("button", { name: "Preview this run", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Save a new workflow version");
  await expect(page.getByRole("alert")).toContainText(
    "Previous runs keep their original snapshots",
  );
  await expect(page.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
  await expect(task).toHaveValue("Check the UI preview contract");
  await expect(page.getByTestId("acceptance-card")).toHaveCount(3);
  await page.reload();
  await expect(task).toHaveValue("Check the UI preview contract");
  await expect(page.getByTestId("acceptance-card")).toHaveCount(3);
});

// Data-only browser fixtures; scripts and preview requests never access a real project.
test("start actions stay at the lower right, task scrolls, and old-server errors are actionable", async ({
  page,
}, info) => {
  const state = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
  state.projects = [
    {
      id: "layout-fixture",
      name: "Layout fixture",
      source: { kind: "local", localPath: "/tmp/flowtory-layout-fixture" },
    },
  ];
  await page.route("**/api/v1/state", (route) =>
    route.fulfill({ json: { value: state, revision: 1 } }),
  );
  await page.route("**/api/v1/projects/scripts", (route) =>
    route.fulfill({ json: { scripts: [] } }),
  );
  const issues = [
    {
      code: "unrecognized_keys",
      keys: ["timeoutMinutes"],
      path: ["workflow", "steps", 0],
      message: 'Unrecognized key: "timeoutMinutes"',
    },
    {
      code: "unrecognized_keys",
      keys: ["checks"],
      path: [],
      message: 'Unrecognized key: "checks"',
    },
    {
      code: "too_small",
      path: ["criteria", 0, "command"],
      message: "Too small: expected array to have >=1 items",
    },
  ];
  let previews = 0;
  await page.route("**/api/v1/runs/preview", async (route) => {
    previews++;
    const input = route.request().postDataJSON();
    expect(input).toHaveProperty("checks");
    expect(input.criteria.length).toBeGreaterThan(0);
    await route.fulfill({ status: 400, json: { error: JSON.stringify(issues) } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/new");
  const task = page.getByLabel("Task description", { exact: true });
  const content =
    "Update login page UI\n\n" +
    Array.from({ length: 100 }, (_, i) => `- Requirement ${i + 1}: keep the layout readable.`).join(
      "\n",
    );
  await task.fill(content);
  expect(
    await task.evaluate((el) => el.clientHeight <= 320 && el.scrollHeight > el.clientHeight),
  ).toBe(true);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const taskPreview = page.getByRole("region", { name: "Preview", exact: true });
  expect(
    await taskPreview.evaluate((el) => el.clientHeight <= 320 && el.scrollHeight > el.clientHeight),
  ).toBe(true);
  await page.getByRole("button", { name: "Suggest from task", exact: true }).click();
  const actions = page.getByTestId("run-start-actions");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bounds = (await actions.boundingBox())!;
  expect(bounds.x).toBeGreaterThan(1000);
  expect(bounds.y).toBeGreaterThanOrEqual(56);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(900);
  await actions.getByRole("button", { name: "Preview this run", exact: true }).click();
  const error = actions.getByRole("alert");
  await expect(error).toContainText("The local service needs an update");
  await expect(error).toContainText("Update and restart the local service");
  await expect(error.locator("pre")).toBeHidden();
  await expect(
    actions.getByRole("button", { name: "Preview this run", exact: true }),
  ).toBeEnabled();
  await expect(actions.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("run-start-friendly-error.png") });
  await error.locator("summary").click();
  await expect(error.locator("pre")).toContainText("timeoutMinutes");
  expect(previews).toBe(1);
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(task).toHaveValue(content);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});
