import { appendFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "acceptance-fixture", version: "1.0.0" });
server.registerTool(
  "echo",
  {
    description: "Return a real tool response",
    inputSchema: { text: z.string() },
    annotations: { readOnlyHint: true },
  },
  async ({ text }) => ({ content: [{ type: "text", text }] }),
);
server.registerTool(
  "record",
  {
    description: "Append to the explicit fixture log",
    inputSchema: { text: z.string() },
    annotations: { readOnlyHint: false },
  },
  async ({ text }) => {
    appendFileSync(process.argv[2], text + "\n");
    return { content: [{ type: "text", text: "recorded" }] };
  },
);
await server.connect(new StdioServerTransport());
