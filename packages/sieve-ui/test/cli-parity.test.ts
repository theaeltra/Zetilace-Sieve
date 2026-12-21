import * as v from "valibot";
import { describe, expect, it } from "vitest";

import {
  cyclesArgs,
  cyclesCommand,
  impactArgs,
  impactCommand,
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
  unusedArgs,
  unusedCommand,
} from "../../cli/src/commands.js";
import {
  cyclesOptionsSchema,
  impactOptionsSchema,
  intelStatusOptionsSchema,
  intelSyncOptionsSchema,
  reachOptionsSchema,
  reportOptionsSchema,
  scanOptionsSchema,
  traceOptionsSchema,
  unusedOptionsSchema,
} from "../../cli/src/schemas.js";
import {
  type CommandId,
  getCommandDefinition,
  orderedCommandOptions,
  parseCommandParams,
} from "../src/index.js";

interface CliArgLike {
  readonly type?: string;
  readonly alias?: string | readonly string[];
  readonly default?: unknown;
  readonly required?: boolean;
  readonly options?: readonly string[];
  readonly description?: string;
  readonly negativeDescription?: string;
}

interface CliCommandLike {
  readonly meta?: {
    readonly name?: string;
    readonly description?: string;
  };
}

interface CliCase {
  readonly id: CommandId;
  readonly path: readonly string[];
  readonly args: Readonly<Record<string, CliArgLike>>;
  readonly command: CliCommandLike;
}

const CLI_CASES: readonly CliCase[] = [
  {
    id: "scan",
    path: ["scan"],
    args: scanArgs as unknown as Record<string, CliArgLike>,
    command: scanCommand as unknown as CliCommandLike,
  },
  {
    id: "trace",
    path: ["trace"],
    args: traceArgs as unknown as Record<string, CliArgLike>,
    command: traceCommand as unknown as CliCommandLike,
  },
  {
    id: "unused",
    path: ["unused"],
    args: unusedArgs as unknown as Record<string, CliArgLike>,
    command: unusedCommand as unknown as CliCommandLike,
  },
  {
    id: "cycles",
    path: ["cycles"],
    args: cyclesArgs as unknown as Record<string, CliArgLike>,
    command: cyclesCommand as unknown as CliCommandLike,
  },
  {
    id: "report",
    path: ["report"],
    args: reportArgs as unknown as Record<string, CliArgLike>,
    command: reportCommand as unknown as CliCommandLike,
  },
  {
    id: "reach",
    path: ["reach"],
    args: reachArgs as unknown as Record<string, CliArgLike>,
    command: reachCommand as unknown as CliCommandLike,
  },
  {
    id: "impact",
    path: ["impact"],
    args: impactArgs as unknown as Record<string, CliArgLike>,
    command: impactCommand as unknown as CliCommandLike,
  },
  {
    id: "intel-sync",
    path: ["intel", "sync"],
    args: intelSyncArgs as unknown as Record<string, CliArgLike>,
    command: intelSyncCommand as unknown as CliCommandLike,
  },
  {
    id: "intel-status",
    path: ["intel", "status"],
    args: intelStatusArgs as unknown as Record<string, CliArgLike>,
    command: intelStatusCommand as unknown as CliCommandLike,
  },
];

function normalizeAliases(alias: string | readonly string[] | undefined): string[] {
  if (alias === undefined) {
    return [];
  }
  return typeof alias === "string" ? [alias] : [...alias];
}

interface SchemaCase {
  readonly id: CommandId;
  readonly schema: v.GenericSchema<unknown, unknown>;
  readonly input: Readonly<Record<string, unknown>>;
  readonly toCliInput: (params: Readonly<Record<string, unknown>>) => Record<string, unknown>;
  readonly stripDeterministic?: boolean;
}

const identity = (params: Readonly<Record<string, unknown>>): Record<string, unknown> => ({
  ...params,
});

const SCHEMA_CASES: readonly SchemaCase[] = [
  {
    id: "scan",
    schema: scanOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: {},
    toCliInput: (params) => ({ ...params, deterministic: true }),
    stripDeterministic: true,
  },
  {
    id: "trace",
    schema: traceOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: { pkg: "lodash" },
    toCliInput: (params) => {
      const { maxPaths, ...rest } = params;
      return { ...rest, maxPaths: String(maxPaths) };
    },
  },
  {
    id: "unused",
    schema: unusedOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: {},
    toCliInput: identity,
  },
  {
    id: "cycles",
    schema: cyclesOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: {},
    toCliInput: identity,
  },
  {
    id: "report",
    schema: reportOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: {},
    toCliInput: identity,
  },
  {
    id: "reach",
    schema: reachOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: {},
    toCliInput: identity,
  },
  {
    id: "impact",
    schema: impactOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: { pkg: "report-kit", from: "from", to: "to" },
    toCliInput: identity,
  },
  {
    id: "intel-sync",
    schema: intelSyncOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: { from: "snapshot" },
    toCliInput: identity,
  },
  {
    id: "intel-status",
    schema: intelStatusOptionsSchema as unknown as v.GenericSchema<unknown, unknown>,
    input: {},
    toCliInput: identity,
  },
];

