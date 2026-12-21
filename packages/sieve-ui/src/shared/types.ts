/**
 * Shared contracts for the Zetilace Sieve workbench.
 *
 * This module is environment-neutral: it is safe to import from Node.js
 * server code, build scripts, tests, and the browser client. Normalized
 * parameter types are derived from the command registry so option metadata
 * and TypeScript contracts cannot drift apart.
 */

export type UiLocale = "en" | "id";

export interface LocalizedText {
  readonly en: string;
  readonly id: string;
}

export type CommandCategoryId = "inventory" | "evidence" | "intelligence" | "output";

export type CommandId =
  | "scan"
  | "trace"
  | "unused"
  | "cycles"
  | "report"
  | "reach"
  | "impact"
  | "intel-sync"
  | "intel-status";

export type CliBinary = "zsieve" | "sieve" | "zs";

/** Options marked `cli-only` have terminal/file side effects and are never run by the UI. */
export type OptionSurface = "run" | "cli-only";

export interface CliAliases {
  /** Single-character aliases without the leading dash, e.g. `f`. */
  readonly short?: readonly string[];
  /** Alternative long spellings without the leading dashes, e.g. `ws`. */
  readonly long?: readonly string[];
}

/** A shorthand that sets a value for an option, e.g. `--json` or `-j`. */
export interface CliValueAlias {
  readonly spelling: string;
  readonly value: string;
}

interface BaseOption {
  /** Normalized parameter key used by API payloads, runners, and builders. */
  readonly key: string;
  readonly label: LocalizedText;
  readonly description: LocalizedText;
  readonly required: boolean;
  readonly surface: OptionSurface;
}

export interface PositionalOption extends BaseOption {
  readonly kind: "positional";
  /** One-based positional order. */
  readonly position: number;
  readonly valueType: "string";
  readonly minLength: number;
  readonly defaultValue?: string;
  readonly surface: "run";
}

interface BaseFlagOption extends BaseOption {
  readonly kind: "flag";
  /** Canonical long flag without leading dashes. */
  readonly flag: string;
  readonly aliases?: CliAliases;
  readonly valueAliases?: readonly CliValueAlias[];
  /** True when the CLI accepts the flag without a value (bare `-o` / `--out`). */
  readonly valueOptional?: boolean;
}

export interface StringFlagOption extends BaseFlagOption {
  readonly valueType: "string";
  readonly minLength: number;
  readonly defaultValue?: string;
}

export interface EnumFlagOption extends BaseFlagOption {
  readonly valueType: "enum";
  readonly choices: readonly string[];
  readonly defaultValue?: string;
}

export interface BooleanFlagOption extends BaseFlagOption {
  readonly valueType: "boolean";
  readonly defaultValue?: boolean;
  /** Long spelling accepted as the negation of a true-by-default boolean, e.g. `no-color`. */
  readonly negativeFlag?: string;
}

export interface IntegerFlagOption extends BaseFlagOption {
  readonly valueType: "integer";
  readonly min?: number;
  readonly max?: number;
  readonly defaultValue?: number;
}

export type FlagOption = StringFlagOption | EnumFlagOption | BooleanFlagOption | IntegerFlagOption;

export type CommandOption = PositionalOption | FlagOption;

export type OptionValue = string | number | boolean;

export interface CommandCategory {
  readonly id: CommandCategoryId;
  readonly label: LocalizedText;
  readonly description: LocalizedText;
}

export interface CommandDefinition {
  readonly id: CommandId;
  /** CLI path segments, e.g. `["intel", "sync"]`. */
  readonly commandPath: readonly string[];
  readonly aliases: readonly string[];
  readonly category: CommandCategoryId;
  readonly label: LocalizedText;
  readonly description: LocalizedText;
  readonly positionals: readonly PositionalOption[];
  readonly flags: readonly FlagOption[];
}

export interface BuildCliCommandOptions {
  readonly binary?: CliBinary;
}

export interface CommandValidationIssue {
  readonly key: string;
  readonly message: string;
}

/** Normalized parameter value for a single option. */
export type CommandParamValue = OptionValue;
