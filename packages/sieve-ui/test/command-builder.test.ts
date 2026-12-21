import { describe, expect, it } from "vitest";

import {
  buildCliCommand,
  type CliBinary,
  CommandParamValidationError,
  type RunCommandParams,
  type ScanParams,
  validateCommandParams,
  validateRunParams,
} from "../src/index.js";

describe("equivalent CLI command builder", () => {
  it("builds canonical commands with defaults omitted", () => {
    expect(buildCliCommand("scan", {})).toBe("zsieve scan .");
    expect(buildCliCommand("report", {})).toBe("zsieve report .");
    expect(buildCliCommand("unused", {})).toBe("zsieve unused .");
    expect(buildCliCommand("cycles", {})).toBe("zsieve cycles .");
    expect(buildCliCommand("reach", {})).toBe("zsieve reach .");
    expect(buildCliCommand("intel-status", {})).toBe("zsieve intel status");
    expect(buildCliCommand("scan", validateCommandParams("scan", {}))).toBe("zsieve scan .");
  });

  it("emits only non-default flags in registry order", () => {
    expect(
      buildCliCommand("scan", {
        dir: "packages/web",
        format: "json",
        out: "report.json",
        adapter: "react",
        cacheDir: ".cache",
        offline: true,
        failOn: "phantom",
        lang: "id",
        open: true,
        color: false,
      }),
    ).toBe(
      "zsieve scan packages/web --format json --out report.json --adapter react --cache-dir .cache --offline --fail-on phantom --lang id --open --no-color",
    );
    expect(
      buildCliCommand("trace", {
        pkg: "lodash",
        workspace: "web",
        maxPaths: 10,
        format: "json",
      }),
    ).toBe("zsieve trace lodash --workspace web --max-paths 10 --format json");
    expect(
      buildCliCommand("unused", {
        dir: "app",
        includeDev: true,
        format: "json",
        open: true,
        failOnUnused: true,
        color: false,
      }),
    ).toBe("zsieve unused app --include-dev --format json --open --fail-on-unused --no-color");
    expect(
      buildCliCommand("cycles", {
        dir: "app",
        format: "json",
        out: "cycles.txt",
        adapter: "next",
        offline: true,
      }),
    ).toBe("zsieve cycles app --format json --out cycles.txt --adapter next --offline");
    expect(
      buildCliCommand("reach", {
        dir: "app",
        advisory: "OSV-1",
        cacheDir: "cache dir",
        format: "html",
        out: "reach.html",
        adapter: "expo",
        offline: true,
        lang: "id",
        open: true,
        color: false,
      }),
    ).toBe(
      "zsieve reach app --advisory OSV-1 --cache-dir 'cache dir' --format html --out reach.html --adapter expo --offline --lang id --open --no-color",
    );
    expect(
      buildCliCommand("impact", {
        pkg: "report-kit",
        from: "fixtures/from",
        to: "fixtures/to",
        dir: "fixtures/app",
        format: "html",
        offline: true,
      }),
    ).toBe(
      "zsieve impact report-kit fixtures/from fixtures/to --dir fixtures/app --format html --offline",
    );
    expect(
      buildCliCommand("intel-sync", {
        from: "fixtures/osv snapshot",
        cacheDir: ".cache",
        format: "json",
      }),
    ).toBe("zsieve intel sync --from 'fixtures/osv snapshot' --cache-dir .cache --format json");
    expect(buildCliCommand("intel-status", { cacheDir: ".custom", format: "json" })).toBe(
      "zsieve intel status --cache-dir .custom --format json",
    );
  });

  it("supports all documented CLI binary aliases", () => {
    expect(buildCliCommand("scan", {}, { binary: "sieve" })).toBe("sieve scan .");
    expect(buildCliCommand("scan", {}, { binary: "zs" })).toBe("zs scan .");
    expect(() => buildCliCommand("scan", {}, { binary: "npx" as CliBinary })).toThrow(
      "Unsupported CLI binary: npx",
    );
  });

  it("shell-quotes hostile and spaced arguments safely", () => {
    expect(buildCliCommand("scan", { dir: "my repo" })).toBe("zsieve scan 'my repo'");
    expect(
      buildCliCommand("report", {
        theme: "dark",
        title: "Q1 '26 report",
        format: "json",
        lang: "id",
        adapter: "node",
        cacheDir: ".intel",
        offline: true,
        out: "report.json",
        open: true,
      }),
    ).toBe(
      "zsieve report . --out report.json --theme dark --title 'Q1 '\\''26 report' --format json --lang id --adapter node --cache-dir .intel --offline --open",
    );
    expect(
      buildCliCommand("report", {
        title: "$(touch /tmp/pwned); rm -rf /",
      }),
    ).toBe("zsieve report . --title '$(touch /tmp/pwned); rm -rf /'");
    expect(buildCliCommand("report", { title: "line1\nline2" })).toBe(
      "zsieve report . --title 'line1\nline2'",
    );
    expect(buildCliCommand("trace", { pkg: "@scope/pkg", workspace: "apps/web" })).toBe(
      "zsieve trace @scope/pkg --workspace apps/web",
    );
  });

  it("inserts an option terminator before dash-leading positionals", () => {
    expect(buildCliCommand("scan", { dir: "-weird", format: "json" })).toBe(
      "zsieve scan --format json -- -weird",
    );
    expect(buildCliCommand("scan", { dir: "-weird" })).toBe("zsieve scan -- -weird");
    expect(buildCliCommand("impact", { pkg: "-pkg", from: "a", to: "b", offline: true })).toBe(
      "zsieve impact --offline -- -pkg a b",
    );
  });

  it("accepts validated UI run parameters", () => {
    const runParams: RunCommandParams<"scan"> = validateRunParams("scan", {
      dir: "fixtures/node-basic",
      format: "json",
      offline: true,
      adapter: "node",
    });
    expect(buildCliCommand("scan", runParams)).toBe(
      "zsieve scan fixtures/node-basic --format json --adapter node --offline",
    );
  });

  it("throws structured validation errors for missing or invalid input", () => {
    expect(() => buildCliCommand("trace", {})).toThrow(CommandParamValidationError);

    let caught: unknown;
    try {
      buildCliCommand("scan", { unknown: true } as unknown as Partial<ScanParams>);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CommandParamValidationError);
    expect((caught as CommandParamValidationError).issues).toEqual([
      { key: "unknown", message: 'Unknown parameter "unknown".' },
    ]);

    expect(() =>
      buildCliCommand("scan", { format: "xml" } as unknown as Partial<ScanParams>),
    ).toThrow('Invalid parameters for "scan": expected one of: text, json, sarif, html');
  });

  it("is deterministic for identical inputs", () => {
    const params = { pkg: "lodash", workspace: "web", maxPaths: 3 } as const;
    expect(buildCliCommand("trace", params)).toBe(buildCliCommand("trace", params));
  });
});
