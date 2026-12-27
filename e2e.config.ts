import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";
export default {
  projectId: "flowtory-regression",
  tests: "tests/regression/**/*.e2e.ts",
  workers: 1,
  retries: 0,
  timeout: 30000,
  trace: "on",
  reporters: ["list", "junit", "markdown"],
  targets: [
    {
      name: "chromium",
      engine: web(),
      app: {
        url: "http://127.0.0.1:4176",
        readyUrl: "http://127.0.0.1:4176/api/health",
        environment: "test",
        command: {
          executable: "node",
          args: ["scripts/test-server.mts"],
          env: { FLOWTORY_PORT: "4176" },
          startupTimeout: 30000,
          log: ".e2e/logs/app.log",
        },
      },
    },
  ],
} satisfies E2EConfig;
