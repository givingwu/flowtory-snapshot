import { expect, test } from "@playwright/test";
import { openSettings, setTheme } from "./helpers/settings";

test("Zustand preferences survive refresh without writing service configuration", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/api(?:\/v1)?\/state$/.test(new URL(request.url()).pathname)
    )
      writes.push(request.url());
  });
  await page.goto("/workflows/bugfix");
  // JSX line breaks must not join counts and their translated English labels.
  await expect(page.getByRole("button", { name: "Runs", exact: true }).locator("small")).toHaveText(
    /^\d+ live$/,
  );
  const metadata = page.locator('[class~="group/workspace-meta"] > span');
  await expect(metadata.nth(0)).toHaveText(/^\d+ steps$/);
  await expect(metadata.nth(1)).toHaveText(/^\d+ human gates$/);
  await expect(page.getByRole("heading", { name: /Bug fix with verification/ })).toBeVisible();
  await setTheme(page, "light");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("flowtory.ui.preferences.v1") || "null"),
  );
  expect(saved).toEqual({ state: { theme: "light", collapsed: true }, version: 1 });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  expect(writes).toEqual([]);
});
test("Inspector navigation state stays transient and local editor drafts remain intact", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/workflows/bugfix/edit");
  await page.getByLabel("Step name", { exact: true }).fill("My unsaved local step");
  await setTheme(page, "light");
  await expect(page.getByLabel("Step name", { exact: true })).toHaveValue("My unsaved local step");
  await openSettings(page);
  await expect(page.getByRole("dialog")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Step name", { exact: true })).toHaveValue("My unsaved local step");
  await page.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toBeVisible();
  await page.getByRole("button", { name: "Leave page", exact: true }).click();
  await expect(page).toHaveURL(/\/agents$/);
  await expect(page.getByRole("heading", { name: "Bots", exact: true, level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/workflows\/bugfix\/edit$/);
  expect(errors).toEqual([]);
});
test("project filters belong to the URL and survive refresh and browser history", async ({
  page,
  request,
  baseURL,
}) => {
  const current = await (await request.get("/api/state")).json();
  const { token } = await (await request.get("/api/session")).json();
  const response = await request.post("/api/state", {
    headers: { Origin: baseURL || "", "X-Flowcraft-Token": token },
    data: {
      state: {
        ...current.value,
        projects: [
          {
            id: "state-project-a",
            name: "State test project A",
            source: { kind: "local", localPath: process.cwd() + "/tests" },
          },
          {
            id: "state-project-b",
            name: "State test project B",
            source: { kind: "local", localPath: process.cwd() + "/scripts" },
          },
        ],
      },
      expectedRevision: current.revision,
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/runs?project=state-project-a");
  await expect(page.getByRole("heading", { name: /State test project A/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /State test project B/ })).toHaveCount(0);
  await page.reload();
  await expect(page).toHaveURL(/\/runs\?project=state-project-a$/);
  await expect(page.getByRole("heading", { name: /State test project A/ })).toBeVisible();
  await page.getByRole("button", { name: "Runs", exact: true }).first().click();
  await expect(page).toHaveURL(/\/runs$/);
  await expect(page.getByRole("heading", { name: /State test project B/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/runs\?project=state-project-a$/);
  await expect(page.getByRole("heading", { name: /State test project B/ })).toHaveCount(0);
});

test("System follows OS changes, while manual theme survives changes and reloads", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/workflows/bugfix");
  await expect(page.locator('[class~="group/workspace-topbar"]')).not.toContainText("Theme");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await setTheme(page, "light");
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await setTheme(page, "system");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("flowtory.ui.preferences.v1") || "null").state.theme,
    ),
  ).toBe("system");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.goto("/missing-theme-route");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
