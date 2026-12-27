// Test translated UI with Chinese user content, plus a real disposable command run; raw logs stay intact.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { setLanguage } from "./helpers/settings";

const origin = process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175";
async function post(request: APIRequestContext, path: string, data: unknown) {
  const { token } = await (await request.get("/api/session")).json();
  const response = await request.post(path, {
    headers: { Origin: origin, "X-Flowcraft-Token": token },
    data,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}
async function seed(request: APIRequestContext) {
  const current = await (await request.get("/api/state")).json(),
    state = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));
  state.demo = false;
  state.profile = { name: "测试操作者", email: "", signedIn: true };
  state.flows = state.flows.slice(0, 1);
  state.flows[0].name = "用户工作流";
  state.flows[0].description = "用户填写的方法说明";
  state.flows[0].steps.forEach((s: { name: string; description: string }) => {
    s.name = "用户步骤";
    s.description = "用户填写的步骤说明";
  });
  state.agents.forEach(
    (a: { name: string; purpose: string; skills: { name: string; description: string }[] }) => {
      a.name = "用户智能体";
      a.purpose = "用户填写的用途";
      a.skills.forEach((s) => {
        s.name = "用户技能";
        s.description = "用户填写的技能说明";
      });
    },
  );
  await post(request, "/api/state", { state, expectedRevision: current.revision });
  return state;
}
test.beforeEach(async ({ request }) => {
  await seed(request);
});
test("Chinese copy covers all file-route pages, editors, modules, dialogs and 404", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(
    () =>
      localStorage.getItem("flowtory.language") ||
      localStorage.setItem("flowtory.language", "zh-CN"),
  );
  for (const [path, expected] of [
    ["/home", "全部项目"],
    ["/workflows", "工作流"],
    ["/workflows/bugfix", "用户工作流"],
    ["/workflows/bugfix/edit", "编辑工作流"],
    ["/agents", "Bot"],
    ["/agents/locator", "用户智能体"],
    ["/agents/locator/edit", "用户智能体"],
    ["/environments", "执行环境"],
    ["/runs", "运行记录"],
    ["/new", "开始运行"],
  ]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(expected);
    const chrome = await page.locator('[class~="group/workspace-topbar"]').textContent();
    expect(chrome).not.toMatch(/Workflows|Projects|Bots|Runs|New run|Edit steps/);
    const labels = await page.locator('[class~="group/workspace-panel-head"]').allTextContents();
    expect(labels.join(" ")).not.toMatch(
      /Acceptance conditions|Execution context|Capability boundary|Runtime|Skills|Identity|Steps|INPUT|OUTPUT/,
    );
  }
  await page.goto("/agents/locator/edit");
  await expect(page.getByRole("button", { name: "配置 MCP 服务" })).toHaveCount(0);
  await page.getByRole("button", { name: /添加技能 —/ }).click();
  await page.locator('summary[aria-label="执行方式"]').last().click();
  await page.getByLabel("执行方式", { exact: true }).last().selectOption("command");
  await expect(page.getByLabel("命令 · JSON 参数数组")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.goto("/workflows/bugfix");
  await page.locator('[class~="group/workspace-contract-row"]').first().click();
  await expect(page.getByRole("region", { name: "步骤检查器" })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("用户填写的步骤说明");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "导出 .flow", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toContainText("导出包内容");
  await expect(page.getByRole("button", { name: "下载 .flow" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "账户菜单" }).click();
  await page.getByRole("button", { name: "个人资料与偏好" }).click();
  await expect(page.getByRole("dialog")).toContainText("本地资料");
  await page.keyboard.press("Escape");
  await page.goto("/missing-page");
  await expect(page.getByRole("heading", { name: "404 · 页面不存在" })).toBeVisible();
  await expect(page.getByRole("link", { name: "返回工作流" })).toBeVisible();
  expect(errors).toEqual([]);
});
test("language switching is reactive and persists; command evidence and approval context remain real", async ({
  page,
  request,
}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "flowtory-i18n-")));
  try {
    execFileSync("git", ["init", "-q", root]);
    writeFileSync(join(root, "README.md"), "一次性验收项目\n");
    execFileSync("git", ["-C", root, "add", "."]);
    execFileSync("git", [
      "-C",
      root,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    const project = {
        id: "language-project",
        name: "实际验收项目",
        source: { kind: "local", localPath: root },
      },
      workflow = {
        schemaVersion: 2,
        id: "language-flow",
        name: "语言验收工作流",
        revision: 1,
        agents: [],
        steps: [
          {
            id: "confirm",
            title: "确认验收命令",
            type: "human.approval",
            dependsOn: [],
            capabilityProfile: "none",
            config: {},
          },
          {
            id: "check",
            title: "执行实际命令",
            type: "command.check",
            dependsOn: [],
            capabilityProfile: "commands",
            config: { parallel: true },
          },
        ],
      };
    const draft = {
      project,
      workflow,
      task: "验证中文运行页面",
      criteria: [
        {
          id: "AC-1",
          description: "原始命令输出保留原文",
          command: [process.execPath, "-e", 'console.log("ORIGINAL_LOG_TEXT")'],
          required: true,
        },
      ],
      userId: "测试操作者",
      humanMinutes: null,
    };
    const preview = await post(request, "/api/runs/preview", draft);
    const { id } = await post(request, "/api/runs", {
      ...draft,
      preflightToken: preview.preflightToken,
      confirmed: true,
      idempotencyKey: crypto.randomUUID(),
    });
    await page.addInitScript(
      () =>
        localStorage.getItem("flowtory.language") ||
        localStorage.setItem("flowtory.language", "zh-CN"),
    );
    await page.goto("/runs/" + id);
    await expect(page.getByRole("heading", { name: "验证中文运行页面" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "本次运行需要你做出决定" })).toBeVisible();
    await expect(page.getByRole("button", { name: "批准并继续" })).toBeVisible();
    await page.getByRole("button", { name: "批准并继续" }).click();
    await expect(page.getByText("执行状态：已结束", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByText("待复核", { exact: true }).first()).toBeVisible();
    const detail = await (await request.get("/api/runs/" + id)).json();
    expect(detail.evidence[0].output).toContain("ORIGINAL_LOG_TEXT");
    expect(detail.evidence[0].passed).toBe(true);
    await setLanguage(page, "en");
    await expect(page.getByText("Execution: Finished", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await setLanguage(page, "zh-CN");
    await expect(page.getByText("执行状态：已结束", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
