import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as baseTest, expect, type Page, type TestInfo } from "@playwright/test";
import { setLanguage, setTheme } from "./helpers/settings";
import { chooseSkillFolder } from "./helpers/skill-folder";

const test = baseTest.extend<{ skillFolder: string }>({
  skillFolder: async ({ baseURL }, use) => {
    if (!baseURL) throw Error("An isolated test server is required");
    const folder = mkdtempSync(join(tmpdir(), "flowtory-agents-visual-"));
    for (const name of ["code-review", "test-healer"]) {
      mkdirSync(join(folder, name));
      writeFileSync(
        join(folder, name, "SKILL.md"),
        `---\nname: ${name}\ndescription: Review the selected evidence without changing assertions\n---\nReport findings with source references.`,
      );
    }
    try {
      await use(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
});

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
test.beforeEach(async ({ request }) => {
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  const response = await request.post("/api/state", {
    headers: { Origin: process.env.FLOWTORY_E2E_ORIGIN!, "X-Flowcraft-Token": token },
    data: { state: structuredClone(defaults), expectedRevision: current.revision },
  });
  expect(response.ok()).toBe(true);
});

/** Real browser renders of deterministic studio fixtures; these do not claim real-model evidence. */
async function capture(page: Page, info: TestInfo, name: string, dialog = false) {
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  const surface = dialog ? page.getByRole("dialog") : page.getByRole("main");
  await expect(surface).toBeVisible();
  if (!dialog) {
    const layout = await surface.evaluate((element) =>
      [element, ...element.children, ...element.querySelectorAll("p, h1, h2, aside > div")]
        .filter((node) => !node.closest("table"))
        .map((node) => {
          const r = node.getBoundingClientRect();
          return {
            tag: node.tagName,
            className: node.className,
            left: r.left,
            right: r.right,
            width: r.width,
            viewport: innerWidth,
          };
        }),
    );
    writeFileSync(info.outputPath(`${name}-layout.json`), JSON.stringify(layout, null, 2));
    expect(
      layout.every((item) => item.left >= -1 && item.right <= item.viewport + 1),
      JSON.stringify(layout),
    ).toBe(true);
  }
  if (dialog) {
    await expect
      .poll(() =>
        surface.evaluate((element) => {
          const r = element.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
        }),
      )
      .toBe(true);
    expect(
      await surface.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    ).toBe(true);
  }
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    fullPage: !dialog,
    animations: "disabled",
  });
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`Agents visual audit ${theme} ${width}`, async ({ page, skillFolder }, info) => {
      test.setTimeout(60000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      await page.goto("/agents");
      await setLanguage(page, "en");
      await setTheme(page, theme);
      // Settings may open the mobile navigation; close it before inspecting the page.
      const closeNav = page.getByRole("button", { name: "Close navigation", exact: true });
      if (await closeNav.isVisible()) await closeNav.click({ position: { x: width - 10, y: 100 } });
      await capture(page, info, "list");
      await page.getByRole("button", { name: "Remove Bot verifier", exact: true }).click();
      await capture(page, info, "agent-remove", true);
      await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
      await page.locator('[class~="group/workspace-table-scroll"]').evaluate((element) => {
        element.scrollLeft = 0;
      });
      await page.getByRole("button", { name: "Filter", exact: true }).click();
      await page.getByRole("textbox", { name: "Filter Bots", exact: true }).fill("no-match");
      await expect(page.getByRole("heading", { name: "No Bots found" })).toBeVisible();
      await capture(page, info, "list-empty");
      await page.getByRole("textbox", { name: "Filter Bots", exact: true }).fill("");
      await page.getByRole("button", { name: "Skill library", exact: true }).click();
      await capture(page, info, "library", true);
      await page.keyboard.press("Escape");
      await page.goto("/agents/verifier");
      await capture(page, info, "detail");
      await page.getByRole("button", { name: "Scan folders", exact: true }).click();
      const folderChooser = page.waitForEvent("filechooser");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Choose folder", exact: true })
        .click();
      await (await folderChooser).setFiles(skillFolder);
      await expect(page.getByRole("dialog").getByRole("checkbox")).toHaveCount(2);
      await expect(
        page.getByRole("dialog").getByRole("button", { name: "Import 2 skills", exact: true }),
      ).toBeEnabled();
      await capture(page, info, "scan", true);
      await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
      await page.getByRole("button", { name: "Edit skill Read an exit code", exact: true }).click();
      await capture(page, info, "skill-edit", true);
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Delete skill Read an exit code", exact: true })
        .click();
      await capture(page, info, "skill-remove", true);
      await page.keyboard.press("Escape");
      await page.goto("/agents/verifier/edit");
      if (width < 760) {
        await expect(
          page.getByRole("button", { name: "Move skill 2 up", exact: true }).locator(".."),
        ).toHaveCSS("opacity", "1");
        await expect(page.locator("summary[aria-label=Execution]").first()).toHaveCSS(
          "opacity",
          "1",
        );
      }
      await capture(page, info, "agent-edit");
      await page.goto("/agents/verifier/delete");
      await capture(page, info, "agent-delete");
      await page.goto("/agent-new");
      await expect(page.getByRole("heading", { name: /^New Bot/ })).toBeVisible();
      await capture(page, info, "agent-new");
      expect(errors).toEqual([]);
    });
  }
}

for (const theme of ["light", "dark"] as const) {
  test(`Agents narrow Chinese ${theme} 320`, async ({ page, skillFolder }, info) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/agents");
    await setLanguage(page, "zh-CN");
    await setTheme(page, theme);
    const overlay = page.getByRole("button", { name: "关闭导航", exact: true });
    if (await overlay.isVisible()) await overlay.click({ position: { x: 310, y: 100 } });
    await expect
      .poll(() =>
        page
          .locator('[class~="group/workspace-sidebar"]')
          .evaluate((e) => e.getBoundingClientRect().right),
      )
      .toBeLessThanOrEqual(1);
    await capture(page, info, "zh-list");
    await page.goto("/agents/verifier/edit");
    await capture(page, info, "zh-edit");
    await page.goto("/agents/verifier");
    await capture(page, info, "zh-detail");
    await page.getByRole("button", { name: "扫描文件夹", exact: true }).click();
    await chooseSkillFolder(page, skillFolder);
    await expect(page.getByRole("dialog").getByRole("checkbox")).toHaveCount(2);
    await capture(page, info, "zh-scan", true);
  });
}
