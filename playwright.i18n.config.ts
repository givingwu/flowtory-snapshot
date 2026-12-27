// Use a separate loopback port and private test storage to avoid interfering with another test run.
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

process.env.FLOWTORY_E2E_ORIGIN = "http://127.0.0.1:4185";
export default defineConfig({
  ...base,
  testMatch: "**/i18n.spec.ts",
  use: { ...base.use, baseURL: process.env.FLOWTORY_E2E_ORIGIN },
  webServer: {
    command: "node scripts/test-server.mts",
    env: { FLOWTORY_PORT: "4185" },
    url: process.env.FLOWTORY_E2E_ORIGIN + "/api/health",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
