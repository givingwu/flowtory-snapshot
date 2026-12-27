import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { resetStudio } from "./helpers/studio";

test.beforeEach(async ({ request }) => resetStudio(request));

// Real persistence on the disposable server; Finder remains a deterministic response.
test("compact project menus support right click, pin, inline rename, archive and remove", async ({
  page,
  request,
}, testInfo) => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-project-menu-"));
  try {
    const state = await (await request.get("/api/v1/state")).json();
    state.value.projects = ["Other project", "Sidebar project"].map((name, index) => {
      const path = join(root, String(index));
      mkdirSync(path);
      return { id: `sidebar-${index}`, name, source: { kind: "local", localPath: path } };
    });
    const { token } = await (await request.get("/api/session")).json();
    const seeded = await request.post("/api/v1/state", {
      headers: { Origin: process.env.FLOWTORY_E2E_ORIGIN!, "X-Flowcraft-Token": token },
      data: { state: state.value, expectedRevision: state.revision },
    });
    expect(seeded.ok()).toBe(true);
    const persisted = async () => (await (await request.get("/api/v1/state")).json()).value;
    let revealed = "";
    await page.route("**/api/v1/projects/reveal", (route) => {
      revealed = route.request().postDataJSON().projectId;
      return route.fulfill({ json: { revealed: true } });
    });
    await page.goto("/workflows");
    const project = page.getByRole("button", { name: "Sidebar project", exact: true });
    const row = page.locator('[data-project-id="sidebar-1"]');
    const actions = row.locator("[aria-haspopup=menu]");
    await expect(actions.locator("..")).toHaveCSS("opacity", "0");
    await expect(project).toHaveCSS("border-top-width", "0px");
    await row.hover();
    await expect(actions.locator("..")).toHaveCSS("opacity", "1");
    await actions.click();
    await expect(page.getByRole("menuitem")).toHaveCount(5);
    await expect(page.getByRole("menu")).toHaveCSS("width", "190px");
    await expect(page.getByRole("menuitem").first()).toHaveCSS("height", "26px");
    await page.screenshot({ path: testInfo.outputPath("compact-project-menu.png") });
    await page.getByRole("menuitem").nth(0).click();
    await expect(page.locator("[data-project-id]").first()).toHaveAttribute(
      "data-project-id",
      "sidebar-1",
    );
    await expect.poll(async () => (await persisted()).projects[1].pinned).toBe(true);
    await project.click({ button: "right" });
    await expect(page.getByRole("menuitem")).toHaveCount(5);
    await page.getByRole("menuitem").nth(1).click();
    const name = row.getByRole("textbox");
    await expect(name).toHaveValue("Sidebar project");
    await name.fill("Renamed project");
    await name.press("Enter");
    await expect(row.getByRole("button", { name: "Renamed project", exact: true })).toBeVisible();
    await expect.poll(async () => (await persisted()).projects[1].name).toBe("Renamed project");
    await row.click({ button: "right" });
    await page.getByRole("menuitem").nth(2).click();
    await expect.poll(() => revealed).toBe("sidebar-1");
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Archive project", exact: true }).click();
    await expect(row).toHaveAttribute("data-archived", "true");
    await expect.poll(async () => (await persisted()).projects[1].archived).toBe(true);
    await expect(row.getByRole("button")).toHaveCount(2);
    await page.goto("/new");
    await expect(page.locator('option[value="sidebar-1"]')).toHaveCount(0);
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Restore project", exact: true }).click();
    await expect(row).toHaveAttribute("data-archived", "false");
    await expect.poll(async () => (await persisted()).projects[1].archived).toBe(false);
    await expect(page.locator('option[value="sidebar-1"]')).toHaveCount(1);
    await row.click({ button: "right" });
    await page.getByRole("menuitem").last().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveCSS("width", "420px");
    await expect(dialog.getByRole("textbox")).toHaveCount(0);
    await expect(dialog.getByRole("button")).toHaveCount(2);
    await expect(dialog.getByRole("button", { name: /Cancel|取消/, exact: true })).toBeFocused();
    await dialog.screenshot({ path: testInfo.outputPath("remove-project-dialog.png") });
    await dialog.getByRole("button", { name: /Cancel|取消/, exact: true }).click();
    await expect(row).toBeVisible();
    await row.click({ button: "right" });
    await page.getByRole("menuitem").last().click();
    await dialog.getByRole("button", { name: /Remove project|移除项目/, exact: true }).click();
    await expect(row).toHaveCount(0);
    await expect.poll(async () => (await persisted()).projects.length).toBe(1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
