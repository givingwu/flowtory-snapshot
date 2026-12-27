import { expect, test } from "@playwright/test";
import { setLanguage, setTheme } from "./helpers/settings";
import { resetStudio } from "./helpers/studio";

test.beforeEach(async ({ request }) => resetStudio(request));

test("page metadata, icons, skip link and route focus work with language and theme changes", async ({
  page,
  request,
  browserName,
}) => {
  await page.goto("/workflows/bugfix");
  await expect(page).toHaveTitle(/Bug fix with verification · Flowtory/);
  // WebKit follows the platform preference: Option+Tab includes links.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  for (const path of [
    "/favicon.svg",
    "/favicon.ico",
    "/apple-touch-icon.png",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
  ]) {
    const response = await request.get(path);
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["content-type"]).toMatch(/^image\//);
  }
  await setTheme(page, "light");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f8fafc");
  await page.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(page).toHaveTitle(/Bots · Flowtory/);
  await expect(page.getByRole("main")).toBeFocused();
  await setLanguage(page, "zh-CN");
  await expect(page).toHaveTitle(/Bot.*Flowtory/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /本地优先/);
});

test("workflow edits survive reload, block navigation, and explicit discard removes the draft", async ({
  page,
}) => {
  await page.goto("/workflows/bugfix/edit");
  const name = page.getByLabel("Step name", { exact: true });
  await name.fill("Recovered step from this tab");
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(name).toHaveValue("Recovered step from this tab");
  await expect(page.getByRole("status")).toContainText("draft was restored");
  await page.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toBeVisible();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(name).toHaveValue("Recovered step from this tab");
  await page.getByRole("button", { name: "Discard draft", exact: true }).click();
  await expect(name).not.toHaveValue("Recovered step from this tab");
  await page.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(page).toHaveURL(/\/agents$/);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith("flowtory.draft.v1.flow:")),
    ),
  ).toEqual([]);
});

test("agent drafts cannot bypass saving validation and successful saves clear recovery data", async ({
  page,
  browserName,
}) => {
  const recoveredName = `Recovered agent ${browserName}`;
  await page.goto("/agents/locator/edit");
  const name = page.getByLabel("Name", { exact: true });
  await name.fill(recoveredName);
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(name).toHaveValue(recoveredName);
  await page.getByRole("button", { name: /Save Bot/ }).click();
  await expect(page).toHaveURL(/\/agents\/locator$/);
  await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith("flowtory.draft.v1.agent:")),
    ),
  ).toEqual([]);
});

test("new-run drafts restore editable input without restoring preview or consent", async ({
  page,
  request,
}) => {
  const { value } = await (await request.get("/api/state")).json();
  const alternate = value.flows.find(
    (flow: { id: string; archived: boolean }) => flow.id !== "bugfix" && !flow.archived,
  );
  expect(alternate).toBeTruthy();
  await page.goto(`/workflows/${alternate.id}`);
  await page.getByRole("button", { name: "Start run", exact: true }).first().click();
  const task = page.getByLabel("Task description");
  await task.fill("Restore the task without authorizing execution");
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(task).toHaveValue("Restore the task without authorizing execution");
  await expect(page.getByRole("combobox", { name: "Workflow", exact: true })).toHaveValue(
    alternate.id,
  );
  await expect(page.getByRole("status").filter({ hasText: "draft was restored" })).toBeVisible();
  await expect(
    page.getByLabel("I confirm these commands and their side effects."),
  ).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
});

test("failed saves keep the draft and keep the navigation guard active", async ({ page }) => {
  await page.goto("/workflows/bugfix/edit");
  await page.getByLabel("Step name", { exact: true }).fill("Retain after failed save");
  await page.route("**/api/v1/state", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({ error: "Fixture revision conflict" }),
    });
  });
  await page.getByRole("button", { name: /Save as v1/ }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Fixture revision conflict" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).some((key) => key.startsWith("flowtory.draft.v1.flow:")),
    ),
  ).toBeTruthy();
});

test("drafts from a different definition snapshot are not restored", async ({ page }) => {
  await page.goto("/workflows/bugfix/edit");
  await page.getByLabel("Step name", { exact: true }).fill("Outdated draft must stay isolated");
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((key) =>
      key.startsWith("flowtory.draft.v1.flow:"),
    )!;
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    draft.baseline = "different source definition";
    sessionStorage.setItem(key, JSON.stringify(draft));
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(page.getByLabel("Step name", { exact: true })).not.toHaveValue(
    "Outdated draft must stay isolated",
  );
  await expect(page.getByRole("button", { name: "Discard draft", exact: true })).toHaveCount(0);
});

test("favicon follows themes with the original F design and white or black backgrounds", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/workflows/bugfix");
  const icon = page.locator('link[data-theme-icon="svg"]');
  const fallback = page.locator('link[data-theme-icon="ico"]');
  async function check(mode: "dark" | "light") {
    await expect(icon).toHaveAttribute("href", `/icons/favicon-${mode}.svg`);
    await expect(fallback).toHaveAttribute("href", `/icons/favicon-${mode}.ico`);
    const brand = page.getByRole("button", { name: "Flowtory home", exact: true });
    await expect(brand.locator("img:visible")).toHaveCount(1);
    await expect(brand.locator("img:visible")).toHaveAttribute("src", `/icons/favicon-${mode}.svg`);
    const pixels = await page.evaluate(async () => {
      const image = new Image();
      image.src = document.querySelector<HTMLLinkElement>('link[data-theme-icon="svg"]')!.href;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0, 64, 64);
      return {
        arrow: [...context.getImageData(21, 21, 1, 1).data],
        background: [...context.getImageData(32, 6, 1, 1).data],
        accent: [...context.getImageData(43, 21, 1, 1).data],
        corner: [...context.getImageData(0, 0, 1, 1).data],
      };
    });
    expect(pixels.background).toEqual(mode === "dark" ? [255, 255, 255, 255] : [0, 0, 0, 255]);
    expect(pixels.arrow).toEqual(mode === "dark" ? [0, 0, 0, 255] : [255, 255, 255, 255]);
    expect(pixels.accent).toEqual([136, 184, 62, 255]);
    expect(pixels.corner[3]).toBe(0);
  }
  await setTheme(page, "dark");
  await check("dark");
  await page.reload();
  await check("dark");
  await setTheme(page, "light");
  await check("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await check("light");
  await setTheme(page, "system");
  await check("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await check("light");
});
