import { type ArgsDef, parseArgs } from "citty";

import { mapFormatAlias, SMART_OUT_SENTINEL } from "./defaults.js";
import { CliInputError } from "./errors.js";

function camelize(value: string): string {
  return value.replace(/-([a-z0-9])/g, (_, character: string) => character.toUpperCase());
}

function kebabize(value: string): string {
  return value.replace(/[A-Z]/g, (character) => `-${character.toLowerCase()}`);
}

function toAliasList(alias: string | readonly string[] | undefined): string[] {
  if (alias === undefined) {
    return [];
  }
  return Array.isArray(alias) ? [...alias] : [alias as string];
}

interface CanonicalArgs {
  resolve(name: string): string | undefined;
  isValue(key: string): boolean;
  isBoolean(key: string): boolean;
}

function canonicalArgs(argsDef: ArgsDef): CanonicalArgs {
  const names = new Map<string, string>();
  for (const key of Object.keys(argsDef)) {
    const def = argsDef[key];
    names.set(key, key);
    names.set(kebabize(key), key);
    names.set(camelize(key), key);
    const alias = def !== undefined && "alias" in def ? def.alias : undefined;
    for (const entry of toAliasList(alias)) {
      names.set(entry, key);
    }
  }
  const resolve = (name: string): string | undefined => names.get(name);
  const isValue = (key: string): boolean => {
    const type = argsDef[key]?.type;
    return type === "string" || type === "enum";
  };
  const isBoolean = (key: string): boolean => argsDef[key]?.type === "boolean";
  return { resolve, isValue, isBoolean };
}

const FORMAT_LONG_FLAGS: Record<string, string> = {
  json: "json",
  html: "html",
  sarif: "sarif",
  table: "text",
};

const EXTRA_LONG_ALIASES: Record<string, string> = {
  ws: "workspace",
  limit: "max-paths",
};

const VALUE_SHORT_FLAGS: Record<string, string> = {
  f: "format",
  o: "out",
  w: "workspace",
  n: "max-paths",
  l: "lang",
};

function missingValueError(key: string, commandName: string): CliInputError {
  return new CliInputError(`Missing value for option --${key} (${commandName}).`);
}

/**
 * Normalizes human-friendly CLI spellings into canonical long flags before
 * strict validation and citty parsing:
 * - short flags and clusters (`-j`, `-H`, `-f json`, `-fjson`, `-jO`);
 * - optional `-o` / `--out` values (bare flag becomes the smart default path);
 * - long aliases (`--ws`, `--limit`, `--json`, `--html`, `--table`);
 * - format alias `table` -> `text`.
 *
 * Legacy long flags (`--format`, `--out <path>`, `--workspace`, etc.) remain
 * accepted unchanged.
 */
export function normalizeCliArgs(
  argsDef: ArgsDef,
  rawArgs: readonly string[],
  commandName: string,
): string[] {
  const canonical = canonicalArgs(argsDef);
  const output: string[] = [];

  const resolveFlagKey = (name: string): string | undefined => {
    const direct = canonical.resolve(name);
    if (direct !== undefined) {
      return direct;
    }
    const extra = EXTRA_LONG_ALIASES[name];
    if (extra !== undefined) {
      return canonical.resolve(extra);
    }
    return undefined;
  };

  const emitValueFlag = (key: string, value: string): void => {
    const mapped = key === "format" ? mapFormatAlias(value) : value;
    output.push(`--${key}`, mapped);
  };

  for (let index = 0; index < rawArgs.length; index += 1) {
    const token = rawArgs[index] ?? "";
    if (token === "--") {
      output.push(...rawArgs.slice(index));
      break;
    }

    if (token.startsWith("--")) {
      const body = token.slice(2);
      const equalsIndex = body.indexOf("=");
      const rawName = equalsIndex === -1 ? body : body.slice(0, equalsIndex);
      const explicitValue = equalsIndex === -1 ? undefined : body.slice(equalsIndex + 1);

      if (explicitValue === undefined && Object.hasOwn(FORMAT_LONG_FLAGS, rawName)) {
        const formatKey = canonical.resolve("format");
        if (formatKey === undefined) {
          throw new CliInputError(`Unknown option for ${commandName}: --${rawName}`);
        }
        emitValueFlag(formatKey, FORMAT_LONG_FLAGS[rawName] ?? "text");
        continue;
      }

      const negated = rawName.startsWith("no-") ? rawName.slice(3) : undefined;
      const lookupName = negated ?? rawName;
      const key = resolveFlagKey(lookupName);
      if (key === undefined) {
        // Preserve the raw token so strict validation reports the original name.
        output.push(token);
        continue;
      }
      if (negated !== undefined) {
        // `--no-<flag>` negations are forwarded untouched for citty/boolean parsing.
        output.push(token);
        continue;
      }

      if (canonical.isValue(key)) {
        if (explicitValue !== undefined) {
          emitValueFlag(key, explicitValue);
          continue;
        }
        if (key === "out") {
          const next = rawArgs[index + 1];
          if (next !== undefined && !next.startsWith("-")) {
            emitValueFlag(key, next);
            index += 1;
          } else {
            emitValueFlag(key, SMART_OUT_SENTINEL);
          }
          continue;
        }
        const next = rawArgs[index + 1];
        if (next !== undefined && !next.startsWith("-")) {
          emitValueFlag(key, next);
          index += 1;
        } else {
          output.push(`--${key}`);
        }
        continue;
      }

      if (canonical.isBoolean(key)) {
        output.push(explicitValue === undefined ? `--${key}` : `--${key}=${explicitValue}`);
        continue;
      }

      output.push(token);
      continue;
    }

    if (token.startsWith("-") && token.length > 1) {
      const body = token.slice(1);
      for (let charIndex = 0; charIndex < body.length; charIndex += 1) {
        const char = body[charIndex] ?? "";
        const rest = charIndex + 1 < body.length ? body.slice(charIndex + 1) : undefined;

        if (char === "j" || char === "H") {
          const formatKey = canonical.resolve("format");
          if (formatKey === undefined) {
            throw new CliInputError(`Unknown option for ${commandName}: -${char}`);
          }
          emitValueFlag(formatKey, char === "j" ? "json" : "html");
          continue;
        }

        const mappedName = VALUE_SHORT_FLAGS[char] ?? char;
        const key = canonical.resolve(mappedName);
        if (key === undefined) {
          throw new CliInputError(`Unknown option for ${commandName}: -${char}`);
        }
        if (canonical.isBoolean(key)) {
          output.push(`--${key}`);
          continue;
        }
        if (!canonical.isValue(key)) {
          throw new CliInputError(`Unknown option for ${commandName}: -${char}`);
        }

        if (key === "out") {
          if (rest !== undefined) {
            const value = rest.startsWith("=") ? rest.slice(1) : rest;
            emitValueFlag(key, value);
            break;
          }
          const next = rawArgs[index + 1];
          if (next !== undefined && !next.startsWith("-")) {
            emitValueFlag(key, next);
            index += 1;
            break;
          }
          emitValueFlag(key, SMART_OUT_SENTINEL);
          break;
        }

        if (rest !== undefined) {
          const value = rest.startsWith("=") ? rest.slice(1) : rest;
          emitValueFlag(key, value);
          break;
        }
        const next = rawArgs[index + 1];
        if (next !== undefined && !next.startsWith("-")) {
          emitValueFlag(key, next);
          index += 1;
          break;
        }
        output.push(`--${key}`);
        break;
      }
      continue;
    }

    output.push(token);
  }

  return output;
}

