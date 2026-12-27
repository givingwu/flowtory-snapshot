import { expect, test } from "@playwright/test";

test("removed History menu is absent and its old route returns not found", async ({ page }) => {
  await page.goto("/workflows");
  await expect(page.getByRole("button", { name: "Imported history", exact: true })).toHaveCount(0);
  await expect(page.locator('a[href="/history"]')).toHaveCount(0);
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "404 · Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to workflows" })).toBeVisible();
});
