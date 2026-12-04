import { build } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const here = fileURLToPath(new URL("./", import.meta.url));

await build({
  root,
  configFile: false,
  logLevel: "warn",
  resolve: {
    alias: [
      { find: "next/server", replacement: resolve(here, "shims/next-server.ts") },
      { find: "@/lib/server/session-user", replacement: resolve(here, "shims/auth.ts") },
      { find: "@/lib/server/r2-media", replacement: resolve(here, "r2-native.ts") },
      { find: /^@\//, replacement: root },
    ],
  },
  build: {
    outDir: resolve(here, "dist"),
    emptyOutDir: true,
    target: "es2022",
    minify: false,
    lib: { entry: resolve(here, "index.ts"), formats: ["es"], fileName: "index" },
    rollupOptions: { external: ["cloudflare:workers"] },
  },
});
