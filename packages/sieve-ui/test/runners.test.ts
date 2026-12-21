import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UiSession } from "../src/server/server.js";
import type {
  ImpactSummary,
  IntelStatusPayload,
  IntelSyncPayload,
  RunResultResponse,
} from "../src/shared/api-types.js";
import {
  authHeaders,
  collectRunEvents,
  copyFixtureToTemp,
  makeTempDir,
  postRun,
  readJson,
  runEvents,
  startRunOrThrow,
  startTestServer,
} from "./helpers.js";

interface CompletedRun {
  readonly runId: string;
  readonly result: RunResultResponse;
  readonly events: ReturnType<typeof runEvents>;
  readonly snapshot: Awaited<ReturnType<typeof startRunOrThrow>>;
}

async function completeRun(
  session: UiSession,
  commandId: string,
  params: Readonly<Record<string, unknown>> = {},
): Promise<CompletedRun> {
  const snapshot = await startRunOrThrow(session, commandId, params);
  const events = await collectRunEvents(session, snapshot.run.id);
  const parsed = runEvents(events);
  const terminal = parsed.at(-1);
  expect(terminal?.type, `${commandId} terminal`).toBe("complete");
  const resultResponse = await fetch(`${session.origin}/api/runs/${snapshot.run.id}/result`, {
    headers: authHeaders(session),
  });
  expect(resultResponse.status, commandId).toBe(200);
  const result = await readJson<RunResultResponse>(resultResponse);
  return { runId: snapshot.run.id, result, events: parsed, snapshot };
}

async function expectRunFailure(
  session: UiSession,
  commandId: string,
  params: Readonly<Record<string, unknown>>,
  expectedCode: string,
): Promise<void> {
  const snapshot = await startRunOrThrow(session, commandId, params);
  const events = await collectRunEvents(session, snapshot.run.id);
  const parsed = runEvents(events);
  const terminal = parsed.at(-1);
  expect(terminal?.type, `${commandId} should fail`).toBe("error");
  if (terminal?.type === "error") {
    expect(terminal.error.code).toBe(expectedCode);
    expect(terminal.run.status).toBe("failed");
  }
  const errorLog = parsed.find((event) => event.type === "log" && event.entry.level === "error");
  expect(errorLog).toBeDefined();

  const resultResponse = await fetch(`${session.origin}/api/runs/${snapshot.run.id}/result`, {
    headers: authHeaders(session),
  });
  expect(resultResponse.status).toBe(409);
}

async function fetchExport(session: UiSession, runId: string, format?: string): Promise<Response> {
  const body: Record<string, string> = { runId };
  if (format !== undefined) {
    body["format"] = format;
  }
  return fetch(`${session.origin}/api/export`, {
    method: "POST",
    headers: {
      ...authHeaders(session),
      "Content-Type": "application/json",
      Origin: session.origin,
    },
    body: JSON.stringify(body),
  });
}

function assertSuccessfulStages(run: CompletedRun, expected: readonly string[]): void {
  const stageSequence = run.events
    .filter((event) => event.type === "stage")
    .map((event) => `${event.stage.id}:${event.stage.status}`);
  expect(stageSequence).toEqual(
    expected.flatMap((stage) => [`${stage}:started`, `${stage}:completed`]),
  );
  const logs = run.events.filter((event) => event.type === "log");
  expect(logs.length).toBeGreaterThan(0);
  expect(logs.every((event) => event.entry.level !== "error")).toBe(true);
}

