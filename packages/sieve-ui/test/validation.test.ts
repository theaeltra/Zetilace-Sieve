import { describe, expect, it } from "vitest";

import {
  type CommandId,
  CommandParamValidationError,
  parseCommandParams,
  parseRunParams,
  validateCommandParams,
  validateRunParams,
} from "../src/index.js";

function expectFailure(result: ReturnType<typeof parseRunParams>): readonly {
  key: string;
  message: string;
}[] {
  expect(result.success).toBe(false);
  return result.success ? [] : result.issues;
}

function expectSingleIssue(
  commandId: CommandId,
  input: Record<string, unknown>,
  key: string,
  message: string,
): void {
  const result = parseRunParams(commandId, input);
  expect(expectFailure(result)).toEqual([{ key, message }]);
}

describe("command parameter validation", () => {
  it("applies UI-safe defaults for every command", () => {
    expect(parseRunParams("scan", {})).toEqual({
      success: true,
      params: { dir: ".", format: "text", adapter: "auto", offline: false, lang: "en" },
    });
    expect(parseRunParams("trace", { pkg: "lodash" })).toEqual({
      success: true,
      params: { pkg: "lodash", dir: ".", maxPaths: 5, format: "text" },
    });
    expect(parseRunParams("unused", {})).toEqual({
      success: true,
      params: { dir: ".", includeDev: false, format: "text" },
    });
    expect(parseRunParams("cycles", {})).toEqual({
      success: true,
      params: { dir: ".", format: "text", adapter: "auto", offline: false },
    });
    expect(parseRunParams("report", {})).toEqual({
      success: true,
      params: {
        dir: ".",
        theme: "light",
        format: "html",
        lang: "en",
        adapter: "auto",
        offline: false,
      },
    });
    expect(parseRunParams("reach", {})).toEqual({
      success: true,
      params: {
        dir: ".",
        cacheDir: ".sieve",
        format: "text",
        adapter: "auto",
        offline: false,
        lang: "en",
      },
    });
    expect(parseRunParams("impact", { pkg: "report-kit", from: "from", to: "to" })).toEqual({
      success: true,
      params: {
        pkg: "report-kit",
        from: "from",
        to: "to",
        dir: ".",
        format: "text",
        adapter: "auto",
        offline: false,
        lang: "en",
      },
    });
    expect(parseRunParams("intel-sync", { from: "snapshot" })).toEqual({
      success: true,
      params: { from: "snapshot", cacheDir: ".sieve", format: "text" },
    });
    expect(parseRunParams("intel-status", {})).toEqual({
      success: true,
      params: { cacheDir: ".sieve", format: "text" },
    });
  });

  it("rejects CLI-only options in UI runs but accepts them in full CLI params", () => {
    const runResult = parseRunParams("scan", {
      format: "json",
      out: "report.json",
      open: true,
      color: false,
      failOn: "phantom",
    });
    expect(expectFailure(runResult)).toEqual([
      {
        key: "out",
        message: 'Option "out" is CLI-only and cannot be used in UI runs.',
      },
      {
        key: "failOn",
        message: 'Option "failOn" is CLI-only and cannot be used in UI runs.',
      },
      {
        key: "open",
        message: 'Option "open" is CLI-only and cannot be used in UI runs.',
      },
      {
        key: "color",
        message: 'Option "color" is CLI-only and cannot be used in UI runs.',
      },
    ]);

    expect(
      parseCommandParams("scan", {
        out: "report.html",
        open: true,
        failOn: "phantom",
        color: false,
      }),
    ).toEqual({
      success: true,
      params: {
        dir: ".",
        format: "text",
        out: "report.html",
        adapter: "auto",
        offline: false,
        failOn: "phantom",
        lang: "en",
        open: true,
        color: false,
      },
    });
  });

  it("reports missing required positionals and flags in registry order", () => {
    expect(expectFailure(parseRunParams("trace", {}))).toEqual([
      { key: "pkg", message: 'Missing required parameter "pkg".' },
    ]);
    expect(expectFailure(parseRunParams("impact", { pkg: "report-kit" }))).toEqual([
      { key: "from", message: 'Missing required parameter "from".' },
      { key: "to", message: 'Missing required parameter "to".' },
    ]);
    expect(expectFailure(parseRunParams("intel-sync", {}))).toEqual([
      { key: "from", message: 'Missing required parameter "from".' },
    ]);
  });

  it("rejects unknown keys in deterministic sorted order", () => {
    expect(expectFailure(parseRunParams("scan", { zeta: 1, alpha: 2, format: "json" }))).toEqual([
      { key: "alpha", message: 'Unknown parameter "alpha".' },
      { key: "zeta", message: 'Unknown parameter "zeta".' },
    ]);
  });

  it("rejects non-object parameter payloads", () => {
    for (const input of [null, undefined, [], "scan", 42]) {
      expect(parseRunParams("scan", input)).toEqual({
        success: false,
        issues: [{ key: "$", message: "expected an object of command parameters" }],
      });
    }
  });

  it("validates strings, enums, booleans, and required non-empty values", () => {
    expectSingleIssue("scan", { dir: "" }, "dir", "expected a non-empty string");
    expectSingleIssue("scan", { dir: 42 }, "dir", "expected a string");
    expectSingleIssue(
      "scan",
      { format: "xml" },
      "format",
      "expected one of: text, json, sarif, html",
    );
    expectSingleIssue("scan", { offline: "yes" }, "offline", "expected a boolean");
    expectSingleIssue(
      "trace",
      { pkg: "lodash", workspace: "" },
      "workspace",
      "expected a non-empty string",
    );
    expectSingleIssue("report", { theme: "sepia" }, "theme", "expected one of: light, dark");
  });

  it("validates integer flags from numbers or numeric strings", () => {
    expect(parseRunParams("trace", { pkg: "lodash", maxPaths: "12" })).toEqual({
      success: true,
      params: { pkg: "lodash", dir: ".", maxPaths: 12, format: "text" },
    });
    expect(parseRunParams("trace", { pkg: "lodash", maxPaths: 1000 })).toEqual({
      success: true,
      params: { pkg: "lodash", dir: ".", maxPaths: 1000, format: "text" },
    });

    const rangeMessage = "expected an integer between 1 and 1000";
    for (const value of [0, 1001, "0", "1001"]) {
      expectSingleIssue("trace", { pkg: "lodash", maxPaths: value }, "maxPaths", rangeMessage);
    }
    expectSingleIssue("trace", { pkg: "lodash", maxPaths: 1.5 }, "maxPaths", "expected an integer");
    const typeMessage = "expected an integer or numeric string";
    for (const value of ["1.5", "abc", "-1", true]) {
      expectSingleIssue("trace", { pkg: "lodash", maxPaths: value }, "maxPaths", typeMessage);
    }
  });

  it("accepts optional run options and full enum choices", () => {
    expect(
      parseRunParams("scan", {
        dir: "fixtures/node-basic",
        format: "sarif",
        adapter: "node",
        cacheDir: ".cache",
        offline: true,
        lang: "id",
      }),
    ).toEqual({
      success: true,
      params: {
        dir: "fixtures/node-basic",
        format: "sarif",
        adapter: "node",
        cacheDir: ".cache",
        offline: true,
        lang: "id",
      },
    });
    expect(
      parseRunParams("reach", { dir: "app", advisory: "OSV-1", format: "html", lang: "id" }),
    ).toEqual({
      success: true,
      params: {
        dir: "app",
        advisory: "OSV-1",
        cacheDir: ".sieve",
        format: "html",
        adapter: "auto",
        offline: false,
        lang: "id",
      },
    });
    expect(parseCommandParams("scan", { failOn: "reachable", open: true, color: false })).toEqual({
      success: true,
      params: {
        dir: ".",
        format: "text",
        adapter: "auto",
        offline: false,
        failOn: "reachable",
        lang: "en",
        open: true,
        color: false,
      },
    });
  });

  it("rejects unknown runtime command ids defensively", () => {
    const result = parseRunParams("bogus" as CommandId, {});
    expect(result).toEqual({
      success: false,
      issues: [{ key: "command", message: 'Unknown command "bogus".' }],
    });
  });

  it("throws structured errors from validate helpers", () => {
    expect(validateRunParams("scan", { format: "json" })).toEqual({
      dir: ".",
      format: "json",
      adapter: "auto",
      offline: false,
      lang: "en",
    });
    expect(validateCommandParams("intel-status", { format: "json" })).toEqual({
      cacheDir: ".sieve",
      format: "json",
    });

    let caught: unknown;
    try {
      validateRunParams("trace", {});
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CommandParamValidationError);
    const validationError = caught as CommandParamValidationError;
    expect(validationError.name).toBe("CommandParamValidationError");
    expect(validationError.commandId).toBe("trace");
    expect(validationError.issues).toEqual([
      { key: "pkg", message: 'Missing required parameter "pkg".' },
    ]);
    expect(validationError.message).toBe(
      'Invalid parameters for "trace": Missing required parameter "pkg".',
    );

    expect(() => validateCommandParams("scan", { format: "xml" })).toThrow(
      CommandParamValidationError,
    );
  });
});
