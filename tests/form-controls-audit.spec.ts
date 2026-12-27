import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { chooseSkillFolder } from "./helpers/skill-folder";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
let root: string;
test.beforeEach(async ({ request }) => {
  root = mkdtempSync(join(tmpdir(), "flowtory-form-controls-"));
  mkdirSync(join(root, "skills", "sample"), { recursive: true });
  writeFileSync(
    join(root, "skills", "sample", "SKILL.md"),
    "# Checkbox fixture\n\nRead only selected files.",
  );
  const state = structuredClone(defaults);
  state.projects = ["one", "two"].map((id) => {
    const path = join(root, id);
    mkdirSync(path);
    return { id, name: `Control fixture ${id}`, source: { kind: "local", localPath: path } };
  });
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  expect(
    (
      await request.post("/api/state", {
        headers: {
          Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
          "X-Flowcraft-Token": token,
        },
        data: { state, expectedRevision: current.revision },
      })
    ).ok(),
  ).toBe(true);
});
test.afterEach(() => rmSync(root, { recursive: true, force: true }));

async function openPreferences(page: Page) {
  const account = page.locator('[class~="group/workspace-user"]');
  const box = await account.boundingBox();
  if (box && box.x < 0)
    await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  await account.click();
  await page
    .getByTestId("account-design")
    .getByRole("button", { name: "Profile and preferences", exact: true })
    .click();
  await expect(page.getByTestId("preferences-design")).toBeVisible();
}
async function inspect(scope: Locator) {
  // sr-only inputs intentionally delegate their visible UI to an associated label.
  for (const input of await scope
    .locator(
      "input[type=checkbox]:visible, input[type=radio]:visible, [data-slot=checkbox]:visible",
    )
    .all()) {
    if ((await input.getAttribute("class"))?.includes("sr-only")) continue;
    await input.scrollIntoViewIfNeeded();
    const metrics = await input.evaluate((element) => {
      const rect = element.getBoundingClientRect(),
        css = getComputedStyle(element);
      return {
        width: rect.width,
        height: rect.height,
        padding: parseFloat(css.paddingLeft) + parseFloat(css.paddingRight),
      };
    });
    expect(metrics.width).toBeGreaterThanOrEqual(10);
    expect(metrics.height).toBeGreaterThanOrEqual(10);
    expect(metrics.width).toBeLessThanOrEqual(24);
    expect(metrics.padding).toBe(0);
    const originallyChecked = await input.isChecked();
    if (!(await input.isDisabled())) {
      await input.check();
      await expect(input).toBeChecked();
    }
    const indicator = input.locator("[data-slot=checkbox-indicator] svg");
    if (await indicator.count()) {
      const a = (await input.boundingBox())!,
        b = (await indicator.boundingBox())!;
      expect(b.width).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(a.x);
      expect(b.x + b.width).toBeLessThanOrEqual(a.x + a.width);
      expect(b.y).toBeGreaterThanOrEqual(a.y);
      expect(b.y + b.height).toBeLessThanOrEqual(a.y + a.height);
    }
    if (
      !(await input.isDisabled()) &&
      (await input.getAttribute("type")) !== "radio" &&
      !originallyChecked
    )
      await input.uncheck();
  }
  for (const select of await scope.locator("select:visible").all()) {
    await select.scrollIntoViewIfNeeded();
    const metrics = await select.evaluate((element) => {
      const css = getComputedStyle(element),
        box = element.getBoundingClientRect();
      const icon = element.parentElement
        ?.querySelector("[data-slot=native-select-icon]")
        ?.getBoundingClientRect();
      return {
        html: element.outerHTML,
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        icon: icon ? { x: icon.x, y: icon.y, width: icon.width, height: icon.height } : null,
        width: box.width,
        height: box.height,
        font: parseFloat(css.fontSize),
        paddingRight: parseFloat(css.paddingRight),
        iconInside:
          css.opacity === "0" ||
          !icon ||
          (icon.left >= box.left &&
            icon.right <= box.right &&
            icon.top >= box.top &&
            icon.bottom <= box.bottom),
        color: css.color,
        background: css.backgroundColor,
      };
    });
    expect(metrics.width).toBeGreaterThan(30);
    expect(metrics.height).toBeGreaterThanOrEqual(metrics.font + 2);
    expect(metrics.paddingRight).toBeGreaterThanOrEqual(30);
    expect(metrics.iconInside, JSON.stringify(metrics)).toBe(true);
    expect(metrics.color).not.toBe(metrics.background);
    if (!(await select.isDisabled())) {
      const original = await select.inputValue();
      const alternative = await select
        .locator("option:not([disabled])")
        .evaluateAll(
          (options, value) =>
            options.map((o) => (o as HTMLOptionElement).value).find((v) => v !== value),
          original,
        );
      if (alternative !== undefined) {
        await select.selectOption(alternative);
        await expect(select).toHaveValue(alternative);
        await select.selectOption(original);
      }
    }
  }
}

