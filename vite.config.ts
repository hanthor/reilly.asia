import { defineConfig, type Plugin } from "vite";
import fs from "fs";
import react from "@vitejs/plugin-react";
import path from "path";
import { loadGithubStats } from "./shared/github-stats-artifact.ts";

// Workers Static Assets serves 404.html (with a 404 status) for unknown paths
// when wrangler.jsonc sets not_found_handling: "404-page". It is the SPA shell,
// so the client router renders the NotFound page.
function spa404(): Plugin {
  let outDir = "";
  return {
    name: "spa-404-page",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      fs.copyFileSync(path.join(outDir, "index.html"), path.join(outDir, "404.html"));
    },
  };
}

export default defineConfig(() => ({
  plugins: [react(), spa404()],
  define: {
    // Local file only; `npm run stats:fetch` is the step that calls GitHub.
    __GITHUB_STATS__: JSON.stringify(loadGithubStats()),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    fs: {
      strict: true,
      deny: [".env", ".env.*", "*.{crt,pem}"],
    },
  },
}));
