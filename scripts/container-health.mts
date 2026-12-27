import { get } from "node:http";

const port = process.env.FLOWTORY_PORT || "4173";
const origin = process.env.FLOWTORY_PUBLIC_ORIGIN || `http://127.0.0.1:${port}`;
const request = get(
  {
    host: "127.0.0.1",
    port,
    path: "/api/health",
    headers: { Host: new URL(origin).host },
    timeout: 3000,
  },
  (response) => {
    let body = "";
    response.on("data", (chunk) => {
      body += String(chunk);
      if (body.length > 4096) request.destroy();
    });
    response.on("end", () => {
      try {
        if (response.statusCode !== 200 || JSON.parse(body).status !== "ok") process.exitCode = 1;
      } catch {
        process.exitCode = 1;
      }
    });
  },
);
request.on("timeout", () => request.destroy());
request.on("error", () => {
  process.exitCode = 1;
});
