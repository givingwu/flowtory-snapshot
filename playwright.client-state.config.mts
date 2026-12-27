import { defineConfig } from "@playwright/test";
// A separate disposable service avoids touching the main chat's app or regression server.
export default defineConfig({
  tsconfig: "./tsconfig.json",
  testDir: "tests",
  testMatch: "**/client-state.spec.ts",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4178", headless: true, trace: "retain-on-failure" },
  webServer: {
    command: "node scripts/test-server.mts",
    env: { FLOWTORY_PORT: "4178" },
    url: "http://127.0.0.1:4178/api/health",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
