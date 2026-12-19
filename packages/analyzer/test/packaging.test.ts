import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

interface PackageManifest {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  os?: string[];
}

function readManifest(packageDir: string): PackageManifest {
  return JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8")) as PackageManifest;
}

const analyzerDir = path.resolve(import.meta.dirname, "..");
const resolverWasiDir = path.resolve(analyzerDir, "../resolver-wasi");

describe("analyzer packaging", () => {
  it("keeps the WASI fallback optional so npm installs on every platform", () => {
    const manifest = readManifest(analyzerDir);
    expect(manifest.dependencies?.["@oxc-resolver/binding-wasm32-wasi"]).toBeUndefined();
    expect(manifest.dependencies?.["@zetilace/sieve-resolver-wasi"]).toBeUndefined();
    expect(manifest.optionalDependencies?.["@zetilace/sieve-resolver-wasi"]).toBe("workspace:*");
  });

  it("scopes the bundled WASI fallback package to Android", () => {
    const manifest = readManifest(resolverWasiDir);
    expect(manifest.os).toEqual(["android"]);
    expect(manifest.dependencies?.["@oxc-resolver/binding-wasm32-wasi"]).toBeUndefined();
    expect(manifest.devDependencies?.["@oxc-resolver/binding-wasm32-wasi"]).toBe("11.25.0");
  });
});
