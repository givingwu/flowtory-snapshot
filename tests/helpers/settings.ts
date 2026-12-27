import { expect, type Page } from "@playwright/test";
export async function openSettings(page: Page) {
  const account = page.locator('[class~="group/workspace-user"]');
  const shell = page.locator('[class~="group/studio"]');
  const mobile = page.locator('[class~="group/workspace-mobile-menu"]');
  // isVisible() does not wait for mounting: decide the responsive path only after hydration.
  await expect(shell).toBeVisible();
  if (await mobile.isVisible()) {
    if (!(await shell.evaluate((node) => node.classList.contains("group/mobile-open"))))
      await mobile.click();
    await expect.poll(async () => (await account.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0);
  }
  await account.click();
  await page
    .getByTestId("account-design")
    .getByRole("button", { name: /^(Profile and preferences|个人资料与偏好)$/ })
    .click();
  await expect(page.getByTestId("preferences-design")).toBeVisible();
}
export async function setLanguage(page: Page, language: "en" | "zh-CN") {
  await openSettings(page);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^(Language|语言)$/ }).click();
  await dialog.getByRole("combobox").selectOption(language);
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await dialog.getByRole("button", { name: /^(Done|完成)$/ }).click();
}
export async function setTheme(page: Page, theme: "light" | "dark" | "system") {
  await openSettings(page);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("radio", {
      name:
        theme === "light"
          ? /^(Light|浅色)$/
          : theme === "dark"
            ? /^(Dark|深色)$/
            : /^(System|跟随系统)$/,
    })
    .click();
  if (theme !== "system") await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(dialog.getByRole("radio", { checked: true })).toHaveAccessibleName(
    theme === "system"
      ? /^(System|跟随系统)$/
      : theme === "light"
        ? /^(Light|浅色)$/
        : /^(Dark|深色)$/,
  );
  await dialog.getByRole("button", { name: /^(Done|完成)$/ }).click();
}
