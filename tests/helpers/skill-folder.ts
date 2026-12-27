import type { Page } from "@playwright/test";

/** Select only this test's disposable folder through the real browser file chooser. */
export async function chooseSkillFolder(page: Page, folder: string) {
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByTestId("skill-scan-dialog")
    .getByRole("button", { name: /^(Choose folder|选择文件夹)$/ })
    .click();
  await (await chooser).setFiles(folder);
}
