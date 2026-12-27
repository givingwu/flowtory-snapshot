import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { resetStudio } from "./helpers/studio";

test.beforeEach(async ({ request }) => resetStudio(request));

for (const theme of ["dark", "light"] as const) {
  test(`WCAG accessibility on the ${theme} workflow`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem("flowtory.theme", theme), theme);
    await page.goto("/workflows/bugfix");
    await expect(page.locator('[class~="group/workspace-contract-row"]')).toHaveCount(7);
    const pageAudit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      pageAudit.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    ).toEqual([]);
  });
}
