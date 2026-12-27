import { describe, expect, it } from "vitest";
import { coverageAdvisory, suggestFromTask } from "../../shared/acceptance.mts";
import { Criterion } from "../../shared/contracts.mts";

describe("task-driven verification planning", () => {
  const scripts = [
    "test:unit",
    "test:e2e",
    "test:integration",
    "deploy",
    "test:real",
    "test:watch",
  ].map((name) => ({ name, command: ["pnpm", "run", name], selected: false }));
  it("identifies overlapping UI and API changes with elevated authorization risk", () => {
    const plan = suggestFromTask("修改登录页面按钮和登录接口权限", scripts, "zh-CN");
    expect(plan.categories).toEqual(["ui", "api"]);
    expect(plan.risk).toBe("elevated");
    expect(plan.criteria[0].methods).toEqual(["screenshot", "e2e"]);
    expect(plan.checks.map((c) => c.command.at(-1))).toEqual(["test:e2e", "test:integration"]);
    expect(plan.criteria.every((c) => !c.command.length)).toBe(true);
  });
  it("does not invent an executable check for a project with no matching scripts", () => {
    const plan = suggestFromTask("Update button styles", [], "en-US");
    expect(plan.categories).toEqual(["ui"]);
    expect(plan.checks).toEqual([]);
    expect(plan.criteria[0].description).toContain("Update button styles");
  });
  it.each([
    "Update button styles",
    "Change business rules",
    "Update backend API config and UI logic",
    "Review the requested result",
    "修改接口响应",
  ])("drafts exactly three distinct conditions for %s", (task) => {
    const plan = suggestFromTask(task, scripts, "en-US");
    expect(plan.criteria).toHaveLength(3);
    expect(new Set(plan.criteria.map((c) => c.description)).size).toBe(3);
    expect(plan.criteria.map((c) => c.suggestionSlot)).toEqual([0, 1, 2]);
    expect(
      plan.checks.every((check) =>
        check.criterionIds.every((id) => plan.criteria.some((c) => c.id === id)),
      ),
    ).toBe(true);
  });
  it("plans a session recovery criterion without inventing another executable command", () => {
    const plan = suggestFromTask(
      "Update the login page after session expiry and the login API",
      scripts,
      "en-US",
    );
    expect(plan.criteria[1].category).toBe("logic");
    expect(plan.criteria[1].methods).toEqual(["e2e"]);
    expect(plan.criteria[1].description).toContain("originally visited page");
    expect(plan.checks.find((check) => check.command.at(-1) === "test:e2e")?.criterionIds).toEqual([
      "AC-1",
      "AC-2",
    ]);
  });
  it("reports actual shared/API changes outside the frozen acceptance scope", () => {
    const criteria = [Criterion.parse({ id: "AC-1", description: "UI change", category: "ui" })];
    const gaps = coverageAdvisory("+++ b/server/api/auth.mts\n+++ b/shared/types.mts\n", criteria);
    expect(gaps).toHaveLength(2);
    expect(gaps[1]).toContain("newly confirmed Run");
  });
});
