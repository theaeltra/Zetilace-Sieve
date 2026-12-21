import { defineConfig } from "vite";

/** Builds the offline browser client into `dist/client` (served by the local server). */
export default defineConfig({
  root: "src/client",
  base: "/",
  publicDir: false,
  esbuild: {
    jsx: "automatic",
    jsxImportSource: "preact",
  },
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    assetsDir: "assets",
  },
});
