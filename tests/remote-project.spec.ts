import { expect, test } from "@playwright/test";

test("remote add options use inspected metadata and preserve credentials errors", async ({
  page,
}, testInfo) => {
  let mode = "ready";
  await page.route("**/api/projects/remote/inspect", async (route) => {
    if (mode === "error")
      return route.fulfill({ status: 422, json: { error: "Authentication failed — fixture" } });
    return route.fulfill({
      json: {
        url: "https://github.com/team/platform-api.git",
        host: "github.com",
        repository: "team/platform-api",
        name: "platform-api",
        identity: "github.com/team/platform-api",
        branch: "main",
        branches: ["main", "develop"],
        visibility: "private",
        empty: false,
        existingProject: null,
      },
    });
  });
  await page.goto("/workflows");
  await page.getByRole("button", { name: "New project", exact: true }).first().click();
  await page.getByRole("button", { name: "Git remote", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("REPOSITORY URL").fill("github.com/team/platform-api");
  await expect(dialog.getByLabel("PROJECT NAME")).toHaveValue("platform-api");
  await expect(dialog.getByLabel("BRANCH")).toHaveValue("main");
  await expect(dialog.getByRole("button", { name: "Clone & add" })).toBeEnabled();
  expect(Math.round((await dialog.boundingBox())!.width)).toBe(560);
  const input = await dialog.getByLabel("REPOSITORY URL").boundingBox();
  const badge = await dialog.getByText("private", { exact: true }).boundingBox();
  expect(Math.abs(input!.y + input!.height / 2 - (badge!.y + badge!.height / 2))).toBeLessThan(3);
  await dialog.screenshot({ path: testInfo.outputPath("27-remote-options.png") });
  mode = "error";
  await dialog.getByLabel("REPOSITORY URL").fill("github.com/team/private");
  await expect(dialog.getByRole("alert")).toContainText("Authentication failed");
  await expect(dialog.getByLabel("REPOSITORY URL")).toHaveValue("github.com/team/private");
  await dialog.screenshot({ path: testInfo.outputPath("28-remote-error.png") });
  await expect(dialog.getByRole("button", { name: "Open Git settings" })).toBeEnabled();
});
