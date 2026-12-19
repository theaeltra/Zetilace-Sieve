import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import bindingManifest from "@oxc-resolver/binding-wasm32-wasi/package.json" with { type: "json" };

const require = createRequire(import.meta.url);
if (
  bindingManifest.name !== "@oxc-resolver/binding-wasm32-wasi" ||
  bindingManifest.version !== "11.25.0"
) {
  throw new Error("Unexpected oxc-resolver WASI binding package.");
}
const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.dirname(require.resolve("@oxc-resolver/binding-wasm32-wasi"));
const targetDir = path.join(packageDir, "dist", "wasi");

rmSync(targetDir, { recursive: true, force: true });
mkdirSync(targetDir, { recursive: true });

for (const file of [
  "resolver.wasi.cjs",
  "resolver.wasm32-wasi.wasm",
  "wasi-worker.mjs",
  "README.md",
]) {
  cpSync(path.join(sourceDir, file), path.join(targetDir, file));
}
