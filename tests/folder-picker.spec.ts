import { expect, test } from "@playwright/test";
import { setLanguage, setTheme } from "./helpers/settings";

test("real folder selection survives create, duplicate detection, cancel and refresh", async ({
  page,
  request,
}, testInfo) => {
  const childName = "child-" + testInfo.project.name;
  const projectName = "Folder picker fixture " + testInfo.project.name;
  const origin = process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175";
  const { token } = await (await request.get("/api/session")).json();
  const listingResponse = await request.post("/api/folders/browse", {
    headers: { Origin: origin, "X-Flowcraft-Token": token },
    data: {},
  });
  expect(listingResponse.ok()).toBeTruthy();
  const listing = await listingResponse.json();
  const selected = listing.directories.find((d: { name: string }) => d.name === childName).path;
  await page.goto("/workflows");
  await page.getByRole("button", { name: "New project", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose folder", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Choose folder", exact: true });
  await picker.getByRole("button", { name: childName, exact: true }).click();
  await expect(picker.getByText("No subfolders", { exact: true })).toBeVisible();
  await picker.getByRole("button", { name: "Use this folder", exact: true }).click();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue(childName);
  await page.getByLabel("Project name", { exact: true }).fill(projectName);
  await page.getByRole("button", { name: "Add project", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "New project", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Add project", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Choose folder", exact: true }).click();
  await picker.getByRole("button", { name: childName, exact: true }).click();
  await picker.getByRole("button", { name: "Use this folder", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(projectName);
  await expect(page.getByLabel("Project name", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Open " + projectName, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Edit project " + projectName, exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "New project", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose folder", exact: true }).click();
  await picker.getByRole("button", { name: childName, exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Choose folder", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await setTheme(page, "light");
  await setLanguage(page, "zh-CN");
  await page.reload();
  await page.getByRole("button", { name: "新建项目", exact: true }).first().click();
  await page.getByRole("button", { name: "选择文件夹", exact: true }).click();
  const chinesePicker = page.getByRole("dialog", { name: "选择文件夹", exact: true });
  await chinesePicker.getByRole("button", { name: childName, exact: true }).click();
  await expect(chinesePicker.getByText("没有子目录", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await chinesePicker.getByRole("button", { name: "取消", exact: true }).click();
  await page.keyboard.press("Escape");
  const state = await (await request.get("/api/state")).json();
  const saved = state.value.projects.find((p: { name: string }) => p.name === projectName);
  expect(saved.source.localPath).toBe(selected);
});
