import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const origin = process.env.FLOWTORY_E2E_ORIGIN || "http://127.0.0.1:4175";
test("multi-project preview, independent execution and linked history work through the interface", async ({
  page,
  request,
}) => {
  const first = realpathSync(mkdtempSync(join(tmpdir(), "flowtory-batch-ui-"))),
    second = first + "-second";
  const command = [process.execPath, "-e", "console.log('batch-ui-evidence')"];
  let original: unknown = null;
  try {
    execFileSync("git", ["init", "-q", first]);
    writeFileSync(join(first, "README.md"), "Batch fixture\n");
    execFileSync("git", ["-C", first, "add", "."]);
    execFileSync("git", [
      "-C",
      first,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    execFileSync("git", ["clone", "-q", first, second]);
    const current = await (await request.get("/api/v1/state")).json();
    original = current.value;
    const value = structuredClone(current.value);
    value.projects = [
      { id: "batch-one", name: "Batch project one", source: { kind: "local", localPath: first } },
      { id: "batch-two", name: "Batch project two", source: { kind: "local", localPath: second } },
    ];
    const executor = value.agents.find((agent: { id: string }) => agent.id === "verifier");
    executor.allowlist.push(command.join(" "));
    value.flows = [
      {
        ...value.flows[0],
        id: "batch-ui-flow",
        name: "Batch acceptance",
        version: 1,
        steps: [
          {
            ...value.flows[0].steps[0],
            id: "check",
            name: "Check",
            operation: "testgen",
            agentId: executor.id,
            gate: false,
            config: {},
            parallel: true,
          },
        ],
      },
    ];
    const { token } = await (await request.get("/api/v1/session")).json();
    expect(
      (
        await request.post("/api/v1/state", {
          headers: { Origin: origin, "X-Flowcraft-Token": token },
          data: { state: value, expectedRevision: current.revision },
        })
      ).ok(),
    ).toBeTruthy();
    await page.goto("/batches");
    await page.getByLabel("Batch name", { exact: true }).fill("Two-project acceptance");
    await page.getByLabel("Shared task", { exact: true }).fill("Check both fixture projects");
    for (const name of ["Batch project one", "Batch project two"]) {
      await page.getByRole("checkbox", { name, exact: true }).check();
      await page
        .getByRole("textbox", { name: "Acceptance command for " + name })
        .fill(JSON.stringify(command));
    }
    await page.getByRole("button", { name: "Preview all projects" }).click();
    await expect(page.getByText(/batch-ui-evidence/).first()).toBeVisible();
    await page
      .getByRole("checkbox", { name: "I confirm these project commits and commands." })
      .check();
    await page.getByRole("button", { name: "Start batch", exact: true }).click();
    await expect(page).toHaveURL(/\/batches\/batch-/);
    await expect(page.getByRole("heading", { name: "Two-project acceptance" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open run and approvals" })).toHaveCount(2);
    const id = page.url().split("/").at(-1);
    await expect
      .poll(async () => (await (await request.get("/api/v1/batches/" + id)).json()).status)
      .toBe("completed");
    const detail = await (await request.get("/api/v1/batches/" + id)).json();
    expect(detail.atomic).toBe(false);
    expect(detail.overallOutcome).toBe("review");
    for (const item of detail.items) {
      const run = await (await request.get("/api/v1/runs/" + item.runId)).json();
      expect(
        run.input.workflow.agents.find((agent: { id: string }) => agent.id === executor.id)
          .allowlist,
      ).toContain(command.join(" "));
      expect(run.evidence[0].exitCode).toBe(0);
      expect(run.evidence[0].output).toContain("batch-ui-evidence");
    }
    await page.reload();
    await expect(page.getByRole("heading", { name: "Two-project acceptance" })).toBeVisible();
    await page.getByRole("link", { name: "Open run and approvals" }).first().click();
    await expect(page.getByRole("heading", { name: "Check both fixture projects" })).toBeVisible();
  } finally {
    if (original) {
      const current = await (await request.get("/api/v1/state")).json();
      const { token } = await (await request.get("/api/v1/session")).json();
      const restored = await request.post("/api/v1/state", {
        headers: { Origin: origin, "X-Flowcraft-Token": token },
        data: { state: original, expectedRevision: current.revision },
      });
      expect(restored.ok()).toBeTruthy();
    }
    rmSync(first, { recursive: true, force: true });
    rmSync(second, { recursive: true, force: true });
  }
});
