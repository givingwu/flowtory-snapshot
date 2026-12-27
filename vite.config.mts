import { fileURLToPath } from "node:url";
import { FileBasedRouterVite } from "@feoe/fs-router/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  resolve: {
    alias: {
      "@/shared": fileURLToPath(new URL("./shared", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  plugins: [
    FileBasedRouterVite({
      routesDirectory: "src/routes",
      alias: { name: "@", basename: "src" },
      generatedRoutesPath: "src/generated-routes.tsx",
    }),
    react(),
    tailwindcss(),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules\/(react|react-dom|scheduler|react-router)/ },
            { name: "ui", test: /node_modules\/(radix-ui|@radix-ui|lucide-react)/ },
            { name: "data", test: /node_modules\/(@tanstack|zod)/ },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4173",
        changeOrigin: true,
        headers: { origin: "http://127.0.0.1:4173" },
      },
    },
  },
});
