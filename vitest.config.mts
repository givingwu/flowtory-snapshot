import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const alias = {
  "@/shared": fileURLToPath(new URL("./shared", import.meta.url)),
  "@": fileURLToPath(new URL("./src", import.meta.url)),
};
export default defineConfig({
  resolve: { alias },
  test: {
    reporters: ["default", "junit"],
    outputFile: { junit: "coverage/vitest-junit.xml" },
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html", "lcov"],
      include: [
        "server/domain/**/*.mts",
        "server/application/folders.mts",
        "server/api/**/*.mts",
        "src/routes/projects/**/*.tsx",
        "server/engine/**/*.mts",
        "server/storage/**/*.mts",
        "server/adapters/**/*.mts",
        "shared/**/*.mts",
        "src/hooks/**/*.ts",
        "src/stores/**/*.ts",
        "src/lib/**/*.ts",
        "src/components/workspace/**/*.tsx",
      ],
      exclude: ["**/gateway.mts", "**/*.test.*"],
      thresholds: { lines: 55, branches: 45, functions: 55, statements: 55 },
    },
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          environment: "node",
          include: [
            "src/lib/*.test.mts",
            "tests/unit/**/*.test.ts",
            "server/tests/access.test.mts",
          ],
        },
      },
      {
        resolve: { alias },
        plugins: [react()],
        test: {
          name: "components",
          environment: "jsdom",
          include: ["tests/components/**/*.test.tsx"],
          setupFiles: ["tests/setup-components.ts"],
        },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          environment: "node",
          include: ["server/tests/engine.test.mts", "server/tests/gateway.test.mts"],
          testTimeout: 15000,
          hookTimeout: 15000,
        },
      },
      {
        resolve: { alias },
        test: {
          name: "system",
          environment: "node",
          include: ["server/tests/system.test.mts", "server/tests/service-auth.test.mts"],
          testTimeout: 20000,
          hookTimeout: 15000,
        },
      },
    ],
  },
});
