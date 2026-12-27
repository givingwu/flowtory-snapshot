import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { openSettings } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
test.beforeEach(async ({ request }) => {
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  expect(
    (
      await request.post("/api/state", {
        headers: {
          Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
          "X-Flowcraft-Token": token,
        },
        data: { state: structuredClone(defaults), expectedRevision: current.revision },
      })
    ).ok(),
  ).toBe(true);
});

// Visibility alone includes the translated offscreen mobile sidebar.
async function openAuditSettings(page: Page) {
  await openSettings(page);
}

/** Check rendered geometry, including clipping ancestors, rather than just aria-checked. */
async function checkSwitch(toggle: Locator, diameter: number) {
  await toggle.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      toggle.evaluate((track) => {
        const thumb = track.querySelector('[data-slot="switch-thumb"]')!;
        const a = track.getBoundingClientRect(),
          b = thumb.getBoundingClientRect();
        const style = getComputedStyle(thumb);
        let unclipped = true;
        for (let parent = thumb.parentElement; parent; parent = parent.parentElement) {
          const css = getComputedStyle(parent),
            box = parent.getBoundingClientRect();
          if (
            ["hidden", "clip", "auto", "scroll"].includes(css.overflowX) &&
            (b.left < box.left - 0.5 || b.right > box.right + 0.5)
          )
            unclipped = false;
          if (
            ["hidden", "clip", "auto", "scroll"].includes(css.overflowY) &&
            (b.top < box.top - 0.5 || b.bottom > box.bottom + 0.5)
          )
            unclipped = false;
        }
        return {
          width: b.width,
          height: b.height,
          inside: b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom,
          unclipped,
          visible:
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
            style.backgroundColor !== getComputedStyle(track).backgroundColor,
        };
      }),
    )
    .toMatchObject({
      width: diameter,
      height: diameter,
      inside: true,
      unclipped: true,
      visible: true,
    });
}

for (const width of [1440, 390]) {
  test(`Other Switch pages render fully at ${width}px in both themes and states`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/workflows");
    for (const theme of ["light", "dark"] as const) {
      await openAuditSettings(page);
      await page
        .getByRole("dialog")
        .getByRole("radio", { name: theme === "light" ? "Light" : "Dark", exact: true })
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const dialog = page.getByTestId("preferences-design");
      await expect(dialog.getByRole("switch")).toHaveCount(3);
      for (const toggle of await dialog.getByRole("switch").all()) {
        for (const checked of [true, false]) {
          await toggle.setChecked(checked);
          await checkSwitch(toggle, 14);
        }
      }
      await dialog.screenshot({ path: testInfo.outputPath(`settings-${theme}-${width}.png`) });
      await page.keyboard.press("Escape");
      await page.goto("/new");
      if (!(await page.getByRole("switch").count()))
        await page.getByRole("button", { name: "Add condition", exact: true }).click();
      expect(await page.getByRole("switch").count()).toBeGreaterThan(0);
      for (const toggle of await page.getByRole("switch").all()) {
        for (const checked of [true, false]) {
          await toggle.setChecked(checked);
          await checkSwitch(toggle, 12);
        }
      }
      await page
        .getByTestId("acceptance-card")
        .first()
        .screenshot({ path: testInfo.outputPath(`acceptance-${theme}-${width}.png`) });
      // A full reload resets only this disposable browser fixture between themes.
      await page.goto("/workflows");
    }
  });
}
