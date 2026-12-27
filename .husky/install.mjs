import { existsSync } from "node:fs";

// CI, production installs and Docker source archives do not need local Git hooks.
if (process.env.CI || process.env.NODE_ENV === "production" || !existsSync(".git")) {
  process.exit(0);
}
const { default: husky } = await import("husky");
husky();
