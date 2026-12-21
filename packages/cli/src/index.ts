#!/usr/bin/env node
/**
 * `@zetilace/sieve` CLI entrypoint (`zsieve`, aliases `sieve`, `zs`).
 *
 * Commands: `scan`, `trace` (`why`), `unused`, `cycles`, `report` (`html`),
 * `reach`, `impact`, `intel sync`, `intel status`, and local `ui`.
 * Exit codes: `0` clean/passed, `1` policy threshold triggered,
 * `2` input/configuration error, `3` unexpected internal error.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GraphInputError, SCHEMA_VERSION } from "@zetilace/sieve-graph";
import { ImpactInputError } from "@zetilace/sieve-impact";
import { IntelInputError } from "@zetilace/sieve-intel";
import { type ArgsDef, type CommandDef, defineCommand, renderUsage, runCommand } from "citty";

import {
  cyclesArgs,
  cyclesCommand,
  impactArgs,
  impactCommand,
  intelCommand,
  intelStatusArgs,
  intelStatusCommand,
  intelSyncArgs,
  intelSyncCommand,
  reachArgs,
  reachCommand,
  reportArgs,
  reportCommand,
  scanArgs,
  scanCommand,
  traceArgs,
  traceCommand,
  uiArgs,
  uiCommand,
  unusedArgs,
  unusedCommand,
} from "./commands.js";
import { CliInputError, errorMessage } from "./errors.js";
import { parseStrictArgs, type StrictParseRequirements } from "./parse.js";
import { CLI_VERSION } from "./version.js";

export { SCHEMA_VERSION };

export const CLI_BINARIES = ["zsieve", "sieve", "zs"] as const;

export const rootCommand = defineCommand({
  meta: {
    name: "zsieve",
    version: CLI_VERSION,
    description: "Zetilace Sieve — deterministic, local-first dependency intelligence",
  },
  subCommands: {
    scan: scanCommand,
    trace: traceCommand,
    unused: unusedCommand,
    cycles: cyclesCommand,
    report: reportCommand,
    reach: reachCommand,
    impact: impactCommand,
    intel: intelCommand,
    ui: uiCommand,
  },
});

const COMMAND_ALIASES: Record<string, string> = {
  why: "trace",
  html: "report",
};

const KNOWN_COMMANDS = new Set([
  "scan",
  "trace",
  "unused",
  "cycles",
  "report",
  "reach",
  "impact",
  "intel",
  "ui",
  ...Object.keys(COMMAND_ALIASES),
]);

function rootHelpText(): string {
  return `Zetilace Sieve — deterministic, local-first dependency intelligence

USAGE
  zsieve [command] [options]
  zsieve                     Scan the current directory (same as \`zsieve scan .\`)
  zsieve <dir>               Scan a directory with smart defaults

QUICK COMMANDS
  zsieve                          Scan current project (text)
  zsieve -j                       Scan current project as JSON
  zsieve scan <dir> -f html -o    Write .sieve/report.html
  zsieve report <dir> -o [path]   Generate standalone offline HTML report
  zsieve html <dir> -O            Generate and open the HTML report
  zsieve why <pkg>                Trace dependency paths and usages (alias: trace)
  zsieve unused [dir]             List unused, phantom, and indeterminate packages
  zsieve cycles [dir]             List dependency cycles
  zsieve reach [dir]              Vulnerability reachability proofs from local intel cache
  zsieve impact <pkg> <from> <to> Diff public .d.ts APIs and map affected call sites
  zsieve intel sync --from <dir>  Import offline OSV snapshot into the local SQLite cache
  zsieve intel status             Show local intel cache status
  zsieve ui [--port <n>] [--cwd <path>] [--no-open]
                                  Launch the local-only offline dashboard (Ctrl+C stops)

SHARED SHORTHANDS
  -f, --format <table|json|html|sarif>   Output format (table aliases text)
  -j, --json                             JSON output
  -H, --html                             HTML output
  -o, --out [path]                       Output path; bare flag uses .sieve/report.<ext>
  -w, --ws, --workspace <name>           Restrict trace to one workspace
  -n, --limit, --max-paths <n>           Maximum shortest paths (trace)
  -l, --lang <en|id>                     HTML report language (default: en)
  -O, --open                             Open written output locally (best effort)
  --no-color                             Disable ANSI terminal colors

COMMANDS
  scan, trace (why), unused, cycles, report (html), reach, impact,
  intel (sync, status), ui

Run \`zsieve <command> --help\` for full command options.
`;
}

function hasHelpFlag(rawArgs: readonly string[]): boolean {
  for (const token of rawArgs) {
    if (token === "--") {
      return false;
    }
    if (token === "--help" || token === "-h") {
      return true;
    }
  }
  return false;
}

function isCittyError(error: unknown): error is Error {
  return (
    error instanceof Error &&
    (error.name === "CLIError" ||
      ("code" in error &&
        typeof (error as { code?: unknown }).code === "string" &&
        (error as { code: string }).code.startsWith("E")))
  );
}

async function printUsage<T extends ArgsDef>(
  command: CommandDef<T>,
  parent?: CommandDef<ArgsDef>,
): Promise<void> {
  const usage = await renderUsage(command, parent as CommandDef<T> | undefined);
  process.stdout.write(`${usage}\n`);
}

async function runStrict<T extends ArgsDef>(
  command: CommandDef<T>,
  argsDef: T,
  rawArgs: readonly string[],
  commandName: string,
  requirements: StrictParseRequirements = {},
): Promise<number> {
  const { normalized } = parseStrictArgs(argsDef, rawArgs, commandName, requirements);
  const { result } = await runCommand(command, { rawArgs: normalized });
  return typeof result === "number" ? result : 0;
}

function isImplicitScanPath(token: string): boolean {
  if (
    token === "." ||
    token === ".." ||
    token.startsWith("./") ||
    token.startsWith("../") ||
    path.isAbsolute(token)
  ) {
    return true;
  }
  try {
    return fs.statSync(path.resolve(token)).isDirectory();
  } catch {
    return false;
  }
}

async function dispatch(rawArgs: readonly string[]): Promise<number> {
  const [first, ...rest] = rawArgs;
  if (first === "--version" || first === "-v") {
    process.stdout.write(`${CLI_VERSION}\n`);
    return 0;
  }
  if (first === undefined) {
    return runStrict(scanCommand, scanArgs, [], "scan", { maxPositionals: 1 });
  }
  if (first === "--help" || first === "-h" || first === "help") {
    process.stdout.write(rootHelpText());
    return 0;
  }
  if (first.startsWith("-")) {
    if (hasHelpFlag(rawArgs)) {
      await printUsage(scanCommand, rootCommand);
      return 0;
    }
    return runStrict(scanCommand, scanArgs, rawArgs, "scan", { maxPositionals: 1 });
  }
  if (!KNOWN_COMMANDS.has(first) && isImplicitScanPath(first)) {
    return runStrict(scanCommand, scanArgs, rawArgs, "scan", { maxPositionals: 1 });
  }

  const commandName = COMMAND_ALIASES[first] ?? first;
  switch (commandName) {
    case "scan": {
      if (hasHelpFlag(rest)) {
        await printUsage(scanCommand, rootCommand);
        return 0;
      }
      return runStrict(scanCommand, scanArgs, rest, "scan", { maxPositionals: 1 });
    }
    case "trace": {
      if (hasHelpFlag(rest)) {
        await printUsage(traceCommand, rootCommand);
        return 0;
      }
      return runStrict(traceCommand, traceArgs, rest, "trace", {
        minPositionals: 1,
        maxPositionals: 1,
      });
    }
    case "unused": {
      if (hasHelpFlag(rest)) {
        await printUsage(unusedCommand, rootCommand);
        return 0;
      }
      return runStrict(unusedCommand, unusedArgs, rest, "unused", { maxPositionals: 1 });
    }
    case "cycles": {
      if (hasHelpFlag(rest)) {
        await printUsage(cyclesCommand, rootCommand);
        return 0;
      }
      return runStrict(cyclesCommand, cyclesArgs, rest, "cycles", { maxPositionals: 1 });
    }
    case "report": {
      if (hasHelpFlag(rest)) {
        await printUsage(reportCommand, rootCommand);
        return 0;
      }
      return runStrict(reportCommand, reportArgs, rest, "report", { maxPositionals: 1 });
    }
    case "reach": {
      if (hasHelpFlag(rest)) {
        await printUsage(reachCommand, rootCommand);
        return 0;
      }
      return runStrict(reachCommand, reachArgs, rest, "reach", { maxPositionals: 1 });
    }
    case "impact": {
      if (hasHelpFlag(rest)) {
        await printUsage(impactCommand, rootCommand);
        return 0;
      }
      return runStrict(impactCommand, impactArgs, rest, "impact", {
        minPositionals: 3,
        maxPositionals: 3,
      });
    }
    case "intel": {
      const [subcommand, ...subRest] = rest;
      if (
        subcommand === undefined ||
        subcommand === "--help" ||
        subcommand === "-h" ||
        subcommand === "help"
      ) {
        await printUsage(intelCommand, rootCommand);
        return 0;
      }
      if (subcommand === "sync") {
        if (hasHelpFlag(subRest)) {
          await printUsage(intelSyncCommand, intelCommand);
          return 0;
        }
        return runStrict(intelSyncCommand, intelSyncArgs, subRest, "intel sync", {
          maxPositionals: 0,
          requiredFlags: ["from"],
        });
      }
      if (subcommand === "status") {
        if (hasHelpFlag(subRest)) {
          await printUsage(intelStatusCommand, intelCommand);
          return 0;
        }
        return runStrict(intelStatusCommand, intelStatusArgs, subRest, "intel status", {
          maxPositionals: 0,
        });
      }
      throw new CliInputError(
        `Unknown intel subcommand: ${subcommand}. Run \`zsieve intel --help\` for usage.`,
      );
    }
    case "ui": {
      if (hasHelpFlag(rest)) {
        await printUsage(uiCommand, rootCommand);
        return 0;
      }
      return runStrict(uiCommand, uiArgs, rest, "ui", { maxPositionals: 0 });
    }
    default:
      throw new CliInputError(`Unknown command: ${first}. Run \`zsieve --help\` for usage.`);
  }
}

/** Runs the CLI with explicit arguments and returns the process exit code. */
export async function main(rawArgs: readonly string[] = process.argv.slice(2)): Promise<number> {
  try {
    return await dispatch(rawArgs);
  } catch (error) {
    if (
      error instanceof CliInputError ||
      error instanceof GraphInputError ||
      error instanceof ImpactInputError ||
      error instanceof IntelInputError ||
      isCittyError(error)
    ) {
      process.stderr.write(`Error: ${errorMessage(error)}\n`);
      return 2;
    }
    process.stderr.write(`Unexpected error: ${errorMessage(error)}\n`);
    return 3;
  }
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  try {
    return fs.realpathSync(path.resolve(entry)) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  }
}

if (isDirectExecution()) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`Unexpected error: ${errorMessage(error)}\n`);
      process.exitCode = 3;
    },
  );
}
