import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { setLanguage, setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
async function post(request: APIRequestContext, path: string, data: unknown) {
  const { token } = await (await request.get("/api/session")).json();
  const response = await request.post(path, {
    headers: {
      Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
      "X-Flowcraft-Token": token,
    },
    data,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}
test.beforeEach(async ({ request }) => {
  const current = await (await request.get("/api/state")).json();
  await post(request, "/api/state", {
    state: structuredClone(defaults),
    expectedRevision: current.revision,
  });
});
test("History routes, nested layouts, light/dark and react-i18next persist across refresh", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/workflows/bugfix");
  await expect(page.locator('[class~="group/workspace-contract-row"]')).toHaveCount(7);
  await setTheme(page, "light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await setLanguage(page, "zh-CN");
  await expect(page.getByRole("button", { name: "新建项目", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Bot", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await setLanguage(page, "en");
  await page.getByRole("button", { name: "Edit steps", exact: true }).first().click();
  await expect(page).toHaveURL(/\/workflows\/bugfix\/edit$/);
  await expect(page.getByLabel("Step name", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Step name", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "404 · Page not found" })).toBeVisible();
});
test("executable Skill editor persists without MCP configuration entry", async ({ page }) => {
  await page.goto("/agents/locator/edit");
  await expect(page.getByRole("button", { name: "Configure MCP servers" })).toHaveCount(0);
  await page.getByRole("button", { name: /Add skill — name it/ }).click();
  await page.getByLabel("Skill 3 name", { exact: true }).fill("Explicit command check");
  await page.locator('summary[aria-label="Execution"]').last().click();
  await page
    .getByRole("combobox", { name: "Execution", exact: true })
    .last()
    .selectOption("command");
  await expect(page.getByLabel("Command · JSON argument array")).toBeVisible();
  await page.getByRole("button", { name: /Save Bot/ }).click();
  // Saving persists to SQLite before navigation; wait before testing a deep-link refresh.
  await expect(page).toHaveURL(/\/agents\/locator$/);
  await page.reload();
  await page.getByRole("button", { name: "Edit Bot", exact: true }).first().click();
  await page.locator('summary[aria-label="Execution"]').last().click();
  await expect(page.getByLabel("Command · JSON argument array")).toBeVisible();
});
test("project → custom step → preview → execute → actual command artifact", async ({
  page,
  request,
}, testInfo) => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "flowtory-ui-")));
  try {
    execFileSync("git", ["init", "-q", repo]);
    writeFileSync(join(repo, "README.md"), "Disposable project\n");
    writeFileSync(
      join(repo, "package.json"),
      JSON.stringify({ scripts: { test: "echo test", check: "echo check", build: "echo build" } }),
    );
    execFileSync("git", ["-C", repo, "add", "."]);
    execFileSync("git", [
      "-C",
      repo,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    const checkCommand = [process.execPath, "-e", 'console.log("browser-real-command")'];
    // Configure the exact command through the editor: run consent cannot raise an agent's ceiling.
    await page.goto("/agents/verifier/edit");
    await page.getByRole("button", { name: "Add Allowlist", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Allowlist", exact: true })
      .fill(checkCommand.join(" "));
    await page.getByRole("textbox", { name: "Allowlist", exact: true }).press("Enter");
    await page.getByRole("button", { name: /Save Bot/ }).click();
    await expect(page).toHaveURL(/\/agents\/verifier$/);
    await page.goto("/workflows");
    await page.getByRole("button", { name: "New project", exact: true }).first().click();
    const transfer = await page.evaluateHandle((path) => {
      const data = new DataTransfer();
      data.setData("text/uri-list", "file://" + path);
      return data;
    }, repo);
    await page
      .getByRole("button", { name: "Choose folder", exact: true })
      .dispatchEvent("drop", { dataTransfer: transfer });
    await page.getByLabel("Project name", { exact: true }).fill("Browser fixture");
    await page.getByRole("button", { name: "Add project", exact: true }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await page.goto("/workflows");
    await page.getByRole("button", { name: /New workflow — start/ }).click();
    await page.getByLabel("WORKFLOW NAME", { exact: true }).fill("Browser checks");
    await page.getByRole("button", { name: "Create draft", exact: true }).click();
    await expect(page).toHaveURL(/\/workflows\/[^/]+\/edit$/);
    await page.getByLabel("Workflow name", { exact: true }).fill("Browser checks");
    // Build the entire executable definition through the editor, without injecting API state.
    for (let i = 0; i < 3; i++)
      await page.getByRole("button", { name: "Remove step", exact: true }).click();
    await page.getByLabel("Step name", { exact: true }).fill("Run actual command");
    await page.getByRole("combobox", { name: "Operation", exact: true }).selectOption("command");
    await page.getByRole("radio", { name: /No extra step gate/ }).check();
    await page
      .getByRole("textbox", { name: /Config ·/ })
      .fill(
        JSON.stringify({ argv: [process.execPath, "-e", "console.log('browser-preparation')"] }),
      );
    await page.getByRole("button", { name: "Add step", exact: true }).click();
    await page.getByLabel("Step name", { exact: true }).fill("Acceptance checks");
    await page.getByRole("combobox", { name: "Operation", exact: true }).selectOption("testgen");
    await page.getByRole("combobox", { name: "Bot", exact: true }).selectOption("verifier");
    await page.getByRole("button", { name: /Save as v1/ }).click();
    await expect(page).toHaveURL(/\/workflows\/[^/]+$/);
    await page.reload();
    await expect(page.getByRole("heading", { name: /Browser checks/ })).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Start run", exact: true }).click();
    await page.getByLabel("Task description").fill("Verify this project");
    await page.getByRole("button", { name: "Add condition", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Condition 1", exact: true })
      .fill("Command runs in the checkout");
    await page.getByRole("button", { name: "Add command", exact: true }).click();
    await page
      .getByLabel("Custom command · JSON argument array")
      .fill(JSON.stringify(checkCommand));
    await page.getByRole("button", { name: "Add executable check", exact: true }).click();
    await expect(page.locator("#run-start-status")).toContainText("Preview required");
    await expect(
      page.getByLabel("I confirm these commands and their side effects."),
    ).toBeDisabled();
    await expect(page.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Preview this run" }).click();
    await expect(page.locator("#run-start-status")).toContainText("Preview ready");
    await page.getByLabel("I confirm these commands and their side effects.").check();
    await page.getByRole("button", { name: "Start run", exact: true }).click();
    await expect(page).toHaveURL(/\/runs\/run-/);
    await expect(page.getByRole("heading", { name: "Verify this project" })).toBeVisible();
    await expect(page.getByTestId("approval-operation")).toContainText("browser-preparation");
    await expect(page.getByTestId("approval-operation")).not.toContainText("browser-real-command");
    await page.getByRole("button", { name: "Approve and continue" }).click();
    await expect(page.getByText("Execution: Finished")).toBeVisible({ timeout: 15000 });
    const commandArtifact = page
      .locator("button[class~='group/workspace-artifact-link']")
      .filter({ has: page.getByText("command", { exact: true }) });
    await expect(commandArtifact).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Verify this project" })).toBeVisible();
    const id = page.url().split("/").at(-1);
    const detail = await (await request.get("/api/runs/" + id)).json();
    expect(
      detail.input.workflow.agents.find((agent: { id: string }) => agent.id === "verifier")
        .allowlist,
    ).toContain(checkCommand.join(" "));
    expect(detail.evidence[0].passed).toBe(true);
    expect(detail.evidence[0].output).toContain("browser-real-command");
    expect(detail.outcome).toBe("review");
    const runUrl = page.url();
    await commandArtifact.click();
    await expect(page).toHaveURL(/\/artifacts\/artifact-/);
    await expect(page.getByRole("navigation", { name: "ARTIFACTS", exact: true })).toBeVisible();
    await expect(page.getByText("browser-real-command", { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await setTheme(page, "light");
    const rail = page.getByTestId("artifact-rail");
    const sheet = page.getByTestId("artifact-sheet");
    expect(Math.round((await rail.boundingBox())!.width)).toBe(236);
    expect(Math.round((await sheet.boundingBox())!.width)).toBe(900);
    expect(Math.round((await sheet.boundingBox())!.height)).toBe(808);
    expect(Math.round((await page.getByTestId("artifact-provenance").boundingBox())!.width)).toBe(
      238,
    );
    await expect(page.getByTestId("artifact-run-strip")).toBeVisible();
    await sheet.getByRole("button", { name: /^Source/ }).click();
    await expect(sheet.getByTestId("artifact-document")).toContainText('"argv"');
    await sheet.getByRole("button", { name: /^History/ }).click();
    await expect(sheet).toContainText("Only saved records of this file");
    await sheet.getByRole("button", { name: "Rendered", exact: true }).click();
    await page.screenshot({
      path: testInfo.outputPath("21-artifact-viewer-light.png"),
      animations: "disabled",
    });
    await setTheme(page, "dark");
    await page.screenshot({
      path: testInfo.outputPath("21-artifact-viewer-dark.png"),
      animations: "disabled",
    });
    await rail.getByRole("button", { name: "Collapse artifact index" }).click();
    await expect(rail).toHaveCount(0);
    await sheet.getByRole("button", { name: "Show artifact index" }).click();
    await expect(rail).toBeVisible();

    await page.reload();
    await expect(page.getByRole("navigation", { name: "ARTIFACTS", exact: true })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(runUrl);
    await setTheme(page, "light");
    const firstStep = page.locator("[data-timeline-step]").first();
    await firstStep.click();
    await expect(firstStep).toHaveAttribute("aria-pressed", "true");
    const inspector = page.getByRole("region", { name: "Step inspector", exact: true });
    await expect(inspector).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Run process", { exact: true })).toBeVisible();
    await expect(page.getByText("DURATION", { exact: true })).toBeVisible();
    await expect(page.getByTestId("step-definition")).toContainText("IN THE DEFINITION · STEP 01");
    await expect(inspector.getByRole("button", { name: /^Overview/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(Math.round((await firstStep.boundingBox())!.height)).toBe(54);
    expect(Math.round((await inspector.boundingBox())!.width)).toBe(460);
    await page.screenshot({
      path: testInfo.outputPath("step-inspector-light.png"),
      fullPage: true,
    });
    await setTheme(page, "dark");
    await expect(inspector).toBeVisible();
    await expect(firstStep).toHaveCSS("background-color", "rgb(27, 35, 16)");
    await page.screenshot({
      path: testInfo.outputPath("step-inspector-dark.png"),
      fullPage: true,
      animations: "disabled",
    });
    await inspector.getByRole("button", { name: "Next step", exact: true }).click();
    await expect(page.locator("[data-timeline-step]").nth(1)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page
      .getByRole("region", { name: "Step inspector", exact: true })
      .getByRole("button", { name: "Previous step", exact: true })
      .click();
    await page.getByRole("button", { name: "Resize drawer" }).press("ArrowLeft");
    expect(Math.round((await inspector.boundingBox())!.width)).toBe(480);
    await firstStep.press("ArrowDown");
    await expect(page.locator("[data-timeline-step]").nth(1)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: /Open full trace/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Run event trace");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(inspector).toHaveCount(0);
    await page.getByRole("button", { name: "Record effort and reuse" }).click();
    await page.getByLabel("Total hands-on minutes").fill("12.5");
    await page.getByRole("button", { name: "Save declaration" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    const annotated = await (await request.get("/api/runs/" + id)).json();
    expect(annotated.record.humanMinutes).toBe(12.5);
    expect(annotated.input.humanMinutes).toBeNull();

    expect(detail.input.workflow.steps[0].title).toBe("Run actual command");
    await page.getByRole("button", { name: "Repair failures and retry", exact: true }).click();
    await expect(page.getByLabel("Task description")).toHaveValue(/Repair source run/);
    await page.reload();
    await expect(page.getByLabel("Task description")).toHaveValue(/Verify this project/);
    await expect(page.getByLabel("Task description")).toHaveValue(/Repair source run/);
    await expect(page.getByRole("combobox", { name: "Workflow", exact: true })).toHaveValue(
      detail.input.workflow.id,
    );
    await expect(page.getByRole("textbox", { name: "Condition 1", exact: true })).toHaveValue(
      "Command runs in the checkout",
    );
    await expect(page.getByRole("button", { name: "Start run", exact: true })).toBeDisabled();
    await expect(
      page.getByLabel("I confirm these commands and their side effects."),
    ).not.toBeChecked();
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
test("mobile contracts remain readable without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workflows/bugfix");
  await expect(page.locator('[class~="group/workspace-contract-row"]')).toHaveCount(7);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bots", exact: true, level: 1 })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});

test("Task Markdown preview, pasted images and explicitly selected project checks", async ({
  page,
  request,
}) => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "flowtory-scripts-")));
  test.info().annotations.push({
    type: "fixture",
    description: "Deterministic package scripts; no model run",
  });
  try {
    execFileSync("git", ["init", "-q", repo]);
    writeFileSync(
      join(repo, "package.json"),
      JSON.stringify({
        packageManager: "pnpm@10.0.0",
        scripts: {
          test: "echo test",
          "test:unit": "echo unit",
          build: "echo build",
          dev: "echo dev",
        },
      }),
    );
    execFileSync("git", ["-C", repo, "add", "."]);
    execFileSync("git", [
      "-C",
      repo,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    const current = await (await request.get("/api/state")).json();
    const state = structuredClone(defaults);
    state.projects = [
      {
        id: "scripts-fixture",
        name: "Scripts fixture",
        source: { kind: "local", localPath: repo },
      },
    ];
    await post(request, "/api/state", { state, expectedRevision: current.revision });
    await page.goto("/new");
    await page.locator("summary").filter({ hasText: "Other available checks" }).click();
    await expect(
      page.getByRole("checkbox", { name: 'test ["pnpm","run","test"]', exact: true }),
    ).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: /test:unit/ })).not.toBeChecked();
    const task = page.getByLabel("Task description");
    await task.fill("## Expected behavior\n\n**Keep formatting**");
    await task.evaluate((element) => {
      const bytes = Uint8Array.from(
        atob(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        ),
        (c) => c.charCodeAt(0),
      );
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([bytes], "screenshot.png", { type: "image/png" }));
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", { value: clipboardData });
      element.dispatchEvent(event);
    });
    await expect(task).toHaveValue(/task-image:1/);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Expected behavior" })).toBeVisible();
    await expect(page.getByRole("img", { name: "screenshot.png" })).toBeVisible();
    await page.getByRole("checkbox", { name: 'test ["pnpm","run","test"]', exact: true }).check();
    await expect(
      page.getByRole("checkbox", { name: 'test ["pnpm","run","test"]', exact: true }).first(),
    ).toBeChecked();
    await page.getByRole("checkbox", { name: 'build ["pnpm","run","build"]', exact: true }).check();
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("account menu follows the grouped Pen design and opens preferences without navigating", async ({
  page,
}) => {
  await page.goto("/workflows");
  await setLanguage(page, "zh-CN");
  const navigation = page.getByRole("navigation");
  await expect(navigation.getByRole("button", { name: "项目", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "账户菜单", exact: true }).click();
  await expect(page.getByTestId("account-design")).toContainText("会话");
  await expect(page.getByRole("button", { name: "切换账户", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "个人资料与偏好", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows$/);
  await expect(page.getByTestId("preferences-design")).toBeVisible();
  await expect(page.getByRole("button", { name: "外观", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("removed projects route resolves to the not found page", async ({ page }) => {
  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "404 · Page not found" })).toBeVisible();
  await expect(
    page.getByRole("navigation").getByRole("button", { name: "Projects", exact: true }),
  ).toHaveCount(0);
});

test("Pen 20–23 dialogs, exact sizes, preference commit and shortcuts", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/workflows");
  await setTheme(page, "light");
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page
    .getByTestId("account-design")
    .screenshot({ path: testInfo.outputPath("20-account.png") });
  await page.getByRole("button", { name: "Keyboard shortcuts", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(page.getByTestId("shortcuts-design")).toBeVisible();
  expect(Math.round((await dialog.boundingBox())!.width)).toBe(680);
  await expect(dialog.getByRole("tablist")).toHaveCount(0);
  await expect(dialog).toContainText("WORKFLOW EDITOR");
  await dialog.screenshot({ path: testInfo.outputPath("21-shortcuts.png") });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("button", { name: "Account menu", exact: true })).toBeFocused();
  await page.keyboard.press("Control+KeyK");
  await page.keyboard.press("Control+KeyS");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+KeyB");
  await expect(page.getByRole("button", { name: "Expand sidebar", exact: true })).toBeVisible();
  await page.keyboard.press("Control+KeyB");
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: "Profile and preferences", exact: true }).click();
  await expect(page.getByTestId("preferences-design")).toBeVisible();
  expect(Math.round((await dialog.boundingBox())!.width)).toBe(860);
  expect(Math.round((await dialog.boundingBox())!.height)).toBe(582);
  expect(Math.round((await dialog.getByRole("navigation").boundingBox())!.width)).toBe(208);
  for (const toggle of await dialog.getByRole("switch").all()) {
    expect(Math.round((await toggle.boundingBox())!.width)).toBe(30);
    expect(
      await toggle.evaluate((element) => getComputedStyle(element.closest("label")!).marginTop),
    ).toBe("0px");
  }
  await dialog.screenshot({ path: testInfo.outputPath("22-preferences.png") });
  await dialog.getByRole("radio", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(dialog.getByRole("radio", { name: "Dark", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: "Profile and preferences", exact: true }).click();
  await dialog.getByRole("radio", { name: "Dark", exact: true }).click();
  await dialog.getByRole("switch", { name: "Reduce motion", exact: true }).check();
  await dialog
    .getByRole("switch", { name: "Show project tree in the sidebar", exact: true })
    .uncheck();
  await dialog.getByRole("button", { name: "Compact", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  await expect(page.locator('[class~="group/workspace-project-tree"]')).toBeHidden();
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  expect(Math.round((await dialog.boundingBox())!.width)).toBe(400);
  await expect(dialog).toContainText("0 runs continue");
  await dialog.screenshot({ path: testInfo.outputPath("23-sign-out.png") });
  await dialog.getByRole("button", { name: "Stay signed in", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press("Control+Shift+KeyL");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.goto("/new");
  const task = page.getByLabel("Task description", { exact: true });
  await task.fill("Do not interrupt typing");
  await page.keyboard.press("Control+KeyK");
  await page.keyboard.press("Control+KeyS");
  await expect(dialog).toHaveCount(0);
  await task.evaluate((element) => element.blur());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Control+KeyK");
  await page.keyboard.press("Control+KeyS");
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBeTruthy();
});

test("language settings apply immediately and persist; VS Code sidebar shortcuts work while typing", async ({
  page,
}) => {
  await page.goto("/workflows");
  const openPreferences = async () => {
    await page.getByRole("button", { name: "Account menu", exact: true }).click();
    await page.getByRole("button", { name: "Profile and preferences", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Language", exact: true }).click();
  };
  const dialog = page.getByRole("dialog");
  const topbar = page.locator('[class~="group/workspace-topbar"]');
  await expect(topbar.getByRole("combobox")).toHaveCount(0);
  await openPreferences();
  await dialog.getByLabel("Language", { exact: true }).selectOption("zh-CN");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(dialog.getByRole("heading", { name: "语言", exact: true })).toBeVisible();
  await expect(dialog.getByLabel("语言", { exact: true })).toHaveValue("zh-CN");
  // Dismissing without Done must still retain the immediately applied language.
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await setLanguage(page, "en");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.goto("/new");
  const task = page.getByLabel("Task description", { exact: true });
  await task.fill("Keep my task unchanged");
  await page.keyboard.press("Control+KeyB");
  await expect(page.getByRole("button", { name: "Expand sidebar", exact: true })).toBeVisible();
  await expect(task).toHaveValue("Keep my task unchanged");
  await expect(task).toBeFocused();
  await page.keyboard.press("Control+KeyB");
  await page.keyboard.press("Meta+KeyB");
  await expect(page.getByRole("button", { name: "Expand sidebar", exact: true })).toBeVisible();
  await page.keyboard.press("Meta+KeyB");
  await task.evaluate((element) => element.blur());
  await page.keyboard.press("Control+KeyK");
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press("Control+KeyS");
  await expect(
    page
      .getByTestId("shortcuts-design")
      .getByRole("heading", { name: "Keyboard shortcuts", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.keyboard.press("Meta+KeyK");
  await page.keyboard.press("Meta+KeyS");
  await expect(dialog).toBeVisible();
  const modifier = await page.evaluate(() =>
    /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl",
  );
  await expect(dialog).toContainText(modifier);
});

test("System theme card applies immediately, follows OS changes and persists", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/workflows");
  await setTheme(page, "dark");
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: "Profile and preferences", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio")).toHaveCount(3);
  await dialog.getByRole("radio", { name: "System", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(dialog.getByRole("radio", { name: "System", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await dialog.screenshot({ path: testInfo.outputPath("system-theme.png") });
  await page.keyboard.press("Escape");
  await page.reload();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("flowtory.ui.preferences.v1") || "null").state.theme,
    ),
  ).toBe("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await setTheme(page, "dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