for (const width of [1440, 390])
  for (const theme of ["light", "dark"] as const) {
    test(`Checkbox Radio Select ${theme} at ${width}px across pages and dialogs`, async ({
      page,
    }, info) => {
      test.setTimeout(45000);
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/home");
      await openPreferences(page);
      await page
        .getByRole("radio", { name: theme === "light" ? "Light" : "Dark", exact: true })
        .click();
      await expect(page.getByRole("radio", { checked: true })).toHaveAccessibleName(
        theme === "light" ? "Light" : "Dark",
      );
      await page.getByRole("dialog").getByRole("button", { name: "Language", exact: true }).click();
      await inspect(page.getByRole("dialog"));
      await page.keyboard.press("Escape");
      for (const route of [
        "/home",
        "/agents",
        "/batches",
        "/workflows/bugfix/edit",
        "/agents/verifier/edit",
        "/agents/verifier/delete",
        "/new",
      ]) {
        await page.goto(route);
        const main = page.getByRole("main");
        await expect(main).toBeVisible();
        await inspect(main);
        if (route === "/batches") {
          await main.locator("[data-slot=checkbox]").first().check();
          await main.screenshot({ path: info.outputPath(`checkbox-${theme}-${width}.png`) });
        }
        if (route === "/new") {
          await page.getByRole("button", { name: "Add condition", exact: true }).click();
          await page.getByRole("button", { name: "Add command", exact: true }).first().click();
          await page
            .getByLabel("Custom command · JSON argument array", { exact: true })
            .fill('["node","--version"]');
          await page.getByRole("button", { name: "Add executable check", exact: true }).click();
          await inspect(main);
        }
      }
      await page.goto("/workflows");
      await page.getByRole("button", { name: "New workflow", exact: true }).first().click();
      await inspect(page.getByRole("dialog"));
      await page
        .getByRole("dialog")
        .screenshot({ path: info.outputPath(`radio-${theme}-${width}.png`) });
      await page.keyboard.press("Escape");
      await page.goto("/workflows/bugfix");
      await page
        .getByRole("main")
        .getByRole("button", { name: "Export .flow", exact: true })
        .click();
      await inspect(page.getByRole("dialog"));
      await page.keyboard.press("Escape");
      await page.goto("/environments");
      await page.getByRole("button", { name: "New environment", exact: true }).click();
      await inspect(page.getByRole("dialog"));
      await page
        .getByRole("dialog")
        .screenshot({ path: info.outputPath(`select-${theme}-${width}.png`) });
      await page.keyboard.press("Escape");
      await page.goto("/agents/verifier");
      await page.getByRole("button", { name: "Scan folders", exact: true }).click();
      const scan = page.getByTestId("skill-scan-dialog");
      await chooseSkillFolder(page, join(root, "skills"));
      await expect(scan.getByRole("checkbox")).toHaveCount(1);
      await inspect(scan);
    });
  }
