import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Real browser and local commands, with deterministic project scripts; no model is called.
test("task suggestions are editable, scripts stay optional, and human acceptance binds to the checkout", async ({
  page,
  request,
}, testInfo) => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "flowtory-acceptance-ui-")));
  try {
    execFileSync("git", ["init", "-q", repo]);
    writeFileSync(
      join(repo, "package.json"),
      JSON.stringify({
        scripts: {
          typecheck: "echo types",
          "test:e2e": "echo browser-fixture",
          deploy: "echo must-not-run",
        },
      }),
    );
    execFileSync("git", ["-C", repo, "add", "."]);
    execFileSync("git", [
      "-C",
      repo,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    const state = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
    state.projects = [
      {
        id: "acceptance-fixture",
        name: "Acceptance fixture",
        source: { kind: "local", localPath: repo },
      },
    ];
    const checkStep = state.flows[0].steps.find(
      (s: { operation: string }) => s.operation === "testgen",
    );
    state.flows = [{ ...state.flows[0], steps: [{ ...checkStep, gate: false }] }];
    // Consent confirms a command inside the executor's frozen ceiling; it cannot raise that ceiling.
    const executor = state.agents.find((agent: { id: string }) => agent.id === checkStep.agentId);
    executor.allowlist.push("node -e console.log(123)");
    const current = await (await request.get("/api/state")).json();
    const { token } = await (await request.get("/api/session")).json();
    const saved = await request.post("/api/state", {
      headers: { Origin: process.env.FLOWTORY_E2E_ORIGIN!, "X-Flowcraft-Token": token },
      data: { state, expectedRevision: current.revision },
    });
    expect(saved.ok()).toBeTruthy();
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto("/new");
    await expect(
      page.getByRole("button", { name: "Suggest from task", exact: true }),
    ).toBeDisabled();
    await page
      .getByLabel("Task description")
      .fill("Update the login page button style and API authorization");
    await page.getByRole("button", { name: "Suggest from task", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Rule-based suggestions" }),
    ).toBeVisible();
    await expect(page.getByLabel("Condition 1", { exact: true })).toHaveValue(/affected UI/);
    await expect(page.getByLabel("Condition 3", { exact: true })).toHaveValue(/API inputs/);
    await expect(page.getByTestId("acceptance-card")).toHaveCount(3);
    await expect(
      page.getByRole("heading", { name: "Verification checks", exact: true }),
    ).toHaveCount(0);
    const firstCard = page.getByTestId("acceptance-card").first();
    await expect(firstCard.getByTestId("verification-check")).not.toHaveAttribute("open");
    await firstCard.locator("summary").first().click();
    await expect(firstCard.getByLabel("Command 1", { exact: true })).toHaveValue(
      '["npm","run","test:e2e"]',
    );
    await expect(page.getByText("No check linked", { exact: false })).toHaveCount(1);
    await page
      .getByLabel("Condition 1", { exact: true })
      .fill("The login button displays correctly and the flow works");
    await page.getByRole("button", { name: "Re-suggest · keeps edits", exact: true }).click();
    await expect(page.getByTestId("acceptance-card")).toHaveCount(3);
    await expect(page.getByLabel("Condition 1", { exact: true })).toHaveValue(
      "The login button displays correctly and the flow works",
    );
    await firstCard.locator("summary").first().click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath("run-three-criteria-desktop.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await expect
      .poll(() =>
        page
          .locator('aside[class~="group/workspace-sidebar"]')
          .evaluate((element) => element.getBoundingClientRect().right <= 1),
      )
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("run-three-criteria-mobile.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1100 });
    await firstCard.locator("summary").first().click();
    await page.getByRole("button", { name: "Remove condition 3", exact: true }).click();
    await page.getByRole("button", { name: "Re-suggest · keeps edits", exact: true }).click();
    await expect(page.getByTestId("acceptance-card")).toHaveCount(3);
    await page.getByRole("button", { name: "Remove condition 3", exact: true }).click();
    await page.getByRole("button", { name: "Remove condition 2", exact: true }).click();
    await expect(page.getByLabel("Condition 2", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("verification-plan")).toContainText("Fully covered");
    await page.locator("summary").filter({ hasText: "Other available checks" }).click();
    await expect(page.getByRole("checkbox", { name: /deploy/ })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: /typecheck/ })).toBeChecked();
    await page.getByRole("checkbox", { name: /typecheck/ }).uncheck();
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      audit.violations.map((item) => ({
        id: item.id,
        targets: item.nodes.map((node) => node.target),
      })),
    ).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath("task-verification-plan.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await expect(page.getByRole("combobox", { name: "Project", exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Run context & permissions", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Project", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Run context & permissions", exact: true }).click();
    await page.getByRole("button", { name: "Open navigation", exact: true }).click();
    await expect(page.getByRole("button", { name: "Close navigation", exact: true })).toBeVisible();
    const overlay = page.getByRole("button", { name: "Close navigation", exact: true });
    const overlayBounds = await overlay.boundingBox();
    expect(overlayBounds?.width).toBe(390);
    expect(overlayBounds?.height).toBe(844);
    await overlay.click({ position: { x: 350, y: 100 } });
    await expect
      .poll(() =>
        page
          .locator('aside[class~="group/workspace-sidebar"]')
          .evaluate((element) => element.getBoundingClientRect().right <= 1),
      )
      .toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath("task-verification-plan-mobile.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    // Changing any check after preview requires a new preview and confirmation.
    await page.getByRole("button", { name: "Preview this run", exact: true }).click();
    await expect(page.locator("#run-start-status")).toContainText("Preview ready");
    await page.getByLabel("I confirm these commands and their side effects.").check();
    await firstCard
      .getByLabel("Command 1", { exact: true })
      .fill('["node","-e","console.log(123)"]');
    await firstCard.getByLabel("Command 1", { exact: true }).blur();
    await expect(
      page.getByLabel("I confirm these commands and their side effects."),
    ).not.toBeChecked();
    await expect(page.getByTestId("preview-stale")).toContainText("previous preview is stale");
    await expect(page.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Preview this run", exact: true }).click();
    await expect(page.locator("#run-start-status")).toContainText("Preview ready");
    await page.getByLabel("I confirm these commands and their side effects.").check();
    await page.getByRole("button", { name: "Start run", exact: true }).click();
    await expect(page).toHaveURL(/\/runs\/run-/);
    await expect(page.getByText("Execution: Finished", { exact: true })).toBeVisible();
    const id = page.url().split("/").at(-1);
    let detail = await (await request.get(`/api/runs/${id}`)).json();
    expect(detail.currentOutcome).toBe("review");
    expect(detail.evidence).toHaveLength(1);
    expect(detail.evidence[0].passed).toBe(true);
    expect(detail.evidence[0].output).toContain("123");
    expect(
      detail.input.workflow.agents.find((agent: { id: string }) => agent.id === executor.id)
        .allowlist,
    ).toContain("node -e console.log(123)");
    await page.locator("summary").filter({ hasText: "Record human acceptance" }).click();
    await page
      .getByLabel("Observation and evidence")
      .fill(
        "Inspected the login button and completed the expected flow in this disposable fixture.",
      );
    await page.getByRole("button", { name: "Observed: pass", exact: true }).click();
    await expect
      .poll(async () => (await (await request.get(`/api/runs/${id}`)).json()).currentOutcome)
      .toBe("pass");
    detail = await (await request.get(`/api/runs/${id}`)).json();
    expect(detail.historicalOutcome).toBe("review");
    expect(detail.manualAssessments).toHaveLength(1);
    await page.reload();
    await page.locator("summary").filter({ hasText: "Record human acceptance" }).click();
    await expect(
      page
        .locator("details")
        .filter({ has: page.locator("summary").filter({ hasText: "Record human acceptance" }) })
        .getByText("Inspected the login button", { exact: false }),
    ).toBeVisible();
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("new run design is translated in Chinese and keeps manual planning distinct from evidence", async ({
  page,
}) => {
  const { setLanguage } = await import("./helpers/settings");
  await page.goto("/new");
  await setLanguage(page, "zh-CN");
  await expect(page.getByRole("heading", { name: "开始运行", exact: true })).toBeVisible();
  await expect(page.getByTestId("verification-plan")).toContainText("验证计划");
  await expect(page.getByTestId("verification-plan")).toContainText("尚未推荐");
  await expect(page.getByRole("button", { name: "从任务推荐", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "添加条件", exact: true }).click();
  await page.getByLabel("验收条件 1", { exact: true }).fill("人工确认目标页面符合预期");
  await expect(page.getByTestId("acceptance-card")).toContainText("用户定义");
  await expect(page.getByTestId("acceptance-card")).toContainText("已安排人工观察");
  await expect(page.getByTestId("planned-commands")).toContainText("尚无命令");
});
