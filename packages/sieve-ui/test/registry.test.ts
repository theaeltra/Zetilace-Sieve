import { describe, expect, it } from "vitest";

import {
  COMMAND_CATEGORIES,
  COMMAND_REGISTRY,
  getCommandCategory,
  getCommandDefinition,
  isCommandId,
  orderedCommandOptions,
  type RunCommandParams,
  type ScanParams,
} from "../src/index.js";

const EXPECTED_COMMANDS = [
  { id: "scan", path: ["scan"], aliases: [], category: "inventory" },
  { id: "trace", path: ["trace"], aliases: ["why"], category: "evidence" },
  { id: "unused", path: ["unused"], aliases: [], category: "inventory" },
  { id: "cycles", path: ["cycles"], aliases: [], category: "inventory" },
  { id: "report", path: ["report"], aliases: ["html"], category: "output" },
  { id: "reach", path: ["reach"], aliases: [], category: "intelligence" },
  { id: "impact", path: ["impact"], aliases: [], category: "intelligence" },
  { id: "intel-sync", path: ["intel", "sync"], aliases: [], category: "intelligence" },
  { id: "intel-status", path: ["intel", "status"], aliases: [], category: "intelligence" },
] as const;

describe("command registry", () => {
  it("registers every real CLI leaf command in canonical order", () => {
    expect(COMMAND_REGISTRY.map((definition) => definition.id)).toEqual(
      EXPECTED_COMMANDS.map((entry) => entry.id),
    );
    for (const expected of EXPECTED_COMMANDS) {
      const definition = getCommandDefinition(expected.id);
      expect(definition.commandPath).toEqual(expected.path);
      expect(definition.aliases).toEqual(expected.aliases);
      expect(definition.category).toBe(expected.category);
    }
  });

  it("keeps localized labels and descriptions complete in EN and ID", () => {
    const assertLocalized = (
      scope: string,
      text: { readonly en: string; readonly id: string },
    ): void => {
      expect(text.en.trim(), `${scope} EN`).not.toBe("");
      expect(text.id.trim(), `${scope} ID`).not.toBe("");
    };
    for (const category of COMMAND_CATEGORIES) {
      assertLocalized(`category ${category.id} label`, category.label);
      assertLocalized(`category ${category.id} description`, category.description);
    }
    for (const definition of COMMAND_REGISTRY) {
      assertLocalized(`command ${definition.id} label`, definition.label);
      assertLocalized(`command ${definition.id} description`, definition.description);
      for (const option of orderedCommandOptions(definition)) {
        assertLocalized(`option ${definition.id}.${option.key} label`, option.label);
        assertLocalized(`option ${definition.id}.${option.key} description`, option.description);
      }
    }
  });

  it("uses unique ids, keys, flags, and categories", () => {
    const ids = new Set<string>();
    const categories = new Set<string>();
    for (const category of COMMAND_CATEGORIES) {
      expect(categories.has(category.id)).toBe(false);
      categories.add(category.id);
      expect(getCommandCategory(category.id)).toBe(category);
    }
    for (const definition of COMMAND_REGISTRY) {
      expect(ids.has(definition.id)).toBe(false);
      ids.add(definition.id);
      expect(categories.has(definition.category)).toBe(true);

      const keys = new Set<string>();
      const flags = new Set<string>();
      for (const option of orderedCommandOptions(definition)) {
        expect(keys.has(option.key), `${definition.id} duplicate key ${option.key}`).toBe(false);
        keys.add(option.key);
        if (option.kind === "flag") {
          expect(flags.has(option.flag), `${definition.id} duplicate flag ${option.flag}`).toBe(
            false,
          );
          flags.add(option.flag);
          expect(option.flag).toMatch(/^[a-z][a-z0-9-]*$/);
        }
      }

      const positions = definition.positionals.map((option) => option.position);
      expect(positions).toEqual(positions.map((_, index) => index + 1));
      for (const positional of definition.positionals) {
        expect(positional.surface).toBe("run");
      }
    }
  });

  it("describes valid flag aliases, shorthands, and defaults", () => {
    for (const definition of COMMAND_REGISTRY) {
      for (const option of orderedCommandOptions(definition)) {
        if (option.kind !== "flag") {
          continue;
        }
        const flag = option;
        for (const short of flag.aliases?.short ?? []) {
          expect(short).toMatch(/^[A-Za-z]$/);
        }
        for (const long of flag.aliases?.long ?? []) {
          expect(long).toMatch(/^[a-z][a-z0-9-]*$/);
          expect(long).not.toBe(flag.flag);
        }
        if (flag.valueType === "boolean" && flag.negativeFlag !== undefined) {
          expect(flag.defaultValue).toBe(true);
          expect(flag.negativeFlag).toMatch(/^no-[a-z][a-z0-9-]*$/);
        }
        if (flag.valueType === "enum") {
          expect(flag.choices.length).toBeGreaterThan(0);
          if (flag.defaultValue !== undefined) {
            expect(flag.choices).toContain(flag.defaultValue);
          }
          for (const alias of flag.valueAliases ?? []) {
            expect(alias.spelling.startsWith("-")).toBe(true);
            expect(flag.choices).toContain(alias.value);
          }
        } else {
          expect(flag.valueAliases).toBeUndefined();
        }
        if (flag.valueType === "integer" && flag.defaultValue !== undefined) {
          if (flag.min !== undefined) {
            expect(flag.defaultValue).toBeGreaterThanOrEqual(flag.min);
          }
          if (flag.max !== undefined) {
            expect(flag.defaultValue).toBeLessThanOrEqual(flag.max);
          }
        }
      }
    }
  });

  it("keeps CLI-only options out of UI runs", () => {
    const cliOnly = new Map<string, string[]>();
    for (const definition of COMMAND_REGISTRY) {
      cliOnly.set(
        definition.id,
        orderedCommandOptions(definition)
          .filter((option) => option.surface === "cli-only")
          .map((option) => option.key),
      );
    }
    expect(cliOnly.get("scan")).toEqual(["out", "failOn", "open", "color"]);
    expect(cliOnly.get("trace")).toEqual(["out", "open", "color"]);
    expect(cliOnly.get("unused")).toEqual(["out", "open", "failOnUnused", "color"]);
    expect(cliOnly.get("cycles")).toEqual(["out", "open", "color"]);
    expect(cliOnly.get("report")).toEqual(["out", "open"]);
    expect(cliOnly.get("reach")).toEqual(["out", "open", "color"]);
    expect(cliOnly.get("impact")).toEqual(["out", "open", "color"]);
    expect(cliOnly.get("intel-sync")).toEqual([]);
    expect(cliOnly.get("intel-status")).toEqual([]);
  });

  it("narrows ids and orders options deterministically", () => {
    expect(isCommandId("scan")).toBe(true);
    expect(isCommandId("intel-status")).toBe(true);
    expect(isCommandId("why")).toBe(false);
    expect(isCommandId("")).toBe(false);
    expect(isCommandId(42)).toBe(false);
    expect(getCommandDefinition("missing")).toBeUndefined();

    const trace = getCommandDefinition("trace");
    expect(orderedCommandOptions(trace).map((option) => option.key)).toEqual([
      "pkg",
      "dir",
      "workspace",
      "maxPaths",
      "format",
      "out",
      "open",
      "color",
    ]);
  });

  it("derives typed parameter contracts from registry entries", () => {
    const runParams: RunCommandParams<"scan"> = {
      dir: ".",
      format: "json",
      adapter: "auto",
      offline: false,
      lang: "en",
    };
    const fullParams: ScanParams = {
      ...runParams,
      out: "report.json",
      failOn: "none",
      open: false,
      color: true,
    };
    expect(fullParams.format).toBe("json");

    // @ts-expect-error CLI-only `out` is excluded from UI run parameters.
    const invalidRunParams: RunCommandParams<"scan"> = { ...runParams, out: "report.json" };
    expect(invalidRunParams.format).toBe("json");
  });
});
