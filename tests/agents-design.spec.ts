import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setLanguage, setTheme } from "./helpers/settings";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
test.beforeEach(async ({ request }) => {
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  const response = await request.post("/api/state", {
    headers: {
      Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
      "X-Flowcraft-Token": token,
    },
    data: { state: structuredClone(defaults), expectedRevision: current.revision },
  });
  expect(response.ok()).toBeTruthy();
});

test("duplicating planner preserves its artifact-only MCP scope", async ({ page, request }) => {
  await page.goto("/agents/planner");
  await setLanguage(page, "en");
  await page.getByRole("button", { name: "Duplicate Bot" }).click();
  await page.getByRole("button", { name: "Create Bot", exact: true }).click();
  await expect(page).toHaveURL(/\/agents\/[^/]+$/);
  const state = (await (await request.get("/api/state")).json()).value;
  expect(
    state.agents.find((bot: { name: string }) => bot.name === "planner-copy")?.reactTools,
  ).toEqual(["read_artifact"]);
});

test("Agents design: counts, library, ordering and selected folder import", async ({
  page,
  request,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/agents");
  await setLanguage(page, "en");
  await setTheme(page, "dark");
  await expect(page.getByRole("columnheader", { name: "SKILLS", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "USED IN", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("textbox", { name: "Filter Bots", exact: true }).fill("locator");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("textbox", { name: "Filter Bots", exact: true }).fill("");
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("button", { name: "Skill library", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Locate the bug");
  await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("agents-list.png") });
  await page.goto("/agents/locator/edit");
  await page.getByRole("button", { name: "Move skill 2 up", exact: true }).click();
  await expect(page.getByLabel("Skill 1 name", { exact: true })).toHaveValue("Locate the bug");
  await page.getByRole("button", { name: /Scan folders/ }).click();
  // Only an explicitly selected directory is scanned; no real machine folders are read.
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Choose folder", exact: true })
    .click();
  const picker = await chooser;
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const folder = mkdtempSync(join(tmpdir(), "flowtory-skill-import-"));
  try {
    mkdirSync(join(folder, "example"));
    writeFileSync(
      join(folder, "example", "SKILL.md"),
      "---\nname: imported-proof\n---\n# Proof\nRead selected files only.",
    );
    await picker.setFiles(folder);
    await page.getByRole("button", { name: "Import 1 skills", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("Skill 3 name", { exact: true })).toHaveCount(0);
    expect((await (await request.get("/api/state")).json()).value.skills).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "imported-proof" })]),
    );
    await page.getByRole("button", { name: /Save Bot/ }).click();
    await expect(page).toHaveURL(/\/agents\/locator$/);
    await page.reload();
    await expect(page.getByRole("main")).not.toContainText("imported-proof");
    await expect(page.getByRole("main")).toContainText("RECENT RUNS");
    await page.screenshot({ path: testInfo.outputPath("agents-detail.png") });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("Agents deletion requires an explicit choice and exact name; archive preserves bindings", async ({
  page,
  request,
}, testInfo) => {
  await page.goto("/agents/locator/delete");
  const remove = page.getByRole("button", { name: "Delete Bot", exact: true });
  await expect(remove).toBeDisabled();
  await page.getByLabel("Type “locator” to confirm", { exact: true }).fill("locator");
  await expect(remove).toBeDisabled();
  await page.getByRole("radio", { name: /Leave unassigned/ }).check();
  await expect(remove).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("agents-delete.png"), fullPage: true });
  await page.getByRole("button", { name: "Archive instead", exact: true }).click();
  await expect(page).toHaveURL(/\/agents$/);
  const state = (await (await request.get("/api/state")).json()).value;
  expect(state.agents.find((a: { id: string }) => a.id === "locator").archived).toBe(true);
  expect(state.flows).toEqual(defaults.flows);
  await page.goto("/agents/locator/delete");
  await page.getByRole("radio", { name: /Leave unassigned/ }).check();
  await page.getByLabel("Type “locator” to confirm", { exact: true }).fill("locator");
  await remove.click();
  await expect(page).toHaveURL(/\/agents$/);
  const deleted = (await (await request.get("/api/state")).json()).value;
  expect(deleted.agents.some((a: { id: string }) => a.id === "locator")).toBe(false);
  expect(
    deleted.flows
      .flatMap((f: { steps: { agentId: string }[] }) => f.steps)
      .some((s: { agentId: string }) => s.agentId === "locator"),
  ).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/agents/verifier/delete");
  await expect
    .poll(() => page.locator("body").evaluate((e) => e.scrollWidth <= window.innerWidth))
    .toBe(true);
});

test("New Bot uses header actions, token tools and an independent blank contract", async ({
  page,
  request,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/agents");
  await setTheme(page, "dark");
  await page.getByRole("button", { name: "New Bot", exact: true }).click();
  await expect(page).toHaveURL(/\/agent-new$/);
  await page.getByRole("radio", { name: /Blank Bot/ }).check();
  await page.getByLabel("Name", { exact: true }).fill("browser-agent");
  await page
    .getByLabel("Purpose", { exact: true })
    .fill("A disposable browser acceptance contract");
  await page.getByRole("button", { name: "Add Tools", exact: true }).click();
  await page.getByLabel("Tools", { exact: true }).fill("read");
  await page.getByLabel("Tools", { exact: true }).press("Enter");
  await page.getByLabel("Context", { exact: true }).fill("isolated");
  await page.getByRole("button", { name: /Add skill — name it/ }).click();
  await page.getByLabel("Skill 1 name", { exact: true }).fill("Read context");
  await page.screenshot({ path: testInfo.outputPath("agents-new.png"), fullPage: true });
  await expect(
    page.locator("header").getByRole("button", { name: "Create Bot", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create Bot", exact: true }).click();
  await expect(page).toHaveURL(/\/agents\/[^/]+$/);
  const state = (await (await request.get("/api/state")).json()).value;
  const created = state.agents.find((a: { name: string }) => a.name === "browser-agent");
  expect(created.version).toBe(1);
  expect(created.tools).toEqual(["read"]);
  expect(created.skills[0].name).toBe("Read context");
  await setLanguage(page, "zh-CN");
  await setTheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("main")).toContainText("近期运行");
  await expect
    .poll(() => page.locator("body").evaluate((e) => e.scrollWidth <= window.innerWidth))
    .toBe(true);
});

test("Agent detail columns persist skill switches, edits and removal as new versions", async ({
  page,
  request,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/agents/verifier");
  await setLanguage(page, "en");
  await setTheme(page, "light");
  const toggle = page.getByRole("switch", {
    name: "Enable skill Run an approved command",
    exact: true,
  });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  const saved = (await (await request.get("/api/state")).json()).value.agents.find(
    (a: { id: string }) => a.id === "verifier",
  );
  expect(saved.version).toBe(
    defaults.agents.find((a: { id: string }) => a.id === "verifier").version + 1,
  );
  expect(saved.skills[0].enabled).toBe(false);
  await page.getByRole("button", { name: "Edit skill Read an exit code", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Skill name", { exact: true }).fill("Read actual exit status");
  await dialog.getByRole("button", { name: "Save skill", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("Read actual exit status");
  await page
    .getByRole("button", { name: "Delete skill Read actual exit status", exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove skill", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("Read actual exit status");
  await page.getByRole("button", { name: /New routine —/ }).click();
  await dialog.getByLabel("Skill name", { exact: true }).fill("Independent instructions");
  await dialog
    .getByLabel("Instructions", { exact: true })
    .fill("Read the supplied evidence and report limitations.");
  await dialog.getByRole("button", { name: "Save skill", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("Independent instructions");
  await expect(page.getByRole("button", { name: "Scan folders", exact: true })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("agent-detail-columns-light.png"),
    fullPage: true,
  });
  await setTheme(page, "dark");
  await page.screenshot({
    path: testInfo.outputPath("agent-detail-columns-dark.png"),
    fullPage: true,
  });
});

test("Agent editor matches compact columns, source selection and draggable skills", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/agents");
  await setLanguage(page, "en");
  await setTheme(page, "light");
  await page.getByRole("button", { name: "New Bot", exact: true }).click();
  const editor = page.getByTestId("agent-editor-design");
  await expect(editor.getByRole("radiogroup")).toBeVisible();
  await expect(editor.getByRole("radio")).toHaveCount(3);
  await editor.getByRole("radio", { name: /Copy of locator/ }).check();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("locator-copy");
  const originalFirst = await page.getByLabel("Skill 1 name", { exact: true }).inputValue();
  const originalSecond = await page.getByLabel("Skill 2 name", { exact: true }).inputValue();
  await page
    .getByRole("button", { name: "Drag skill 1 to reorder", exact: true })
    .dragTo(editor.getByRole("group", { name: originalSecond, exact: true }));
  await expect(page.getByLabel("Skill 1 name", { exact: true })).toHaveValue(originalSecond);
  await expect(page.getByLabel("Skill 2 name", { exact: true })).toHaveValue(originalFirst);
  await expect(editor.locator("aside")).toHaveCSS("width", "344px");
  await expect(page.getByLabel("Name", { exact: true })).toHaveCSS("height", "28px");
  await page.screenshot({
    path: testInfo.outputPath("agent-editor-compact-light.png"),
    fullPage: true,
  });
  await editor.getByRole("radio", { name: /Blank Bot/ }).check();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Skill 1 name", { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.locator("body").evaluate((element) => element.scrollWidth <= innerWidth))
    .toBe(true);
});

test("Skill dialogs preview scans, block duplicate import and discard cancelled edits", async ({
  page,
  request,
}, testInfo) => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const folder = mkdtempSync(join(tmpdir(), "flowtory-skill-dialog-"));
  const text =
    "---\nname: code-review\ndescription: Review the selected diff\n---\nReview the diff.\n\nKeep assertions intact.";
  mkdirSync(join(folder, "code-review"));
  writeFileSync(join(folder, "code-review", "SKILL.md"), text);
  try {
    await page.goto("/agents/verifier");
    await setTheme(page, "light");
    const initial = (await (await request.get("/api/state")).json()).value;
    await page.getByRole("button", { name: "Scan folders", exact: true }).click();
    const scan = page.getByTestId("skill-scan-dialog");
    await expect(scan.getByRole("button", { name: "Scan path", exact: true })).toHaveCount(0);
    await expect(scan.locator("#skill-scan-path")).toHaveCount(0);
    const chooser = page.waitForEvent("filechooser");
    await scan.getByRole("button", { name: "Choose folder", exact: true }).click();
    await (await chooser).setFiles(folder);
    await expect(scan.getByRole("checkbox")).toHaveCount(1);
    await expect(scan.getByRole("checkbox")).toBeChecked();
    expect((await (await request.get("/api/state")).json()).value.agents).toEqual(initial.agents);
    await scan.screenshot({ path: testInfo.outputPath("skills-scan.png") });
    await scan.getByRole("button", { name: "Import 1 skills", exact: true }).click();
    await expect(scan).toHaveCount(0);
    await page.getByRole("button", { name: "Scan folders", exact: true }).click();
    const repeatedChooser = page.waitForEvent("filechooser");
    await scan.getByRole("button", { name: "Choose folder", exact: true }).click();
    await (await repeatedChooser).setFiles(folder);
    await expect(scan.getByRole("checkbox")).toBeDisabled();
    await expect(scan).toContainText("already in the library");
    await scan.getByRole("button", { name: "Cancel", exact: true }).click();
    const imported = (await (await request.get("/api/state")).json()).value;
    expect(imported.agents).toEqual(initial.agents);
    expect(imported.skills).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "code-review" })]),
    );
    await expect(
      page.getByRole("button", { name: "Edit skill code-review", exact: true }),
    ).toHaveCount(0);
    expect(readFileSync(join(folder, "code-review", "SKILL.md"), "utf8")).toBe(text);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("Switch thumb remains visible and inside its track in both states and themes", async ({
  page,
}, testInfo) => {
  await page.goto("/agents/verifier");
  const toggle = page.getByRole("switch", {
    name: "Enable skill Run an approved command",
    exact: true,
  });

  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const checked of [true, false]) {
      await toggle.setChecked(checked);
      await expect(toggle).toBeEnabled();
      await expect
        .poll(async () =>
          toggle.evaluate((track) => {
            const thumb = track.querySelector('[data-slot="switch-thumb"]')!;
            const a = track.getBoundingClientRect(),
              b = thumb.getBoundingClientRect();
            const style = getComputedStyle(thumb);
            return {
              width: b.width,
              height: b.height,
              inside:
                b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom,
              visible:
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
                style.backgroundColor !== getComputedStyle(track).backgroundColor,
            };
          }),
        )
        .toMatchObject({ width: 12, height: 12, inside: true, visible: true });
      await toggle.screenshot({ path: testInfo.outputPath(`switch-${theme}-${checked}.png`) });
    }
  }
});

test("Runtime is edited on agents and inherited read-only by workflow steps", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/agents/locator/edit");
  await setLanguage(page, "en");
  await page.getByRole("combobox", { name: "Runtime", exact: true }).selectOption("claude");
  await page.getByRole("textbox", { name: "Model", exact: true }).fill("fixture-model");
  await expect(page.getByRole("main")).toContainText("mapped per machine · frozen per run");
  await page.getByRole("button", { name: /Save Bot/ }).click();
  await expect(page).toHaveURL(/\/agents\/locator$/);
  await expect(page.getByRole("main")).toContainText(
    "Claude Code CLI · Model: fixture-model · mapped per machine",
  );
  await page.goto("/new");
  await expect(page.getByRole("main")).toContainText(
    "Claude Code CLI + Codex CLI · local — derived from 5 Bots",
  );
  await page.goto("/workflows/bugfix/edit");
  await expect(page.getByRole("main")).toContainText("Claude Code CLI · from locator v3");
  await expect(page.getByRole("main")).toContainText("fixture-model · from locator v3");
  await expect(page.getByRole("combobox", { name: "Runtime", exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Model", exact: true })).toHaveCount(0);
  await page.getByRole("spinbutton", { name: "Timeout (minutes)", exact: true }).fill("0.5");
  await expect(
    page.getByRole("spinbutton", { name: "Timeout (minutes)", exact: true }),
  ).toHaveValue("0.5");
  await page.screenshot({ path: testInfo.outputPath("step-inherited-runtime.png") });
});

test("New Bot deep links restore a draft without editing an existing contract", async ({
  page,
  request,
}) => {
  await page.goto("/agent-new");
  await expect(page.getByRole("heading", { name: /^New Bot/ })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("refresh-safe-agent");
  await page.getByRole("combobox", { name: "Runtime", exact: true }).selectOption("claude");
  await page.reload();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("refresh-safe-agent");
  await expect(page.getByRole("combobox", { name: "Runtime", exact: true })).toHaveValue("claude");
  await page.getByRole("button", { name: "Create Bot", exact: true }).click();
  await expect(page).toHaveURL(/\/agents\/[^/]+$/);
  const state = (await (await request.get("/api/state")).json()).value;
  expect(state.agents).toHaveLength(defaults.agents.length + 1);
  expect(state.agents.find((a: { name: string }) => a.name === "refresh-safe-agent")).toMatchObject(
    { version: 1, runtime: "claude" },
  );
  expect(state.agents.find((a: { id: string }) => a.id === "locator")).toEqual(
    defaults.agents.find((a: { id: string }) => a.id === "locator"),
  );
});

test("Agent remove dialog blocks bound contracts and requires an exact name for unused ones", async ({
  page,
  request,
}) => {
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  const value = structuredClone(current.value);
  value.agents.push({ ...value.agents[0], id: "unused", name: "unused" });
  const saved = await request.post("/api/state", {
    headers: { Origin: process.env.FLOWTORY_E2E_ORIGIN!, "X-Flowcraft-Token": token },
    data: { state: value, expectedRevision: current.revision },
  });
  expect(saved.ok()).toBe(true);
  await page.goto("/agents");
  await page.getByRole("button", { name: "Remove Bot verifier", exact: true }).click();
  const dialog = page.getByTestId("agent-remove-dialog");
  await dialog.getByRole("textbox").fill("verifier");
  await expect(dialog.getByRole("button", { name: "Remove Bot", exact: true })).toBeDisabled();
  await expect(
    dialog.getByRole("button", { name: "Reassign bound steps →", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.goto("/agents/verifier");
  await page
    .locator("header")
    .getByRole("button", { name: "Remove Bot verifier", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.goto("/agents");
  await page.getByRole("button", { name: "Remove Bot unused", exact: true }).click();
  await dialog.getByRole("textbox").fill("UNUSED");
  await expect(dialog.getByRole("button", { name: "Remove Bot", exact: true })).toBeDisabled();
  await dialog.getByRole("textbox").fill("unused");
  await dialog.getByRole("button", { name: "Remove Bot", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const after = (await (await request.get("/api/state")).json()).value;
  expect(after.agents.some((a: { id: string }) => a.id === "unused")).toBe(false);
  expect(after.flows).toEqual(defaults.flows);
});

// Legacy bindings remain data; removing the editor must not rewrite existing contracts.
test("Agent editors omit MCP settings and preserve saved bindings", async ({ page, request }) => {
  const { token } = await (await request.get("/api/session")).json();
  const state = await (await request.get("/api/state")).json();
  const bindings = [{ serverId: "legacy-server", tools: ["inspect"] }];
  const agent = state.value.agents.find((agent: { id: string }) => agent.id === "locator");
  agent.mcpBindings = bindings;
  // User content may mention MCP; only configuration controls must be absent.
  agent.purpose = "Uses legacy MCP tools";
  const response = await request.post("/api/state", {
    headers: {
      Origin: process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175",
      "X-Flowcraft-Token": token,
    },
    data: { state: state.value, expectedRevision: state.revision },
  });
  expect(response.ok()).toBeTruthy();
  await page.goto("/agents/locator/edit");
  const editor = page.getByTestId("agent-editor-design");
  await expect(editor.getByLabel(/MCP/i)).toHaveCount(0);
  await expect(editor.getByRole("button", { name: /MCP/i })).toHaveCount(0);
  await expect(editor.getByRole("heading", { name: /MCP/i })).toHaveCount(0);
  await expect(editor.getByRole("textbox", { name: "Purpose", exact: true })).toHaveValue(
    "Uses legacy MCP tools",
  );
  await expect(editor.getByRole("combobox", { name: "Runtime", exact: true })).toBeVisible();
  await expect(editor.getByRole("textbox", { name: "Model", exact: true })).toBeVisible();
  await page.getByLabel("Purpose", { exact: true }).fill("Edited without MCP configuration");
  await page.getByRole("button", { name: /Save Bot/ }).click();
  await expect(page).toHaveURL(/\/agents\/locator$/);
  const saved = (await (await request.get("/api/state")).json()).value;
  expect(saved.agents.find((agent: { id: string }) => agent.id === "locator").mcpBindings).toEqual(
    bindings,
  );
  await page.goto("/agent-new");
  const newEditor = page.getByTestId("agent-editor-design");
  await expect(newEditor.getByLabel(/MCP/i)).toHaveCount(0);
  await expect(newEditor.getByRole("button", { name: /MCP/i })).toHaveCount(0);
  await expect(newEditor.getByRole("heading", { name: /MCP/i })).toHaveCount(0);
});
