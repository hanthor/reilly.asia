import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

// vitest 3 runs on its own copy of Vite 7 (esbuild), vitest 5 on the
// project's Vite 8 (Oxc). Vitest 5 sets `oxc.target`, and Vite ignores `esbuild`
// options once any `oxc` option is set. Doing the same here catches a JSX setup
// that only vitest 3 understands.
it("compiles JSX under the project's own Vite with the vitest config", async () => {
  const server = await createServer({
    root,
    configFile: `${root}vitest.config.ts`,
    logLevel: "silent",
    oxc: { target: "node22" },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const result = await server.environments.ssr.transformRequest(
      "/client/src/components/theme-provider.tsx",
    );
    expect(result?.code).toContain("jsx-dev-runtime");
  } finally {
    await server.close();
  }
});
