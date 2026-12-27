import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const origin = `http://127.0.0.1:${process.env.FLOWTORY_PORT || "4175"}`;
process.env.FLOWTORY_E2E_ORIGIN = origin;
export default defineConfig({
  tsconfig: "./tsconfig.json",
  testDir: "tests",
  outputDir: process.env.CI
    ? "test-results"
    : mkdtempSync(join(tmpdir(), "flowtory-browser-evidence-")),
  testMatch: "**/*.spec.ts",
  use: {
    baseURL: origin,
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  workers: 1,
  reporter: [
    ["list"],
    [
      "junit",
      { outputFile: `test-results/browser-${process.env.FLOWTORY_PORT || "4175"}/junit.xml` },
    ],
    [
      "html",
      { open: "never", outputFolder: `playwright-report/${process.env.FLOWTORY_PORT || "4175"}` },
    ],
  ],
  webServer: {
    command: "node scripts/test-server.mts",
    url: origin + "/api/health",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
