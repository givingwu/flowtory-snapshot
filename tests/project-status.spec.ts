import { expect, test } from "@playwright/test";

// Deterministic run updates, not real-model execution.
test("projects only show green unread updates and reserve aligned space", async ({
  page,
  request,
}) => {
  const state = await (await request.get("/api/v1/state")).json();
  const projects = ["one", "two"].map((id) => ({
    id,
    name: `Project ${id}`,
    source: { kind: "local", localPath: `/fixture/${id}` },
  }));
  await page.route("**/api/v1/state", (route) =>
    route.fulfill({ json: { ...state, value: { ...state.value, projects } } }),
  );
  let finished = false;
  await page.route("**/api/runs", (route) =>
    route.fulfill({
      json: {
        runs: [
          {
            id: "run-one",
            projectId: "one",
            task: "Fixture",
            status: finished ? "completed" : "running",
            outcome: finished ? "pass" : null,
            startedAt: "2026-11-23T02:00:00Z",
            endedAt: finished ? "2026-11-23T02:01:00Z" : null,
          },
        ],
        statuses: { "run-one": finished ? "completed" : "running" },
      },
    }),
  );
  await page.goto("/workflows");
  const first = page.getByRole("button", { name: "Project one", exact: true });
  const second = page.getByRole("button", { name: "Project two", exact: true });
  const dot = first.locator("[data-project-updated]");
  await expect(dot).toHaveAttribute("data-project-updated", "false");
  await expect(second.locator("[data-project-updated]")).toHaveAttribute(
    "data-project-updated",
    "false",
  );
  const before = await first.locator("span").last().boundingBox();
  finished = true;
  await expect(dot).toHaveAttribute("data-project-updated", "true", { timeout: 10000 });
  await expect(dot).toHaveClass(/bg-success/);
  const after = await first.locator("span").last().boundingBox();
  expect(after?.x).toBe(before?.x);
  expect((await dot.boundingBox())?.width).toBe(5);
  await first.click();
  await expect(page).toHaveURL(/runs\?project=one/);
  await expect(dot).toHaveAttribute("data-project-updated", "false");
  await expect(first.locator("..")).toHaveCSS("height", "28px");
});
