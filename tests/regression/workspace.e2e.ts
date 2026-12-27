import { test } from "@e2e-dev/web";
import { expect } from "e2e";

test("workflow deep link renders actual editable contracts", async ({ app, screen, browser }) => {
  await app.open("/workflows/bugfix");
  await expect(screen.getByRole("heading", /Bug fix with verification/)).toBeVisible();
  await expect(browser.locator('[class~="group/workspace-contract-row"]')).toHaveCount(7);
  await screen.getByRole("button", "Edit steps").first().tap();
  await expect(screen.getByLabel("Step name")).toBeVisible();
  await expect(browser).toHaveURL(/\/workflows\/bugfix\/edit$/);
});
test("empty real projects and runs contain no synthetic history", async ({ app, screen }) => {
  await app.open("/runs");
  await expect(screen.getByRole("heading", "Start with a project")).toBeVisible();
});
test("environment registry and unknown History route are reachable", async ({ app, screen }) => {
  await app.open("/environments");
  await expect(screen.getByRole("heading", "Environments")).toBeVisible();
  await expect(screen.getByText("Local CLI", { exact: true })).toBeVisible();
  await app.open("/missing-regression-route");
  await expect(screen.getByRole("heading", /404/)).toBeVisible();
});
