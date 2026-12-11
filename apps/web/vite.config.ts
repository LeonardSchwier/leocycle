import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const backend = "http://127.0.0.1:3000";
const root = fileURLToPath(new URL(".", import.meta.url));
const demoTransport = fileURLToPath(new URL("src/demo/transport.ts", import.meta.url));

function demoBuild(): Plugin {
  return {
    name: "leocycle-demo",
    enforce: "pre",
    resolveId(source) {
      return /^(\.\.?\/)+(api\/)?transport$/.test(source) ? demoTransport : null;
    },
    transformIndexHtml: (html) => html.replace(/\s*<link rel="manifest"[^>]*>/, ""),
    writeBundle(options) {
      if (!options.dir) return;
      copyFileSync(join(options.dir, "index.html"), join(options.dir, "404.html"));
      rmSync(join(options.dir, "sw.js"), { force: true });
      rmSync(join(options.dir, "manifest.webmanifest"), { force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  const demo = mode === "demo";
  return {
    root,
    base: demo ? "/leocycle/" : "/",
    plugins: [react(), ...(demo ? [demoBuild()] : [])],
    build: { outDir: demo ? "dist-demo" : "dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
    server: { host: "127.0.0.1", port: 5173, proxy: { "/api": { target: backend, ws: true, changeOrigin: true, headers: { origin: backend } } } },
  };
});
