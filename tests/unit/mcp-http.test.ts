import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect, it } from "vitest";
import { McpServer } from "@/shared/contracts.mts";
import { McpConnections } from "../../server/adapters/mcp.mts";

it("discovers every real HTTP MCP page, calls tools and reports protocol failures", async () => {
  const resources: Server[] = [];
  let pages = 0,
    calls = 0;
  const http = createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return;
    }
    const server = new Server(
      { name: "http-contract-fixture", version: "1" },
      { capabilities: { tools: {} } },
    );
    resources.push(server);
    server.setRequestHandler(ListToolsRequestSchema, async (request) => {
      pages++;
      return {
        tools: [
          { name: request.params?.cursor ? "second" : "first", inputSchema: { type: "object" } },
        ],
        ...(request.params?.cursor ? {} : { nextCursor: "next" }),
      };
    });
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      calls++;
      return {
        isError: request.params.name === "fail",
        content: [{ type: "text", text: JSON.stringify(request.params.arguments) }],
      };
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const port = (http.address() as { port: number }).port;
  const connections = new McpConnections(tmpdir());
  const spec = McpServer.parse({
    id: "http",
    name: "http",
    enabled: true,
    transport: "http",
    url: `http://127.0.0.1:${port}/mcp`,
    envNames: [],
  });
  try {
    expect((await connections.tools(spec)).map((t) => t.name)).toEqual(["first", "second"]);
    expect(pages).toBe(2);
    expect(
      await connections.call(spec, "second", { value: 7 }, new AbortController().signal),
    ).toMatchObject({ content: [{ text: '{"value":7}' }] });
    await expect(connections.call(spec, "fail", {}, new AbortController().signal)).rejects.toThrow(
      /MCP tool returned an error/,
    );
    expect(calls).toBe(2);
  } finally {
    await connections.close();
    await Promise.all(resources.map((s) => s.close()));
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
  }
});
