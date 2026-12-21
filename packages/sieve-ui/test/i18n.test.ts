import { describe, expect, it } from "vitest";

import {
  localizeText,
  resolveUiLocale,
  translateUiText,
  UI_DICT,
  UI_LOCALES,
  type UiTextKey,
} from "../src/index.js";

function placeholders(template: string): string[] {
  return [...template.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1] ?? "").sort();
}

describe("workbench EN/ID dictionary", () => {
  it("keeps identical key sets with non-empty EN and ID values", () => {
    expect([...UI_LOCALES]).toEqual(["en", "id"]);
    const enKeys = Object.keys(UI_DICT.en).sort();
    const idKeys = Object.keys(UI_DICT.id).sort();
    expect(idKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(50);
    for (const key of enKeys) {
      const textKey = key as UiTextKey;
      expect(UI_DICT.en[textKey].trim(), `EN ${key}`).not.toBe("");
      expect(UI_DICT.id[textKey].trim(), `ID ${key}`).not.toBe("");
    }
  });

  it("keeps interpolation placeholders in parity across locales", () => {
    for (const key of Object.keys(UI_DICT.en) as UiTextKey[]) {
      expect(placeholders(UI_DICT.id[key]), `ID ${key}`).toEqual(placeholders(UI_DICT.en[key]));
    }
  });

  it("translates and interpolates EN/ID strings", () => {
    expect(translateUiText("en", "preview.title")).toBe("Equivalent CLI Command");
    expect(translateUiText("id", "preview.title")).toBe("Perintah CLI Ekuivalen");
    expect(translateUiText("en", "result.count", { shown: 2, total: 5 })).toBe("2 of 5 findings");
    expect(translateUiText("id", "result.count", { shown: 2, total: 5 })).toBe("2 dari 5 temuan");
    expect(translateUiText("id", "history.count", { count: 3 })).toBe("3 eksekusi dalam sesi ini");
    expect(translateUiText("en", "result.count", { shown: 2 })).toBe("2 of {total} findings");
    expect(translateUiText("en", "missing.key" as UiTextKey)).toBe("missing.key");
  });

  it("resolves locales and localizes registry text pairs", () => {
    expect(resolveUiLocale("id")).toBe("id");
    expect(resolveUiLocale("en")).toBe("en");
    expect(resolveUiLocale("fr")).toBe("en");
    expect(resolveUiLocale(undefined)).toBe("en");
    expect(localizeText({ en: "Directory", id: "Direktori" }, "en")).toBe("Directory");
    expect(localizeText({ en: "Directory", id: "Direktori" }, "id")).toBe("Direktori");
  });
});
