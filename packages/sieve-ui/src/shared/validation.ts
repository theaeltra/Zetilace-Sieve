import * as v from "valibot";

import {
  type CommandParams,
  getCommandDefinition,
  orderedCommandOptions,
  type RunCommandParams,
} from "./registry.js";
import type {
  CommandId,
  CommandOption,
  CommandValidationIssue,
  IntegerFlagOption,
  OptionValue,
} from "./types.js";

export type ParamParseResult<P> =
  | { readonly success: true; readonly params: P }
  | { readonly success: false; readonly issues: readonly CommandValidationIssue[] };

/** Raised when normalized command parameters fail registry validation. */
export class CommandParamValidationError extends Error {
  readonly commandId: string;
  readonly issues: readonly CommandValidationIssue[];

  constructor(commandId: string, issues: readonly CommandValidationIssue[]) {
    super(`Invalid parameters for "${commandId}": ${issues[0]?.message ?? "invalid value"}`);
    this.name = "CommandParamValidationError";
    this.commandId = commandId;
    this.issues = issues;
  }
}

type ParseSurface = "all" | "run";

function nonEmptyStringMessage(minLength: number): string {
  return minLength === 1
    ? "expected a non-empty string"
    : `expected at least ${minLength} characters`;
}

function integerRangeMessage(option: IntegerFlagOption): string {
  if (option.min !== undefined && option.max !== undefined) {
    return `expected an integer between ${option.min} and ${option.max}`;
  }
  if (option.min !== undefined) {
    return `expected an integer greater than or equal to ${option.min}`;
  }
  if (option.max !== undefined) {
    return `expected an integer less than or equal to ${option.max}`;
  }
  return "expected an integer";
}

function buildIntegerSchema(option: IntegerFlagOption): v.GenericSchema<unknown, number> {
  const rangeMessage = integerRangeMessage(option);
  const numericInput = v.pipe(
    v.number("expected an integer or numeric string"),
    v.integer("expected an integer"),
  );
  const stringInput = v.pipe(
    v.string("expected an integer or numeric string"),
    v.regex(/^\d+$/, "expected a positive integer"),
    v.transform((value) => Number(value)),
  );
  return v.pipe(
    v.union([numericInput, stringInput], "expected an integer or numeric string"),
    v.check((value) => {
      if (!Number.isSafeInteger(value)) {
        return false;
      }
      if (option.min !== undefined && value < option.min) {
        return false;
      }
      if (option.max !== undefined && value > option.max) {
        return false;
      }
      return true;
    }, rangeMessage),
  );
}

function buildFieldSchema(option: CommandOption): v.GenericSchema<unknown, OptionValue> {
  if (option.kind === "positional") {
    return v.pipe(
      v.string("expected a string"),
      v.minLength(option.minLength, nonEmptyStringMessage(option.minLength)),
    );
  }
  switch (option.valueType) {
    case "string":
      return v.pipe(
        v.string("expected a string"),
        v.minLength(option.minLength, nonEmptyStringMessage(option.minLength)),
      );
    case "enum":
      return v.picklist([...option.choices], `expected one of: ${option.choices.join(", ")}`);
    case "boolean":
      return v.boolean("expected a boolean");
    case "integer":
      return buildIntegerSchema(option);
  }
}

function parseParams(
  commandId: string,
  input: unknown,
  surface: ParseSurface,
):
  | { readonly success: true; readonly params: Record<string, OptionValue> }
  | { readonly success: false; readonly issues: readonly CommandValidationIssue[] } {
  const definition = getCommandDefinition(commandId);
  if (definition === undefined) {
    return {
      success: false,
      issues: [{ key: "command", message: `Unknown command "${commandId}".` }],
    };
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return {
      success: false,
      issues: [{ key: "$", message: "expected an object of command parameters" }],
    };
  }

  const entries = input as Record<string, unknown>;
  const issues: CommandValidationIssue[] = [];
  const output: Record<string, OptionValue> = {};
  const knownKeys = new Set<string>();

  for (const option of orderedCommandOptions(definition)) {
    knownKeys.add(option.key);
    const raw = Object.hasOwn(entries, option.key) ? entries[option.key] : undefined;
    const present = raw !== undefined;

    if (surface === "run" && option.surface !== "run") {
      if (present) {
        issues.push({
          key: option.key,
          message: `Option "${option.key}" is CLI-only and cannot be used in UI runs.`,
        });
      }
      continue;
    }

    if (!present) {
      if (option.defaultValue !== undefined) {
        output[option.key] = option.defaultValue;
      } else if (option.required) {
        issues.push({ key: option.key, message: `Missing required parameter "${option.key}".` });
      }
      continue;
    }

    const result = v.safeParse(buildFieldSchema(option), raw);
    if (!result.success) {
      issues.push({
        key: option.key,
        message: result.issues[0]?.message ?? "invalid value",
      });
      continue;
    }
    output[option.key] = result.output;
  }

  const unknownKeys = Object.keys(entries)
    .filter((key) => !knownKeys.has(key))
    .sort();
  for (const key of unknownKeys) {
    issues.push({ key, message: `Unknown parameter "${key}".` });
  }

  if (issues.length > 0) {
    return { success: false, issues };
  }
  return { success: true, params: output };
}

/** Validates and normalizes every option, including CLI-only flags. */
export function parseCommandParams<C extends CommandId>(
  commandId: C,
  input: unknown,
): ParamParseResult<CommandParams<C>> {
  return parseParams(commandId, input, "all") as ParamParseResult<CommandParams<C>>;
}

/** Validates and normalizes only options available to UI runs. */
export function parseRunParams<C extends CommandId>(
  commandId: C,
  input: unknown,
): ParamParseResult<RunCommandParams<C>> {
  return parseParams(commandId, input, "run") as ParamParseResult<RunCommandParams<C>>;
}

/** Like `parseCommandParams`, but throws `CommandParamValidationError` on failure. */
export function validateCommandParams<C extends CommandId>(
  commandId: C,
  input: unknown,
): CommandParams<C> {
  const result = parseCommandParams(commandId, input);
  if (!result.success) {
    throw new CommandParamValidationError(commandId, result.issues);
  }
  return result.params;
}

/** Like `parseRunParams`, but throws `CommandParamValidationError` on failure. */
export function validateRunParams<C extends CommandId>(
  commandId: C,
  input: unknown,
): RunCommandParams<C> {
  const result = parseRunParams(commandId, input);
  if (!result.success) {
    throw new CommandParamValidationError(commandId, result.issues);
  }
  return result.params;
}
