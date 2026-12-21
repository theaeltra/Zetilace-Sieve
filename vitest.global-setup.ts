import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname);
const REQUIRED_ARTIFACTS = [
  "packages/cli/dist/index.js",
  "packages/sieve-ui/dist/index.js",
  "packages/sieve-ui/dist/client/index.html",
  "packages/graph/dist/index.js",
  "packages/analyzer/dist/index.js",
  "packages/intel/dist/index.js",
  "packages/reachability/dist/index.js",
  "packages/impact/dist/index.js",
  "packages/reporter/dist/index.js",
].map((artifact) => path.join(ROOT, artifact));

/**
 * Build workspace packages once before Vitest starts workers so E2E suites
 * never trigger concurrent `pnpm build` runs against the same `dist/` tree.
 */
export default function setup(): void {
  if (REQUIRED_ARTIFACTS.every((artifact) => fs.existsSync(artifact))) {
    return;
  }
  execFileSync("pnpm", ["build"], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: "production" },
    stdio: "inherit",
  });
}