describe("UI run execution across all nine registered commands", () => {
  let tempRoot: string;
  let nodeRepo: string;
  let nodeSession: UiSession;
  let reachRepo: string;
  let reachSession: UiSession;
  let impactRepo: string;
  let impactSession: UiSession;

  beforeAll(async () => {
    tempRoot = makeTempDir("runners");
    nodeRepo = copyFixtureToTemp("node-basic", tempRoot, "node-repo");
    nodeSession = (
      await startTestServer(nodeRepo, path.join(tempRoot, "node-server"), {
        toolVersion: "1.0.2",
      })
    ).session;

    reachRepo = copyFixtureToTemp("reachability-app", tempRoot, "reach-repo");
    reachSession = (
      await startTestServer(reachRepo, path.join(tempRoot, "reach-server"), {
        toolVersion: "1.0.2",
      })
    ).session;

    // Root harness with a real npm lockfile so capabilities resolve locally,
    // while impact's repoDir points to the copied fixture workspace.
    impactRepo = copyFixtureToTemp("node-basic", tempRoot, "impact-repo");
    const fixtureRoot = path.resolve(import.meta.dirname, "../../../fixtures/impact-dts");
    fs.cpSync(path.join(fixtureRoot, "from"), path.join(impactRepo, "from"), {
      recursive: true,
    });
    fs.cpSync(path.join(fixtureRoot, "to"), path.join(impactRepo, "to"), {
      recursive: true,
    });
    fs.cpSync(path.join(fixtureRoot, "app"), path.join(impactRepo, "workspace"), {
      recursive: true,
    });
    impactSession = (
      await startTestServer(impactRepo, path.join(tempRoot, "impact-server"), {
        toolVersion: "1.0.2",
      })
    ).session;
  });

  afterAll(async () => {
    await Promise.all([nodeSession.close(), reachSession.close(), impactSession.close()]);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("runs scan with real stages, logs, report envelope, and all export formats", async () => {
    const run = await completeRun(nodeSession, "scan", {});
    expect(run.snapshot.run.command).toBe("zsieve scan .");
    assertSuccessfulStages(run, ["graph", "analyze"]);
    expect(run.result.data.commandId).toBe("scan");
    if (run.result.data.commandId !== "scan") {
      return;
    }
    const report = run.result.data.report;
    expect(report.tool).toEqual({ name: "Zetilace Sieve", version: "1.0.2" });
    expect(report.summary).toMatchObject({
      usedCount: 2,
      configOrPluginCount: 1,
      unusedCount: 0,
      phantomCount: 1,
      indeterminateCount: 1,
    });
    expect(report.usage.some((record) => record.packageName === "debug")).toBe(true);

    const html = await fetchExport(nodeSession, run.runId, "html");
    expect(html.status).toBe(200);
    expect(html.headers.get("content-disposition")).toContain(".html");
    expect(await html.text()).toMatch(/<!DOCTYPE html>/i);

    const json = await fetchExport(nodeSession, run.runId, "json");
    expect(json.status).toBe(200);
    expect(json.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(JSON.parse(await json.text())).toMatchObject({
      tool: { name: "Zetilace Sieve", version: "1.0.2" },
    });

    const sarif = await fetchExport(nodeSession, run.runId, "sarif");
    expect(sarif.status).toBe(200);
    expect(sarif.headers.get("content-type")).toBe("application/sarif+json; charset=utf-8");
    expect(sarif.headers.get("content-disposition")).toContain(".sarif");
    expect(JSON.parse(await sarif.text())).toMatchObject({ version: "2.1.0" });

    const text = await fetchExport(nodeSession, run.runId, "text");
    expect(text.status).toBe(200);
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const textBody = await text.text();
    expect(textBody).toContain("Zetilace Sieve");
    expect(textBody).not.toContain("\u001b[");

    // Report generation itself must not write reports or caches into the repo.
    // (Only the copied temp repo is inspected; the original fixture is untouched.)
    expect(fs.existsSync(path.join(nodeRepo, ".sieve"))).toBe(false);
  }, 60000);

  it("runs trace (why) with target, workspace, maxPaths, and JSON-only export", async () => {
    const run = await completeRun(nodeSession, "trace", { pkg: "debug" });
    expect(run.snapshot.run.command).toBe("zsieve trace debug");
    assertSuccessfulStages(run, ["graph", "analyze", "trace"]);
    expect(run.result.data.commandId).toBe("trace");
    if (run.result.data.commandId !== "trace") {
      return;
    }
    const payload = run.result.data.payload;
    expect(payload.packageName).toBe("debug");
    expect(payload.versions).toEqual(["2.6.9", "4.4.3"]);
    expect(payload.paths.length).toBeGreaterThan(0);
    expect(payload.usages[0]).toMatchObject({
      packageName: "debug",
      workspace: "node-basic-fixture",
    });
    expect(payload.usages[0]?.evidence[0]?.file).toBe("src/index.js");
    expect(payload.repository.lockfile).toBe("npm");

    const limited = await completeRun(nodeSession, "trace", {
      pkg: "debug",
      maxPaths: 2,
      workspace: "node-basic-fixture",
    });
    expect(limited.snapshot.run.command).toBe(
      "zsieve trace debug --workspace node-basic-fixture --max-paths 2",
    );
    if (limited.result.data.commandId === "trace") {
      expect(limited.result.data.payload.paths.length).toBeLessThanOrEqual(2);
    }

    const json = await fetchExport(nodeSession, run.runId, "json");
    expect(json.status).toBe(200);
    expect(json.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(JSON.parse(await json.text())).toMatchObject({
      packageName: "debug",
      versions: ["2.6.9", "4.4.3"],
    });

    const html = await fetchExport(nodeSession, run.runId, "html");
    expect(html.status).toBe(400);
    const body = (await html.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INVALID_EXPORT_FORMAT");

    await expectRunFailure(
      nodeSession,
      "trace",
      { pkg: "debug", workspace: "nope" },
      "UNKNOWN_WORKSPACE",
    );
  });

  it("runs unused with includeDev filtering and phantom/indeterminate findings", async () => {
    const run = await completeRun(nodeSession, "unused", {});
    expect(run.snapshot.run.command).toBe("zsieve unused .");
    assertSuccessfulStages(run, ["graph", "analyze", "filter"]);
    expect(run.result.data.commandId).toBe("unused");
    if (run.result.data.commandId !== "unused") {
      return;
    }
    expect(run.result.data.payload.includeDev).toBe(false);
    expect(
      run.result.data.payload.findings.map((finding) => `${finding.status}:${finding.packageName}`),
    ).toEqual(["INDETERMINATE:es5-ext", "PHANTOM:ms"]);

    const withDev = await completeRun(nodeSession, "unused", { includeDev: true });
    expect(withDev.snapshot.run.command).toBe("zsieve unused . --include-dev");

    const json = await fetchExport(nodeSession, run.runId, "json");
    expect(json.status).toBe(200);
    expect(json.headers.get("content-disposition")).toContain(`sieve-unused-${run.runId}.json`);
    expect(JSON.parse(await json.text())).toMatchObject({ includeDev: false });

    const text = await fetchExport(nodeSession, run.runId, "text");
    expect(text.status).toBe(400);
  });

  it("runs cycles and reports the lockfile cycle list", async () => {
    const run = await completeRun(nodeSession, "cycles", {});
    expect(run.snapshot.run.command).toBe("zsieve cycles .");
    assertSuccessfulStages(run, ["graph", "analyze", "cycles"]);
    expect(run.result.data.commandId).toBe("cycles");
    if (run.result.data.commandId !== "cycles") {
      return;
    }
    const payload = run.result.data.payload;
    expect(payload.cycleCount).toBe(payload.cycles.length);
    expect(payload.cycles.length).toBeGreaterThan(0);
    expect(payload.repository.lockfile).toBe("npm");

    const json = await fetchExport(nodeSession, run.runId);
    expect(json.status).toBe(200);
    expect(JSON.parse(await json.text())).toMatchObject({
      cycleCount: payload.cycleCount,
      cycles: payload.cycles,
    });
  });

  it("runs report with theme/language/title params and renders the requested artifact", async () => {
    const run = await completeRun(nodeSession, "report", {
      format: "html",
      theme: "dark",
      lang: "id",
      title: "Release <1>",
    });
    expect(run.snapshot.run.command).toBe(
      "zsieve report . --theme dark --title 'Release <1>' --lang id",
    );
    assertSuccessfulStages(run, ["graph", "analyze"]);
    expect(run.result.data.commandId).toBe("report");

    const html = await fetchExport(nodeSession, run.runId);
    expect(html.status).toBe(200);
    expect(html.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const body = await html.text();
    expect(body).toContain('data-theme="dark"');
    expect(body).toContain('<html lang="id"');
    expect(body).toContain(
      "<title>Release &lt;1&gt; · node-basic-fixture · Zetilace Sieve</title>",
    );
    expect(body).not.toMatch(/https?:\/\//);

    const sarif = await fetchExport(nodeSession, run.runId, "sarif");
    expect(sarif.status).toBe(200);
    expect(JSON.parse(await sarif.text())).toMatchObject({ version: "2.1.0" });

    const json = await fetchExport(nodeSession, run.runId, "json");
    expect(json.status).toBe(200);
    expect(JSON.parse(await json.text())).toMatchObject({
      repository: { rootName: "node-basic-fixture" },
    });
  });

  it("syncs offline intel snapshots, writes only the sandboxed cache, and reports status", async () => {
    const manifestBefore = fs.readFileSync(path.join(reachRepo, "package.json"), "utf8");
    const lockfileBefore = fs.readFileSync(path.join(reachRepo, "package-lock.json"), "utf8");

    const sync = await completeRun(reachSession, "intel-sync", {
      from: "osv-snapshot",
      cacheDir: ".sieve-cache",
    });
    expect(sync.snapshot.run.command).toBe(
      "zsieve intel sync --from osv-snapshot --cache-dir .sieve-cache",
    );
    assertSuccessfulStages(sync, ["import", "status"]);
    expect(sync.result.data.commandId).toBe("intel-sync");
    if (sync.result.data.commandId !== "intel-sync") {
      return;
    }
    const payload: IntelSyncPayload = sync.result.data.payload;
    expect(payload.command).toBe("intel sync");
    expect(payload.result.advisoriesImported).toBe(5);
    expect(payload.result.affectedEntriesImported).toBe(5);
    expect(payload.status.initialized).toBe(true);
    expect(payload.status.advisoryCount).toBe(5);
    expect(payload.status.affectedEntryCount).toBe(5);
    expect(sync.result.data.cachePath).toBe(".sieve-cache/intel.sqlite");
    expect(fs.existsSync(path.join(reachRepo, ".sieve-cache", "intel.sqlite"))).toBe(true);
    expect(fs.existsSync(path.join(reachRepo, ".sieve"))).toBe(false);
    expect(fs.readFileSync(path.join(reachRepo, "package.json"), "utf8")).toBe(manifestBefore);
    expect(fs.readFileSync(path.join(reachRepo, "package-lock.json"), "utf8")).toBe(lockfileBefore);

    const status = await completeRun(reachSession, "intel-status", {
      cacheDir: ".sieve-cache",
    });
    expect(status.snapshot.run.command).toBe("zsieve intel status --cache-dir .sieve-cache");
    assertSuccessfulStages(status, ["status"]);
    expect(status.result.data.commandId).toBe("intel-status");
    if (status.result.data.commandId === "intel-status") {
      const statusPayload: IntelStatusPayload = status.result.data.payload;
      expect(statusPayload.command).toBe("intel status");
      expect(statusPayload.status).toMatchObject({
        initialized: true,
        schemaVersion: 1,
        advisoryCount: 5,
        affectedEntryCount: 5,
      });
      expect(status.result.data.cachePath).toBe(".sieve-cache/intel.sqlite");
      expect(status.result.data.payload.status.sources).toEqual(["advisories.json"]);
    }

    const statusJson = await fetchExport(reachSession, status.runId);
    expect(statusJson.status).toBe(200);
    expect(statusJson.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(JSON.parse(await statusJson.text())).toMatchObject({
      command: "intel status",
      status: { initialized: true, advisoryCount: 5 },
    });

    const notInitialized = await completeRun(nodeSession, "intel-status", {
      cacheDir: ".missing-cache",
    });
    if (notInitialized.result.data.commandId === "intel-status") {
      expect(notInitialized.result.data.payload.status.initialized).toBe(false);
      expect(notInitialized.result.data.cachePath).toBe(".missing-cache/intel.sqlite");
    }
    expect(fs.existsSync(path.join(nodeRepo, ".missing-cache"))).toBe(false);
  }, 30000);

  it("runs reachability against the local intel cache with advisory filtering", async () => {
    const run = await completeRun(reachSession, "reach", { cacheDir: ".sieve-cache" });
    expect(run.snapshot.run.command).toBe("zsieve reach . --cache-dir .sieve-cache");
    assertSuccessfulStages(run, ["graph", "analyze", "reachability"]);
    expect(run.result.data.commandId).toBe("reach");
    if (run.result.data.commandId !== "reach") {
      return;
    }
    const report = run.result.data.report;
    expect(report.reachability).toHaveLength(5);
    expect(report.summary.reachableCount).toBe(3);
    expect(report.summary.unreachableCount).toBe(1);
    const statuses = new Map(
      (report.reachability ?? []).map((proof) => [proof.advisoryId, proof.status]),
    );
    expect(statuses.get("OSV-REACH-0001")).toBe("REACHABLE");
    expect(statuses.get("OSV-REACH-0002")).toBe("REACHABLE");
    expect(statuses.get("OSV-REACH-0003")).toBe("UNREACHABLE");
    expect(statuses.get("OSV-REACH-0004")).toBe("REACHABLE");
    expect(statuses.get("OSV-REACH-0005")).toBe("INDETERMINATE");

    const filtered = await completeRun(reachSession, "reach", {
      cacheDir: ".sieve-cache",
      advisory: "OSV-REACH-0004",
    });
    assertSuccessfulStages(filtered, ["graph", "analyze", "reachability", "filter"]);
    expect(filtered.result.data.commandId).toBe("reach");
    if (filtered.result.data.commandId === "reach") {
      expect(filtered.result.data.advisory).toBe("OSV-REACH-0004");
      expect(filtered.result.data.report.reachability).toHaveLength(1);
      expect(filtered.result.data.report.summary.reachableCount).toBe(1);
      expect(filtered.result.data.report.summary.unreachableCount).toBe(0);
    }

    const html = await fetchExport(reachSession, run.runId, "html");
    expect(html.status).toBe(200);
    const htmlBody = await html.text();
    expect(htmlBody).toContain("OSV-REACH-0001");
    expect(htmlBody).not.toMatch(/https?:\/\//);

    const sarif = await fetchExport(reachSession, run.runId, "sarif");
    expect(sarif.status).toBe(200);
    expect(JSON.parse(await sarif.text())).toMatchObject({ version: "2.1.0" });

    const text = await fetchExport(reachSession, run.runId, "text");
    expect(text.status).toBe(200);
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");

    // Missing cache inside the repository fails cleanly without creating files.
    await expectRunFailure(
      reachSession,
      "reach",
      { cacheDir: ".absent-cache" },
      "INTEL_INPUT_ERROR",
    );
    expect(fs.existsSync(path.join(reachRepo, ".absent-cache"))).toBe(false);
  }, 90000);

  it("runs change impact against local .d.ts snapshots and exports the impact report", async () => {
    const run = await completeRun(impactSession, "impact", {
      pkg: "report-kit",
      from: "from",
      to: "to",
      dir: "workspace",
    });
    expect(run.snapshot.run.command).toBe("zsieve impact report-kit from to --dir workspace");
    assertSuccessfulStages(run, ["impact", "graph", "analyze"]);
    expect(run.result.data.commandId).toBe("impact");
    if (run.result.data.commandId !== "impact") {
      return;
    }
    const report = run.result.data.report;
    const analysis: ImpactSummary = run.result.data.analysis;
    expect(report.repository.rootName).toBe("impact-dts-app");
    expect(report.summary.impactedCallSiteCount).toBe(7);
    expect(report.impact).toHaveLength(6);
    expect(analysis).toMatchObject({
      packageName: "report-kit",
      fromVersion: "1.0.0",
      toVersion: "2.0.0",
      changeCount: 6,
      impactedCallSiteCount: 7,
      impactedFiles: ["src/main.ts"],
      scannedSourceFiles: 1,
    });
    expect(report.impact?.map((record) => `${record.changeKind}:${record.symbol}`)).toEqual([
      "TYPE_INCOMPATIBLE:ReportOptions",
      "REMOVED:Reporter.legacyFormat",
      "SIGNATURE_CHANGED:createClient",
      "REMOVED:legacyExport",
      "ADDED:streamReport",
      "REMOVED:unusedBreaking",
    ]);

    const html = await fetchExport(impactSession, run.runId);
    expect(html.status).toBe(200);
    expect(await html.text()).toContain('id="impact"');

    const text = await fetchExport(impactSession, run.runId, "text");
    expect(text.status).toBe(200);
    const textBody = await text.text();
    expect(textBody).toContain("Change Impact");
    expect(textBody).toContain("7 affected call sites");
    expect(textBody).not.toContain("\u001b[");

    const json = await fetchExport(impactSession, run.runId, "json");
    expect(json.status).toBe(200);
    expect(JSON.parse(await json.text())).toMatchObject({
      summary: { impactedCallSiteCount: 7 },
    });

    const sarif = await fetchExport(impactSession, run.runId, "sarif");
    expect(sarif.status).toBe(400);

    // A clean workspace run records real stages and no writes.
    expect(fs.existsSync(path.join(impactRepo, ".sieve"))).toBe(false);
  }, 120000);

  it("rejects CLI-only flags at execution time and never mutates source manifests", async () => {
    for (const [commandId, params] of [
      ["report", { out: ".sieve/report.html" }],
      ["unused", { failOnUnused: true }],
      ["scan", { open: true, color: false }],
      ["impact", { pkg: "report-kit", from: "from", to: "to", dir: "workspace", out: "x" }],
    ] as const) {
      const response = await postRun(impactSession, commandId, params);
      expect(response.status, commandId).toBe(400);
      const body = (await response.json()) as { error: { code: string; issues?: unknown[] } };
      expect(body.error.code).toBe("INVALID_PARAMS");
    }
    expect(fs.existsSync(path.join(impactRepo, "workspace", ".sieve"))).toBe(false);
  });
});