describe("CLI parity", () => {
  it("matches the real CLI commands, flags, types, aliases, defaults, and EN descriptions", () => {
    for (const cliCase of CLI_CASES) {
      const definition = getCommandDefinition(cliCase.id);
      expect(definition.commandPath).toEqual(cliCase.path);
      expect(cliCase.command.meta?.name).toBe(cliCase.path.at(-1));
      expect(definition.description.en).toBe(cliCase.command.meta?.description);

      const registryOptions = new Map(
        orderedCommandOptions(definition).map((option) => [
          option.kind === "positional" ? option.key : option.flag,
          option,
        ]),
      );
      const cliNames = Object.keys(cliCase.args).sort();
      expect([...registryOptions.keys()].sort(), cliCase.id).toEqual(cliNames);

      for (const cliName of cliNames) {
        const cliArg = cliCase.args[cliName];
        const option = registryOptions.get(cliName);
        if (cliArg === undefined || option === undefined) {
          throw new Error(`Missing CLI parity metadata for ${cliCase.id}.${cliName}`);
        }

        if (cliCase.id === "intel-sync" && cliName === "from") {
          // Enforced by CLI dispatch (`requiredFlags`), not by the citty args definition.
          expect(option.required).toBe(true);
        } else if (cliArg.required === true) {
          expect(option.required, `${cliCase.id}.${cliName} required`).toBe(true);
        } else {
          expect(option.required, `${cliCase.id}.${cliName} required`).toBe(false);
        }

        if (cliArg.type === "positional") {
          expect(option.kind, `${cliCase.id}.${cliName} kind`).toBe("positional");
        } else {
          expect(option.kind, `${cliCase.id}.${cliName} kind`).toBe("flag");
          if (option.kind !== "flag") {
            continue;
          }
          if (cliArg.type === "enum") {
            expect(option.valueType).toBe("enum");
            if (option.valueType === "enum") {
              expect(option.choices, `${cliCase.id}.${cliName} choices`).toEqual(cliArg.options);
            }
          } else if (cliArg.type === "boolean") {
            expect(option.valueType).toBe("boolean");
          } else if (cliArg.type === "string") {
            if (option.valueType === "integer") {
              expect(option.valueType).toBe("integer");
            } else {
              expect(option.valueType).toBe("string");
            }
          } else {
            throw new Error(`Unexpected CLI arg type for ${cliCase.id}.${cliName}`);
          }
        }

        const hasCliDefault = Object.hasOwn(cliArg, "default") && cliArg.default !== undefined;
        if (hasCliDefault) {
          expect(option.defaultValue, `${cliCase.id}.${cliName} default`).toBeDefined();
          expect(String(option.defaultValue)).toBe(String(cliArg.default));
        } else {
          expect(option.defaultValue, `${cliCase.id}.${cliName} default`).toBeUndefined();
        }

        expect(option.description.en, `${cliCase.id}.${cliName} description`).toBe(
          cliArg.description ?? cliArg.negativeDescription,
        );
        if (option.kind === "flag") {
          expect(option.aliases?.short ?? [], `${cliCase.id}.${cliName} short aliases`).toEqual(
            normalizeAliases(cliArg.alias),
          );
        }
      }
    }
  });

  it("normalizes the same full option outputs as the CLI Valibot schemas", () => {
    for (const schemaCase of SCHEMA_CASES) {
      const ourResult = parseCommandParams(schemaCase.id, schemaCase.input);
      if (!ourResult.success) {
        throw new Error(`Registry rejected sample input for ${schemaCase.id}`);
      }
      const ourParams = ourResult.params as unknown as Record<string, unknown>;

      const cliResult = v.safeParse(schemaCase.schema, schemaCase.toCliInput(ourParams));
      expect(cliResult.success, `${schemaCase.id} CLI schema`).toBe(true);
      if (!cliResult.success) {
        continue;
      }
      const rawOutput = cliResult.output as Record<string, unknown>;
      const cliOutput: Record<string, unknown> =
        schemaCase.stripDeterministic === true
          ? Object.fromEntries(Object.entries(rawOutput).filter(([key]) => key !== "deterministic"))
          : { ...rawOutput };
      expect(cliOutput, `${schemaCase.id} normalized output`).toEqual(ourParams);
    }
  });

  it("rejects invalid trace integer strings like the CLI schema", () => {
    const traceSchema = traceOptionsSchema as unknown as v.GenericSchema<unknown, unknown>;
    for (const invalid of ["0", "1001", "1.5", "abc", "-1", ""]) {
      const cliResult = v.safeParse(traceSchema, {
        pkg: "lodash",
        dir: ".",
        maxPaths: invalid,
        format: "text",
        open: false,
        color: true,
      });
      const ourResult = parseCommandParams("trace", { pkg: "lodash", maxPaths: invalid });
      expect(cliResult.success, `CLI maxPaths ${invalid}`).toBe(false);
      expect(ourResult.success, `registry maxPaths ${invalid}`).toBe(false);
    }
  });
});