export interface StrictParseRequirements {
  /** Maximum number of positional arguments accepted (default unlimited). */
  maxPositionals?: number;
  /** Minimum number of positional arguments required (default 0). */
  minPositionals?: number;
  /** Long flag names (without `--`) that must be provided. */
  requiredFlags?: readonly string[];
}

export interface StrictParseResult<T extends ArgsDef> {
  /** Parsed values returned by citty. */
  parsed: ReturnType<typeof parseArgs<T>>;
  /** Normalized arguments safe to pass to `runCommand`. */
  normalized: string[];
}

function validateNormalizedArgs(
  argsDef: ArgsDef,
  normalized: readonly string[],
  commandName: string,
  requirements: StrictParseRequirements,
): void {
  const canonical = canonicalArgs(argsDef);
  const seenFlags = new Set<string>();
  let positionals = 0;
  let afterDoubleDash = false;
  let expectingValueFor: string | undefined;

  for (const token of normalized) {
    if (afterDoubleDash) {
      positionals += 1;
      continue;
    }
    if (expectingValueFor !== undefined) {
      if (token.startsWith("-") && token.length > 1) {
        throw missingValueError(expectingValueFor, commandName);
      }
      expectingValueFor = undefined;
      continue;
    }
    if (token === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (token.startsWith("--")) {
      const body = token.slice(2);
      const equalsIndex = body.indexOf("=");
      const name = equalsIndex === -1 ? body : body.slice(0, equalsIndex);
      const negated = name.startsWith("no-") ? name.slice(3) : undefined;
      const lookup = negated ?? name;
      const direct = canonical.resolve(lookup);
      const extra = EXTRA_LONG_ALIASES[lookup];
      const key = direct ?? (extra === undefined ? undefined : canonical.resolve(extra));
      if (key === undefined) {
        throw new CliInputError(`Unknown option for ${commandName}: --${name}`);
      }
      if (negated === undefined) {
        seenFlags.add(key);
        if (equalsIndex === -1 && canonical.isValue(key)) {
          expectingValueFor = name;
        }
      }
      continue;
    }
    if (token.startsWith("-") && token.length > 1) {
      throw new CliInputError(`Unknown option for ${commandName}: ${token}`);
    }
    positionals += 1;
  }

  if (expectingValueFor !== undefined) {
    throw missingValueError(expectingValueFor, commandName);
  }
  for (const required of requirements.requiredFlags ?? []) {
    const canonicalRequired = canonical.resolve(required) ?? required;
    if (!seenFlags.has(canonicalRequired)) {
      throw new CliInputError(`Missing required option --${required} for ${commandName}.`);
    }
  }
  if (requirements.minPositionals !== undefined && positionals < requirements.minPositionals) {
    throw new CliInputError(`Missing required argument for ${commandName}.`);
  }
  if (requirements.maxPositionals !== undefined && positionals > requirements.maxPositionals) {
    throw new CliInputError(
      `Too many positional arguments for ${commandName}: expected at most ${requirements.maxPositionals}.`,
    );
  }
}

/**
 * Normalizes shorthand flags/aliases, rejects unknown flags and surplus
 * positionals, and delegates value/enum validation to `citty`.
 */
export function parseStrictArgs<const T extends ArgsDef>(
  argsDef: T,
  rawArgs: readonly string[],
  commandName: string,
  requirements: StrictParseRequirements = {},
): StrictParseResult<T> {
  const normalized = normalizeCliArgs(argsDef, rawArgs, commandName);
  validateNormalizedArgs(argsDef, normalized, commandName, requirements);
  return {
    parsed: parseArgs(normalized, argsDef),
    normalized,
  };
}
