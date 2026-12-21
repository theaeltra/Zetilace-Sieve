import fs from "node:fs";
import path from "node:path";

import { errorMessage, PathSandboxError, UiInputError } from "./errors.js";

function isInsideRoot(rootDir: string, candidate: string): boolean {
  return candidate === rootDir || candidate.startsWith(`${rootDir}${path.sep}`);
}

/**
 * Canonicalizes the active repository directory and requires a readable
 * `package.json` at its root.
 */
export function canonicalizeRepositoryRoot(cwd: string): string {
  const resolved = path.resolve(cwd);
  let stats: fs.Stats;
  try {
    stats = fs.statSync(resolved);
  } catch {
    throw new UiInputError(`Repository directory not found: ${cwd}`);
  }
  if (!stats.isDirectory()) {
    throw new UiInputError(`Repository path is not a directory: ${cwd}`);
  }
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(resolved);
  } catch (error) {
    throw new UiInputError(`Unable to resolve repository directory ${cwd}: ${errorMessage(error)}`);
  }
  const manifestPath = path.join(rootReal, "package.json");
  try {
    if (!fs.statSync(manifestPath).isFile()) {
      throw new UiInputError(`No package.json found in ${rootReal}`);
    }
  } catch (error) {
    if (error instanceof UiInputError) {
      throw error;
    }
    throw new UiInputError(`No package.json found in ${rootReal}`);
  }
  return rootReal;
}

function rejectRawPath(key: string, raw: string): void {
  if (raw.length === 0) {
    throw new PathSandboxError(key, `Path "${key}" must not be empty.`);
  }
  if (raw.includes("\0")) {
    throw new PathSandboxError(key, `Path "${key}" contains a null byte.`);
  }
  if (raw.includes("\\")) {
    throw new PathSandboxError(key, `Path "${key}" must use POSIX "/" separators.`);
  }
  if (raw.startsWith("/") || path.posix.isAbsolute(raw) || /^[A-Za-z]:/.test(raw)) {
    throw new PathSandboxError(key, `Path "${key}" must be relative to the repository root.`);
  }
  if (raw.split("/").some((segment) => segment === "..")) {
    throw new PathSandboxError(key, `Path "${key}" must not contain ".." traversal segments.`);
  }
}

export interface SandboxPathOptions {
  /** Paths that must already exist (files or directories). */
  readonly mustExist?: boolean;
  /** When set, an existing path must be a directory. */
  readonly requireDirectory?: boolean;
}

/**
 * Resolves a user-supplied relative path inside the canonical repository root.
 * Rejects absolute paths, traversal segments, backslashes, null bytes, and
 * symlinks whose real target escapes the repository.
 */
export function resolveSandboxPath(
  rootReal: string,
  raw: string,
  key: string,
  options: SandboxPathOptions = {},
): string {
  rejectRawPath(key, raw);
  const candidate = path.resolve(rootReal, raw);
  if (!isInsideRoot(rootReal, candidate)) {
    throw new PathSandboxError(key, `Path "${key}" escapes the repository root.`);
  }

  const mustExist = options.mustExist ?? true;
  if (mustExist) {
    let real: string;
    try {
      real = fs.realpathSync(candidate);
    } catch {
      throw new PathSandboxError(key, `Path "${key}" does not exist inside the repository.`);
    }
    if (!isInsideRoot(rootReal, real)) {
      throw new PathSandboxError(key, `Path "${key}" resolves outside the repository root.`);
    }
    if (options.requireDirectory) {
      let stats: fs.Stats;
      try {
        stats = fs.statSync(real);
      } catch (error) {
        throw new PathSandboxError(key, `Unable to inspect "${key}": ${errorMessage(error)}`);
      }
      if (!stats.isDirectory()) {
        throw new PathSandboxError(key, `Path "${key}" must be a directory.`);
      }
    }
    return real;
  }

  // The leaf may not exist yet (for example a SQLite cache directory). Walk up
  // to the nearest existing ancestor and verify that its real path is inside
  // the repository before allowing the server to create descendants.
  let probe = candidate;
  while (true) {
    try {
      fs.lstatSync(probe);
      break;
    } catch {
      const parent = path.dirname(probe);
      if (parent === probe) {
        throw new PathSandboxError(key, `Unable to resolve "${key}" inside the repository.`);
      }
      probe = parent;
    }
  }
  let realProbe: string;
  try {
    realProbe = fs.realpathSync(probe);
  } catch {
    throw new PathSandboxError(key, `Unable to resolve "${key}" inside the repository.`);
  }
  if (!isInsideRoot(rootReal, realProbe)) {
    throw new PathSandboxError(key, `Path "${key}" resolves outside the repository root.`);
  }
  const tail = path.relative(probe, candidate);
  const resolved = tail.length === 0 ? realProbe : path.resolve(realProbe, tail);
  if (!isInsideRoot(rootReal, resolved)) {
    throw new PathSandboxError(key, `Path "${key}" escapes the repository root.`);
  }
  try {
    const stats = fs.lstatSync(resolved);
    if (stats.isSymbolicLink()) {
      const realExisting = fs.realpathSync(resolved);
      if (!isInsideRoot(rootReal, realExisting)) {
        throw new PathSandboxError(key, `Path "${key}" resolves outside the repository root.`);
      }
      if (options.requireDirectory && !fs.statSync(realExisting).isDirectory()) {
        throw new PathSandboxError(key, `Path "${key}" must be a directory.`);
      }
      return realExisting;
    }
    if (options.requireDirectory && !stats.isDirectory()) {
      throw new PathSandboxError(key, `Path "${key}" must be a directory.`);
    }
  } catch (error) {
    if (error instanceof PathSandboxError) {
      throw error;
    }
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      // Leaf still does not exist; the existing ancestor was already verified.
      return resolved;
    }
    throw new PathSandboxError(key, `Unable to inspect "${key}": ${errorMessage(error)}`);
  }
  return resolved;
}

/** Converts an absolute path inside the repository to a POSIX display path. */
export function toRepoDisplayPath(rootReal: string, absolutePath: string): string {
  const relative = path.relative(rootReal, absolutePath);
  if (relative.length === 0) {
    return ".";
  }
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return path.basename(absolutePath);
  }
  return relative.split(path.sep).join("/");
}
