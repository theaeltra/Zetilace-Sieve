import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { UiInputError } from "../src/server/errors.js";
import { createStaticResolver } from "../src/server/static.js";
import { makeTempClientDir, makeTempDir, REPO_ROOT } from "./helpers.js";

describe("static client resolver", () => {
  let tempRoot: string;
  let clientDir: string;
  let outsideFile: string;

  beforeAll(() => {
    tempRoot = makeTempDir("static");
    clientDir = makeTempClientDir(tempRoot);
    outsideFile = path.join(tempRoot, "outside.txt");
    fs.writeFileSync(outsideFile, "outside\n");
    fs.symlinkSync(outsideFile, path.join(clientDir, "assets", "escape.txt"));
  });

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("rejects missing or incomplete client directories", () => {
    expect(() => createStaticResolver(path.join(tempRoot, "missing"))).toThrow(UiInputError);
    const empty = path.join(tempRoot, "empty-client");
    fs.mkdirSync(empty, { recursive: true });
    expect(() => createStaticResolver(empty)).toThrow(UiInputError);
  });

  it("serves index, assets, and SPA fallbacks with honest MIME types", () => {
    const resolver = createStaticResolver(clientDir);
    const root = resolver.resolve("/");
    expect(root.ok && root.asset.contentType).toBe("text/html; charset=utf-8");
    expect(root.ok && root.asset.cacheControl).toBe("no-cache");

    const explicitIndex = resolver.resolve("/index.html");
    expect(explicitIndex.ok && path.basename(explicitIndex.asset.filePath)).toBe("index.html");

    const script = resolver.resolve("/assets/app.js");
    expect(script.ok && script.asset.contentType).toBe("text/javascript; charset=utf-8");
    expect(script.ok && script.asset.cacheControl).toBe("public, max-age=31536000, immutable");

    const stylesheet = resolver.resolve("/assets/app.css");
    expect(stylesheet.ok && stylesheet.asset.contentType).toBe("text/css; charset=utf-8");

    const spaRoute = resolver.resolve("/runs/run-1/inspector");
    expect(spaRoute.ok && path.basename(spaRoute.asset.filePath)).toBe("index.html");

    const missingAsset = resolver.resolve("/assets/missing.js");
    expect(missingAsset.ok).toBe(false);
    expect(!missingAsset.ok && missingAsset.status).toBe(404);

    // A dot in a route segment is treated as a missing file (no SPA fallback).
    const missingDotted = resolver.resolve("/reports/run.json");
    expect(missingDotted.ok).toBe(false);
  });

  it("rejects traversal, malformed URLs, backslashes, and symlink escapes", () => {
    const resolver = createStaticResolver(clientDir);
    for (const [candidate, status] of [
      ["/../package.json", 400],
      ["/assets/../../package.json", 400],
      ["/%2e%2e/package.json", 400],
      ["/assets/..%2f..%2fpackage.json", 400],
      ["/assets%5c..%5cindex.html", 400],
      ["/%E0%A4%A", 400],
      ["/assets", 404],
    ] as const) {
      const resolution = resolver.resolve(candidate);
      expect(resolution.ok, candidate).toBe(false);
      if (!resolution.ok) {
        expect(resolution.status, candidate).toBe(status);
      }
    }

    // A symlink inside assets pointing outside the client root is never served.
    const escaped = resolver.resolve("/assets/escape.txt");
    expect(escaped.ok).toBe(false);
    if (!escaped.ok) {
      expect(escaped.status).toBe(404);
    }
  });

  it("resolves the real built dashboard client when present", () => {
    const builtDir = path.join(REPO_ROOT, "packages", "sieve-ui", "dist", "client");
    if (!fs.existsSync(path.join(builtDir, "index.html"))) {
      // Full verification runs `pnpm build` before the test suite; this guard
      // keeps isolated package test runs useful before the client is built.
      return;
    }
    const resolver = createStaticResolver(builtDir);
    const index = resolver.resolve("/");
    expect(index.ok).toBe(true);
    if (!index.ok) {
      return;
    }
    const html = fs.readFileSync(index.asset.filePath, "utf8");
    const scriptMatch = /src="(\/assets\/[^"]+\.js)"/.exec(html);
    const styleMatch = /href="(\/assets\/[^"]+\.css)"/.exec(html);
    expect(scriptMatch?.[1]).toBeDefined();
    expect(styleMatch?.[1]).toBeDefined();
    const script = resolver.resolve(scriptMatch?.[1] ?? "");
    const style = resolver.resolve(styleMatch?.[1] ?? "");
    expect(script.ok && script.asset.contentType).toBe("text/javascript; charset=utf-8");
    expect(style.ok && style.asset.contentType).toBe("text/css; charset=utf-8");
  });
});
