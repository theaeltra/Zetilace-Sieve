import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PathSandboxError, UiInputError } from "../src/server/errors.js";
import {
  canonicalizeRepositoryRoot,
  resolveSandboxPath,
  toRepoDisplayPath,
} from "../src/server/paths.js";
import { makeTempClientDir, makeTempDir } from "./helpers.js";

describe("repository root canonicalization and path sandbox", () => {
  let tempRoot: string;
  let repoDir: string;
  let outsideDir: string;

  beforeAll(() => {
    tempRoot = makeTempDir("paths");
    outsideDir = path.join(tempRoot, "outside");
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, "secret.txt"), "secret\n");

    repoDir = path.join(tempRoot, "repo");
    fs.mkdirSync(path.join(repoDir, "src"), { recursive: true });
    fs.mkdirSync(path.join(repoDir, "empty-dir"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, "package.json"), '{ "name": "sandbox-repo" }\n');
    fs.writeFileSync(path.join(repoDir, "src", "index.ts"), "export const x = 1;\n");
    fs.symlinkSync(outsideDir, path.join(repoDir, "escape-dir"));
    fs.symlinkSync(path.join(outsideDir, "secret.txt"), path.join(repoDir, "escape-file"));
    fs.symlinkSync(path.join(repoDir, "src"), path.join(repoDir, "inside-link"));
  });

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("requires an existing directory with a readable package.json", () => {
    const canonical = canonicalizeRepositoryRoot(repoDir);
    expect(canonical).toBe(fs.realpathSync(repoDir));

    expect(() => canonicalizeRepositoryRoot(path.join(tempRoot, "missing"))).toThrow(UiInputError);
    expect(() => canonicalizeRepositoryRoot(path.join(repoDir, "src", "index.ts"))).toThrow(
      UiInputError,
    );

    const emptyDir = path.join(tempRoot, "no-manifest");
    fs.mkdirSync(emptyDir, { recursive: true });
    expect(() => canonicalizeRepositoryRoot(emptyDir)).toThrow(UiInputError);
    expect(() => canonicalizeRepositoryRoot(emptyDir)).toThrow(/package\.json/);

    const fakeManifest = path.join(tempRoot, "dir-manifest");
    fs.mkdirSync(path.join(fakeManifest, "package.json"), { recursive: true });
    expect(() => canonicalizeRepositoryRoot(fakeManifest)).toThrow(UiInputError);
  });

  it("resolves existing paths inside the repository and displays POSIX relative paths", () => {
    const root = fs.realpathSync(repoDir);
    expect(resolveSandboxPath(root, ".", "dir", { requireDirectory: true })).toBe(root);
    expect(resolveSandboxPath(root, "src/index.ts", "dir")).toBe(
      path.join(root, "src", "index.ts"),
    );
    expect(resolveSandboxPath(root, "src", "dir", { requireDirectory: true })).toBe(
      path.join(root, "src"),
    );
    expect(resolveSandboxPath(root, "inside-link", "dir", { requireDirectory: true })).toBe(
      path.join(root, "src"),
    );
    expect(toRepoDisplayPath(root, path.join(root, "src", "index.ts"))).toBe("src/index.ts");
    expect(toRepoDisplayPath(root, root)).toBe(".");
    expect(toRepoDisplayPath(root, path.join(outsideDir, "secret.txt"))).toBe("secret.txt");
  });

  it("rejects traversal, absolute paths, backslashes, null bytes, and drive paths", () => {
    const root = fs.realpathSync(repoDir);
    const invalid = [
      "",
      "../outside/secret.txt",
      "src/../../outside/secret.txt",
      "src/..",
      "/etc/passwd",
      "\\\\server\\share",
      "src\\index.ts",
      "src/index.ts\u0000.png",
      "C:\\Windows\\win.ini",
      "C:/Windows/win.ini",
    ];
    for (const candidate of invalid) {
      expect(() => resolveSandboxPath(root, candidate, "dir"), candidate).toThrow(PathSandboxError);
    }
  });

  it("rejects symlinks that escape the repository", () => {
    const root = fs.realpathSync(repoDir);
    expect(() => resolveSandboxPath(root, "escape-dir", "dir")).toThrow(PathSandboxError);
    expect(() => resolveSandboxPath(root, "escape-file", "from")).toThrow(PathSandboxError);
    expect(() =>
      resolveSandboxPath(root, "escape-dir/nested", "cacheDir", { mustExist: false }),
    ).toThrow(PathSandboxError);
  });

  it("validates existence and directory requirements", () => {
    const root = fs.realpathSync(repoDir);
    expect(() => resolveSandboxPath(root, "does-not-exist", "dir")).toThrow(PathSandboxError);
    expect(() =>
      resolveSandboxPath(root, "src/index.ts", "dir", { requireDirectory: true }),
    ).toThrow(/directory/);
    expect(() =>
      resolveSandboxPath(root, "empty-dir", "dir", { mustExist: false, requireDirectory: true }),
    ).not.toThrow();
    expect(() =>
      resolveSandboxPath(root, "src/index.ts", "cacheDir", {
        mustExist: false,
        requireDirectory: true,
      }),
    ).toThrow(/directory/);
  });

  it("allows a non-existent descendant under a verified in-repo ancestor", () => {
    const root = fs.realpathSync(repoDir);
    const resolved = resolveSandboxPath(root, "src/generated/cache", "cacheDir", {
      mustExist: false,
      requireDirectory: true,
    });
    expect(resolved).toBe(path.join(root, "src", "generated", "cache"));
    expect(fs.existsSync(resolved)).toBe(false);
    // Resolution is side-effect free: nothing is created on disk.
    expect(fs.existsSync(path.join(root, "src", "generated"))).toBe(false);
  });

  it("works with a minimal client directory fixture", () => {
    const clientDir = makeTempClientDir(tempRoot);
    expect(fs.existsSync(path.join(clientDir, "index.html"))).toBe(true);
  });
});
