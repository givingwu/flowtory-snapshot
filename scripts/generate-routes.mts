import { readFileSync } from "node:fs";
import { resolveConfig } from "vite";

// Run the configured file-router hook before TypeScript sees a clean checkout.
await resolveConfig({}, "build");
const routes = readFileSync(new URL("../src/generated-routes.tsx", import.meta.url), "utf8");
if (!routes.includes("export const routes")) throw Error("File routes were not generated");
