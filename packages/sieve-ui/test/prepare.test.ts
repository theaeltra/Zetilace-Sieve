import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PathSandboxError, RunInputError } from "../src/server/errors.js";
import { prepareRun } from "../src/server/prepare.js";
import { copyFixtureToTemp, makeTempDir } from "./helpers.js";

describe("prepareRun parameter validation and sandboxed path resolution", () => {
  let tempRoot: string;
  let repoDir: string;
  let impactRepo: string;
  let snapshotRepo: string;

  beforeAll(() => {
    tempRoot = makeTempDir("prepare");
    repoDir = copyFixtureToTemp("node-basic", tempRoot, "node-basic");
    fs.mkdirSync(path.join(repoDir, "nested"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, "nested", "file.txt"), "nested\n");

    impactRepo = copyFixtureToTemp("impact-dts", tempRoot, "impact-dts");
    // The fixture uses workspace/app as a flat repository root for this test.
    snapshotRepo = copyFixtureToTemp("reachability-app", tempRoot, "reach");
  });

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("normalizes defaults and resolves paths for every ordinary command", () => {
    const scan = prepareRun("scan", {}, repoDir);
    expect(scan.commandId).toBe("scan");
    expect(scan.command).toBe("zsieve scan .");
    expect(scan.paths).toEqual({ dir: fs.realpathSync(repoDir) });
    expect(scan.params).toEqual({
      dir: ".",
      format: "text",
      adapter: "auto",
      offline: false,
      lang: "en",
    });

    const scanCustom = prepareRun(
      "scan",
      { dir: "nested", format: "html", adapter: "react", offline: true, lang: "id" },
      repoDir,
    );
    expect(scanCustom.command).toBe(
      "zsieve scan nested --format html --adapter react --offline --lang id",
    );
    expect(scanCustom.paths.dir).toBe(path.join(fs.realpathSync(repoDir), "nested"));

    const trace = prepareRun(
      "trace",
      { pkg: "debug", maxPaths: 2, workspace: "node-basic-fixture" },
      repoDir,
    );
    expect(trace.command).toBe("zsieve trace debug --workspace node-basic-fixture --max-paths 2");

    const unused = prepareRun("unused", { includeDev: true }, repoDir);
    expect(unused.command).toBe("zsieve unused . --include-dev");

    const cycles = prepareRun("cycles", {}, repoDir);
    expect(cycles.command).toBe("zsieve cycles .");

    const report = prepareRun(
      "report",
      { theme: "dark", title: "Release <1>", format: "sarif", lang: "id" },
      repoDir,
    );
    expect(report.command).toBe(
      "zsieve report . --theme dark --title 'Release <1>' --format sarif --lang id",
    );

    const intelStatus = prepareRun(
      "intel-status",
      { cacheDir: "missing/cache", format: "json" },
      repoDir,
    );
    expect(intelStatus.command).toBe("zsieve intel status --cache-dir missing/cache --format json");
    expect(intelStatus.paths.cacheDir).toBe(
      path.join(fs.realpathSync(repoDir), "missing", "cache"),
    );
    // Preparing paths never creates the cache directory.
    expect(fs.existsSync(path.join(repoDir, "missing"))).toBe(false);
  });

  it("resolves snapshot and impact paths inside the repository sandbox", () => {
    const sync = prepareRun("intel-sync", { from: "osv-snapshot" }, snapshotRepo);
    expect(sync.command).toBe("zsieve intel sync --from osv-snapshot");
    expect(sync.paths.snapshotFrom).toBe(path.join(fs.realpathSync(snapshotRepo), "osv-snapshot"));

    const impact = prepareRun(
      "impact",
      { pkg: "report-kit", from: "from", to: "to", dir: "app" },
      impactRepo,
    );
    expect(impact.command).toBe("zsieve impact report-kit from to --dir app");
    const root = fs.realpathSync(impactRepo);
    expect(impact.paths.impactFrom).toBe(path.join(root, "from"));
    expect(impact.paths.impactTo).toBe(path.join(root, "to"));
    expect(impact.paths.dir).toBe(path.join(root, "app"));
  });

  it("rejects unknown commands, invalid params, CLI-only options, and extra fields", () => {
    expect(() => prepareRun("does-not-exist", {}, repoDir)).toThrow(RunInputError);
    expect(() => prepareRun("does-not-exist", {}, repoDir)).toThrow(/Unknown command/);
    expect(() => prepareRun("scan", { nope: true }, repoDir)).toThrow(
      /INVALID_PARAMS|Unknown|Unrecognized/i,
    );
    expect(() => prepareRun("scan", { out: "report.html" }, repoDir)).toThrow(
      /out|cli-only|not supported/i,
    );
    expect(() => prepareRun("report", { open: true }, repoDir)).toThrow();
    expect(() => prepareRun("trace", { pkg: "" }, repoDir)).toThrow();
    expect(() => prepareRun("trace", { pkg: "debug", maxPaths: 0 }, repoDir)).toThrow();
    expect(() => prepareRun("trace", { pkg: "debug", maxPaths: 1.5 }, repoDir)).toThrow();
    expect(() => prepareRun("intel-sync", {}, repoDir)).toThrow();
    expect(() => prepareRun("impact", { pkg: "report-kit", from: "from" }, impactRepo)).toThrow();
    expect(() => prepareRun("scan", "not-an-object", repoDir)).toThrow();
  });

  it("rejects missing or escaping paths with PathSandboxError", () => {
    for (const [commandId, params] of [
      ["scan", { dir: "../outside" }],
      ["scan", { dir: "/etc" }],
      ["scan", { dir: "missing" }],
      ["cycles", { dir: "nested/file.txt" }],
      ["intel-status", { cacheDir: "../cache" }],
      ["intel-status", { cacheDir: "/tmp/cache" }],
      ["intel-sync", { from: "../osv" }],
      ["intel-sync", { from: "missing-snapshot" }],
      ["impact", { pkg: "report-kit", from: "../from", to: "to", dir: "app" }],
      ["impact", { pkg: "report-kit", from: "from", to: "../to", dir: "app" }],
    ] as const) {
      expect(
        () => prepareRun(commandId, params, commandId === "impact" ? impactRepo : repoDir),
        commandId,
      ).toThrow(PathSandboxError);
    }
  });

  it("never mutates repository sources while preparing runs", () => {
    const packageJson = fs.readFileSync(path.join(repoDir, "package.json"), "utf8");
    const lockfile = fs.readFileSync(path.join(repoDir, "package-lock.json"), "utf8");
    prepareRun("scan", {}, repoDir);
    prepareRun("intel-sync", { from: "osv-snapshot" }, snapshotRepo);
    expect(fs.readFileSync(path.join(repoDir, "package.json"), "utf8")).toBe(packageJson);
    expect(fs.readFileSync(path.join(repoDir, "package-lock.json"), "utf8")).toBe(lockfile);
    expect(fs.existsSync(path.join(repoDir, ".sieve"))).toBe(false);
  });
});
