import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, test } from "vitest";
import { botTools } from "../../shared/bot-tools.mts";
import defaults from "../../shared/default-studio.json" with { type: "json" };
import { StoreSchema } from "../../shared/studio.mts";
import { digest } from "../domain/compiler.mts";

test("the real scoped MCP gateway reads only explicitly supplied immutable artifacts", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-gateway-")),
    repo = join(root, "repo"),
    artifacts = join(root, "artifacts"),
    trace = join(root, "calls.jsonl"),
    config = join(root, "capabilities.json");
  mkdirSync(repo);
  mkdirSync(artifacts);
  writeFileSync(join(artifacts, "report.json"), '{"latency":12}');
  writeFileSync(join(root, "private.txt"), "not authorized");
  symlinkSync(join(root, "private.txt"), join(artifacts, "symlink.txt"));
  writeFileSync(
    config,
    JSON.stringify({
      root: repo,
      enabledTools: botTools(StoreSchema.parse(defaults).agents.find((a) => a.id === "planner")!),
      write: false,
      commands: [],
      mcpServers: [],
      bindings: [],
      trace,
      artifactRoot: artifacts,
      artifacts: [
        { id: "report", relativePath: "report.json", digest: digest('{"latency":12}') },
        { id: "outside", relativePath: "symlink.txt", digest: digest("not authorized") },
      ],
    }),
  );
  const client = new Client({ name: "gateway-acceptance", version: "1.0.0" }),
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [resolve("server/adapters/gateway.mts"), config],
      stderr: "pipe",
    });
  transport.stderr?.on("data", () => {});
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toEqual(["read_artifact"]);
    expect(tools.tools.some((t) => t.name === "write_file")).toBe(false);
    const success = await client.callTool({ name: "read_artifact", arguments: { id: "report" } });
    expect(success.isError).not.toBe(true);
    expect(JSON.stringify(success.content)).toContain("latency");
    expect(
      (await client.callTool({ name: "read_artifact", arguments: { id: "unbound" } })).isError,
    ).toBe(true);
    expect(
      (await client.callTool({ name: "read_artifact", arguments: { id: "outside" } })).isError,
    ).toBe(true);
    writeFileSync(join(artifacts, "report.json"), "tampered");
    const changed = await client.callTool({ name: "read_artifact", arguments: { id: "report" } });
    expect(changed.isError).toBe(true);
    expect(readFileSync(trace, "utf8").trim().split("\n")).toHaveLength(4);
  } finally {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  }
});
