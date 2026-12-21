import { buildCliCommand } from "../shared/command-builder.js";
import { type CommandParams, isCommandId } from "../shared/registry.js";
import type { CommandId, OptionValue } from "../shared/types.js";
import { validateRunParams } from "../shared/validation.js";
import { RunInputError } from "./errors.js";
import { resolveSandboxPath } from "./paths.js";

export type NormalizedRunParams = Readonly<Record<string, OptionValue>>;

/** Absolute paths resolved inside the active repository sandbox. */
export interface ResolvedRunPaths {
  readonly dir: string;
  readonly cacheDir?: string;
  readonly snapshotFrom?: string;
  readonly impactFrom?: string;
  readonly impactTo?: string;
}

export interface PreparedRun {
  readonly commandId: CommandId;
  /** Normalized parameters as supplied by the API (sandbox-relative paths). */
  readonly params: NormalizedRunParams;
  /** Absolute sandboxed paths used by runners. */
  readonly paths: ResolvedRunPaths;
  /** Equivalent CLI invocation shown in the UI and stored with the run. */
  readonly command: string;
}

function stringParam(params: NormalizedRunParams, key: string, fallback?: string): string {
  const value = params[key];
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (fallback !== undefined) {
    return fallback;
  }
  throw new RunInputError(`Missing string parameter "${key}".`, "INVALID_PARAMS");
}

function optionalStringParam(params: NormalizedRunParams, key: string): string | undefined {
  const value = params[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function equivalentCommand(commandId: CommandId, params: NormalizedRunParams): string {
  const typed = params as unknown as Partial<CommandParams<typeof commandId>>;
  return buildCliCommand(commandId, typed);
}

/**
 * Validates a UI run request against the command registry, resolves all path
 * parameters inside the canonical repository root, and renders the matching
 * CLI command. Never touches files outside the repository.
 */
export function prepareRun(commandId: string, rawParams: unknown, repoRoot: string): PreparedRun {
  if (!isCommandId(commandId)) {
    throw new RunInputError(`Unknown command "${commandId}".`, "UNKNOWN_COMMAND");
  }
  const validated = validateRunParams(commandId, rawParams);
  const params = validated as unknown as NormalizedRunParams;

  // Common repository directory positional/flag.
  const rawDir = optionalStringParam(params, "dir") ?? ".";
  const dirAbs = resolveSandboxPath(repoRoot, rawDir, "dir", {
    mustExist: true,
    requireDirectory: true,
  });

  let cacheDirAbs: string | undefined;
  const rawCacheDir = optionalStringParam(params, "cacheDir");
  if (rawCacheDir !== undefined) {
    cacheDirAbs = resolveSandboxPath(repoRoot, rawCacheDir, "cacheDir", {
      mustExist: false,
      requireDirectory: true,
    });
  }

  let snapshotFromAbs: string | undefined;
  let impactFromAbs: string | undefined;
  let impactToAbs: string | undefined;
  if (commandId === "intel-sync") {
    snapshotFromAbs = resolveSandboxPath(repoRoot, stringParam(params, "from"), "from", {
      mustExist: true,
    });
  }
  if (commandId === "impact") {
    impactFromAbs = resolveSandboxPath(repoRoot, stringParam(params, "from"), "from", {
      mustExist: true,
    });
    impactToAbs = resolveSandboxPath(repoRoot, stringParam(params, "to"), "to", {
      mustExist: true,
    });
  }

  const paths: ResolvedRunPaths = {
    dir: dirAbs,
    ...(cacheDirAbs !== undefined ? { cacheDir: cacheDirAbs } : {}),
    ...(snapshotFromAbs !== undefined ? { snapshotFrom: snapshotFromAbs } : {}),
    ...(impactFromAbs !== undefined ? { impactFrom: impactFromAbs } : {}),
    ...(impactToAbs !== undefined ? { impactTo: impactToAbs } : {}),
  };

  return {
    commandId,
    params,
    paths,
    command: equivalentCommand(commandId, params),
  };
}
