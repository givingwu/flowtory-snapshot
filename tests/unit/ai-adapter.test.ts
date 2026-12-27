import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { Agent } from "@/shared/contracts.mts";
import { AiAdapter } from "../../server/adapters/ai.mts";
import { ProcessManager } from "../../server/adapters/process.mts";

const result = { code: 0, stdout: "protocol fixture", stderr: "", reason: null, error: false };
for (const runtime of ["codex", "claude"] as const) {
  it(`${runtime} adapter freezes capabilities and parses its explicit completion protocol`, async () => {
    const root = mkdtempSync(join(tmpdir(), "flowtory-adapter-unit-"));
    try {
      const pm = new ProcessManager(),
        seen: unknown[] = [];
      vi.spyOn(pm, "run").mockImplementation(async (_owner, argv, options) => {
        seen.push(argv);
        expect(options.attemptId).toBe("unit-attempt");
        expect(options.envNames).toContain(
          runtime === "codex" ? "OPENAI_API_KEY" : "ANTHROPIC_AUTH_TOKEN",
        );
        expect(options.envNames).not.toContain(
          runtime === "codex" ? "ANTHROPIC_AUTH_TOKEN" : "OPENAI_API_KEY",
        );
        expect(options.stdin).toContain("Follow the fixture instructions");
        expect(options.stdin).not.toContain("Disabled instructions must not run");
        expect(options.stdin).not.toContain("data:image");
        if (runtime === "claude") {
          const message = JSON.parse(options.stdin!).message;
          expect(message.content[1]).toEqual({
            type: "image",
            source: { type: "base64", media_type: "image/png", data: "aW1hZ2U=" },
          });
        }
        if (runtime === "codex") {
          options.onLine?.(
            JSON.stringify({
              type: "item.completed",
              item: { type: "agent_message", text: "protocol completed" },
            }),
          );
          options.onLine?.(JSON.stringify({ type: "turn.completed" }));
        } else
          options.onLine?.(
            JSON.stringify({
              type: "result",
              is_error: false,
              structured_output: { outcome: "review" },
            }),
          );
        writeFileSync(
          join(root, "attempt", "calls.jsonl"),
          JSON.stringify({ name: "read_file", status: "succeeded" }) + "\n",
        );
        return result;
      });
      const agent = Agent.parse({
        id: "a",
        name: "Unit adapter",
        purpose: "Protocol fixture only",
        version: 1,
        tools: [],
        allowlist: [],
        context: "isolated",
        timeout: 1,
        writes: "none",
        runtime,
        model: "configured-model",
        skills: [
          { id: "i", name: "Instruction", description: "Follow the fixture instructions" },
          {
            id: "disabled",
            name: "Disabled",
            description: "Disabled instructions must not run",
            enabled: false,
          },
        ],
      });
      const events: unknown[] = [];
      const output = await new AiAdapter(pm).run({
        runId: "unit",
        attemptId: "unit-attempt",
        cwd: root,
        attemptDir: join(root, "attempt"),
        prompt: "Protocol test\n![fixture](data:image/png;base64,aW1hZ2U=)",
        agent,
        write: false,
        commands: [],
        servers: [],
        signal: new AbortController().signal,
        schema: { type: "object" },
        onEvent: (...event) => events.push(event),
      });
      expect(output.text).toContain(runtime === "codex" ? "protocol completed" : "review");
      expect(output.calls).toHaveLength(1);
      expect(events.length).toBeGreaterThanOrEqual(2);
      const argv = seen[0] as string[];
      expect(argv).toContain("configured-model");
      expect(readFileSync(join(root, "attempt", "task-image-0.png"), "utf8")).toBe("image");
      if (runtime === "codex") expect(argv).toContain("--image");
      else expect(argv).toContain("--input-format");
      if (runtime === "codex") {
        expect(argv).toContain("shell_tool");
        expect(argv.join(" ")).toContain("enabled_tools");
      } else expect(argv).toContain("--strict-mcp-config");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
it("a successful process exit with a failed model turn cannot become a successful AI result", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-adapter-unit-"));
  try {
    const pm = new ProcessManager();
    vi.spyOn(pm, "run").mockImplementation(async (_owner, _argv, options) => {
      options.onLine?.(JSON.stringify({ type: "turn.failed" }));
      return result;
    });
    const agent = Agent.parse({
      id: "a",
      name: "Unit",
      purpose: "",
      version: 1,
      tools: [],
      allowlist: [],
      context: "isolated",
      timeout: 1,
      writes: "none",
      skills: [],
    });
    await expect(
      new AiAdapter(pm).run({
        runId: "unit",
        attemptId: "a",
        cwd: root,
        attemptDir: join(root, "attempt"),
        prompt: "Unit fixture",
        agent,
        write: false,
        commands: [],
        servers: [],
        signal: new AbortController().signal,
        onEvent: () => {},
      }),
    ).rejects.toThrow("AI runtime failed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
