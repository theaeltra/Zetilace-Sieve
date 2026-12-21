import {
  CLI_BINARIES,
  type CommandParams,
  getCommandDefinition,
  orderedCommandOptions,
} from "./registry.js";
import type { BuildCliCommandOptions, CommandId, FlagOption } from "./types.js";
import { validateCommandParams } from "./validation.js";

/** Characters that are inert in POSIX shells when left unquoted. */
const SHELL_SAFE_TOKEN = /^[A-Za-z0-9_@%+=:,./-]+$/;

function quoteShellToken(token: string): string {
  if (SHELL_SAFE_TOKEN.test(token)) {
    return token;
  }
  return `'${token.replaceAll("'", "'\\''")}'`;
}

function isCliBinary(value: string): boolean {
  return (CLI_BINARIES as readonly string[]).includes(value);
}

function buildFlagTokens(
  flags: readonly FlagOption[],
  values: Readonly<Record<string, unknown>>,
): string[] {
  const tokens: string[] = [];
  for (const option of flags) {
    const value = values[option.key];
    if (value === undefined) {
      continue;
    }
    if (option.valueType === "boolean") {
      if (typeof value !== "boolean") {
        continue;
      }
      if (option.defaultValue === true) {
        if (!value) {
          tokens.push(
            option.negativeFlag !== undefined
              ? `--${option.negativeFlag}`
              : `--${option.flag}=false`,
          );
        }
      } else if (value) {
        tokens.push(`--${option.flag}`);
      }
      continue;
    }
    if (option.defaultValue !== undefined && value === option.defaultValue) {
      continue;
    }
    tokens.push(`--${option.flag}`, quoteShellToken(String(value)));
  }
  return tokens;
}

/**
 * Builds a deterministic, shell-safe `zsieve` invocation equivalent to the
 * normalized parameters. Defaults are omitted; positionals are always shown.
 * UI runs never include CLI-only flags, while builder callers may include them
 * to mirror terminal behavior.
 */
export function buildCliCommand<C extends CommandId>(
  commandId: C,
  params: Partial<CommandParams<C>> = {},
  options: BuildCliCommandOptions = {},
): string {
  const binary = options.binary ?? "zsieve";
  if (!isCliBinary(binary)) {
    throw new TypeError(`Unsupported CLI binary: ${String(binary)}`);
  }
  const definition = getCommandDefinition(commandId);
  if (definition === undefined) {
    throw new TypeError(`Unknown command: ${String(commandId)}`);
  }
  const normalized = validateCommandParams(commandId, params);
  const values = normalized as Readonly<Record<string, unknown>>;

  const positionals = orderedCommandOptions(definition).filter(
    (option) => option.kind === "positional",
  );
  const rawPositionals = positionals.map((option) => String(values[option.key]));
  const needsSeparator = rawPositionals.some((value) => value.startsWith("-"));
  const positionalTokens = rawPositionals.map(quoteShellToken);
  const flagTokens = buildFlagTokens(definition.flags, values);

  const tokens: string[] = [binary, ...definition.commandPath];
  if (needsSeparator) {
    tokens.push(...flagTokens, "--", ...positionalTokens);
  } else {
    tokens.push(...positionalTokens, ...flagTokens);
  }
  return tokens.join(" ");
}
