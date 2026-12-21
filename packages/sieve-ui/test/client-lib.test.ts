import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";
import {
  clampGraphViewport,
  cleanupCommandFor,
  collectKpis,
  collectRows,
  computeDelta,
  createParamStateMap,
  deltaLabelKey,
  filterRows,
  fitGraphViewport,
  formatClock,
  formatDuration,
  GRAPH_MAX_ZOOM,
  GRAPH_MAX_ZOOM_OUT,
  graphDataOf,
  graphZoomPercent,
  hasUsageRows,
  initialGraphViewport,
  initialParamState,
  layoutRouteGraph,
  lockfileOf,
  type ParamState,
  panGraphViewport,
  paramsFromState,
  previewCommand,
  runOptions,
  STATUS_ORDER,
  stageLabelKey,
  statusCounts,
  updatedStages,
  zoomGraphViewport,
} from "../src/client/lib.js";
import { buildSieveReport } from "../src/server/report.js";
import type { RunResultData, TracePayload, UnusedPayload } from "../src/shared/api-types.js";
import { localizeText, resolveUiLocale, translateUiText, UI_DICT } from "../src/shared/i18n.js";
import type { RouteGraphData, RouteGraphRecord } from "../src/shared/route-graph.js";
import type { CommandId, UiLocale } from "../src/shared/types.js";
import { FIXTURES } from "./helpers.js";

const TOOL = { name: "Zetilace Sieve" as const, version: "1.0.2" };

function withState(commandId: CommandId, patch: Record<string, string | boolean>): ParamState {
  return { ...initialParamState(commandId), ...patch };
}

describe("client parameter state and CLI preview", () => {
  it("initializes every registered command with runnable defaults only", () => {
    const map = createParamStateMap();
    expect(Object.keys(map).sort()).toEqual(
      [
        "scan",
        "trace",
        "unused",
        "cycles",
        "report",
        "reach",
        "impact",
        "intel-sync",
        "intel-status",
      ].sort(),
    );
    for (const commandId of Object.keys(map) as CommandId[]) {
      const keys = runOptions(commandId).map((option) => option.key);
      expect(Object.keys(map[commandId]).sort(), commandId).toEqual([...keys].sort());
      // CLI-only flags are never exposed as run parameters.
      expect(keys).not.toContain("out");
      expect(keys).not.toContain("open");
      expect(keys).not.toContain("failOn");
    }
    expect(previewCommand("scan", initialParamState("scan"))).toEqual({
      command: "zsieve scan .",
      issues: [],
    });
    expect(initialParamState("trace")["pkg"]).toBe("");
    expect(initialParamState("trace")["maxPaths"]).toBe("5");
    expect(initialParamState("trace")["workspace"]).toBe("");
    expect(initialParamState("unused")["includeDev"]).toBe(false);
    expect(initialParamState("intel-sync")["cacheDir"]).toBe(".sieve");
  });

  it("previews real equivalent commands and reports validation issues without guessing", () => {
    const missingPackage = previewCommand("trace", initialParamState("trace"));
    expect(missingPackage.command).toBeNull();
    expect(missingPackage.issues[0]?.key).toBe("pkg");

    const trace = previewCommand(
      "trace",
      withState("trace", { pkg: "debug", workspace: "web", maxPaths: "2" }),
    );
    expect(trace).toEqual({
      command: "zsieve trace debug --workspace web --max-paths 2",
      issues: [],
    });

    const badMaxPaths = previewCommand(
      "trace",
      withState("trace", { pkg: "debug", maxPaths: "abc" }),
    );
    expect(badMaxPaths.command).toBeNull();
    expect(badMaxPaths.issues.map((issue) => issue.key)).toContain("maxPaths");

    const outOfRange = previewCommand(
      "trace",
      withState("trace", { pkg: "debug", maxPaths: "1001" }),
    );
    expect(outOfRange.command).toBeNull();

    const scanHtml = previewCommand(
      "scan",
      withState("scan", { format: "html", offline: true, adapter: "react" }),
    );
    expect(scanHtml).toEqual({
      command: "zsieve scan . --format html --adapter react --offline",
      issues: [],
    });

    const unusedDev = previewCommand("unused", withState("unused", { includeDev: true }));
    expect(unusedDev.command).toBe("zsieve unused . --include-dev");

    const cycles = previewCommand("cycles", initialParamState("cycles"));
    expect(cycles.command).toBe("zsieve cycles .");

    const report = previewCommand(
      "report",
      withState("report", { theme: "dark", lang: "id", format: "html", title: "Release <1>" }),
    );
    expect(report).toEqual({
      command: "zsieve report . --theme dark --title 'Release <1>' --lang id",
      issues: [],
    });

    const reach = previewCommand("reach", withState("reach", { advisory: "OSV-1" }));
    expect(reach.command).toBe("zsieve reach . --advisory OSV-1");

    const impactMissing = previewCommand("impact", initialParamState("impact"));
    expect(impactMissing.command).toBeNull();
    expect(impactMissing.issues.map((issue) => issue.key).sort()).toEqual(["from", "pkg", "to"]);

    const impact = previewCommand(
      "impact",
      withState("impact", { pkg: "report-kit", from: "from", to: "to", dir: "workspace" }),
    );
    expect(impact.command).toBe("zsieve impact report-kit from to --dir workspace");

    const intelSyncMissing = previewCommand("intel-sync", initialParamState("intel-sync"));
    expect(intelSyncMissing.command).toBeNull();
    expect(intelSyncMissing.issues.map((issue) => issue.key)).toEqual(["from"]);

    const intelSync = previewCommand(
      "intel-sync",
      withState("intel-sync", { from: "snapshot dir" }),
    );
    expect(intelSync.command).toBe("zsieve intel sync --from 'snapshot dir'");

    const intelStatus = previewCommand("intel-status", initialParamState("intel-status"));
    expect(intelStatus.command).toBe("zsieve intel status");

    const statusCustom = previewCommand(
      "intel-status",
      withState("intel-status", { cacheDir: "cache dir" }),
    );
    expect(statusCustom.command).toBe("zsieve intel status --cache-dir 'cache dir'");
  });

  it("converts field state to API payloads, parsing only safe integer strings", () => {
    const payload = paramsFromState(
      "trace",
      withState("trace", { pkg: "debug", workspace: "", maxPaths: " 12 " }),
    );
    expect(payload).toEqual({ pkg: "debug", dir: ".", maxPaths: 12, format: "text" });

    const empty = paramsFromState("trace", withState("trace", { pkg: "debug", maxPaths: "" }));
    expect(empty["maxPaths"]).toBeUndefined();
    expect(empty["dir"]).toBe(".");

    const unsafe = paramsFromState(
      "trace",
      withState("trace", { pkg: "debug", maxPaths: "99999999999999999999" }),
    );
    expect(unsafe["maxPaths"]).toBe("99999999999999999999");

    const negative = paramsFromState("trace", withState("trace", { pkg: "debug", maxPaths: "-1" }));
    expect(negative["maxPaths"]).toBe("-1");

    expect(paramsFromState("scan", initialParamState("scan"))).toEqual({
      dir: ".",
      format: "text",
      adapter: "auto",
      offline: false,
      lang: "en",
    });
  });
});

describe("client result rows, KPI cards, filters, delta, and route graph", () => {
  let scanResult: RunResultData;
  let unusedResult: RunResultData;
  let traceResult: RunResultData;

  beforeAll(async () => {
    const scanBuilt = await buildSieveReport(path.join(FIXTURES, "node-basic"), {
      toolVersion: "1.0.2",
    });
    scanResult = { commandId: "scan", report: scanBuilt.report };

    const unusedBuilt = await buildSieveReport(path.join(FIXTURES, "react-vite"), {
      toolVersion: "1.0.2",
    });
    const findings = unusedBuilt.report.usage.filter(
      (record) => record.status === "UNUSED" || record.status === "PHANTOM",
    );
    const unusedPayload: UnusedPayload = {
      schemaVersion: "1.0.0",
      tool: TOOL,
      repository: unusedBuilt.report.repository,
      includeDev: false,
      findings,
    };
    unusedResult = { commandId: "unused", payload: unusedPayload };

    const tracePayload: TracePayload = {
      schemaVersion: "1.0.0",
      tool: TOOL,
      repository: scanBuilt.report.repository,
      packageName: "debug",
      versions: ["2.6.9", "4.4.3"],
      paths: [["node-basic-fixture", "debug@4.4.3"]],
      usages: scanBuilt.report.usage.filter((record) => record.packageName === "debug"),
    };
    traceResult = { commandId: "trace", payload: tracePayload };
  });

  it("collects usage rows, status counts, KPI cards, and filters deterministically", () => {
    if (scanResult.commandId !== "scan") {
      throw new Error("expected scan result");
    }
    const rows = collectRows(scanResult);
    expect(rows).toHaveLength(scanResult.report.usage.length);
    expect(rows.every((row) => row.kind === "usage" && row.status !== undefined)).toBe(true);
    expect(rows.map((row) => row.id)).toEqual(rows.map((_, index) => `usage:${index}`));
    expect(rows.every((row, index) => row.recordIndex === index)).toBe(true);
    expect(rows[0]?.usage).toBeDefined();

    const counts = statusCounts(rows);
    expect(counts.all).toBe(rows.length);
    for (const status of STATUS_ORDER) {
      expect(counts.counts[status]).toBe(rows.filter((row) => row.status === status).length);
    }
    expect(counts.counts).toMatchObject({
      USED: 2,
      CONFIG_OR_PLUGIN: 1,
      UNUSED: 0,
      PHANTOM: 1,
      INDETERMINATE: 1,
    });

    expect(filterRows(rows, "PHANTOM", "")).toHaveLength(1);
    expect(filterRows(rows, "PHANTOM", "")[0]?.title).toBe("ms");
    expect(filterRows(rows, "UNUSED", "")).toHaveLength(0);
    expect(filterRows(rows, "all", "DEBUG")).not.toHaveLength(0);
    expect(filterRows(rows, "all", "src/index.js")[0]?.title).toBe("debug");
    expect(filterRows(rows, "all", "no-such-token")).toHaveLength(0);
    expect(filterRows(rows, "USED", "debug")).toHaveLength(1);

    const kpis = collectKpis(scanResult, rows);
    expect(kpis.find((card) => card.key === "status-all")?.value).toBe(String(rows.length));
    expect(kpis.find((card) => card.key === "status-PHANTOM")?.filterStatus).toBe("PHANTOM");
    expect(kpis.find((card) => card.key === "status-INDETERMINATE")?.value).toBe("1");
    expect(kpis.find((card) => card.key === "total-packages")?.value).toBe(String(rows.length));
    expect(kpis.find((card) => card.key === "cycles")?.labelKey).toBe("result.kpi.cycles");

    expect(hasUsageRows(rows)).toBe(true);
    expect(hasUsageRows(collectRows(traceResult))).toBe(true);
    expect(hasUsageRows(collectRows(unusedResult))).toBe(true);
    expect(
      hasUsageRows([
        {
          id: "metric:0",
          kind: "metric",
          title: "x",
          workspace: "—",
          details: "1",
          location: "—",
          searchText: "x 1",
        },
      ]),
    ).toBe(false);
  });

  it("collects rows for trace paths/usages, unused findings, and retains non-usage rows under the All filter", () => {
    if (traceResult.commandId !== "trace") {
      throw new Error("expected trace result");
    }
    const traceRows = collectRows(traceResult);
    expect(traceRows.some((row) => row.kind === "path")).toBe(true);
    expect(traceRows.some((row) => row.kind === "usage")).toBe(true);
    expect(filterRows(traceRows, "all", "")).toHaveLength(traceRows.length);
    expect(filterRows(traceRows, "USED", "").every((row) => row.status === "USED")).toBe(true);
    expect(filterRows(traceRows, "USED", "").some((row) => row.kind === "path")).toBe(false);
    expect(collectKpis(traceResult, traceRows).map((card) => card.key)).toEqual(
      expect.arrayContaining(["versions", "paths", "usages"]),
    );

    const unusedRows = collectRows(unusedResult);
    expect(unusedRows.every((row) => row.kind === "usage")).toBe(true);
    expect(unusedRows.some((row) => row.status === "UNUSED")).toBe(true);
    expect(
      collectKpis(unusedResult, unusedRows).find((card) => card.key === "findings")?.value,
    ).toBe(String(unusedRows.length));
  });

  it("computes delta metrics only for comparable runs of the same command", () => {
    if (scanResult.commandId !== "scan") {
      throw new Error("expected scan result");
    }
    const first = scanResult;
    const identical = computeDelta(scanResult, first);
    expect(identical.length).toBeGreaterThanOrEqual(5);
    expect(
      identical.every((metric) => metric.delta === 0 && metric.current === metric.previous),
    ).toBe(true);
    expect(identical.map((metric) => metric.key)).toEqual([
      "total",
      "used",
      "unused",
      "phantom",
      "cycles",
    ]);
    expect(deltaLabelKey(identical[0] as (typeof identical)[number])).toBe("result.kpi.total");

    const smallerReport = {
      ...first.report,
      usage: first.report.usage.slice(1),
    };
    const second: RunResultData = { commandId: "scan", report: smallerReport };
    const delta = computeDelta(second, first);
    const byKey = new Map(delta.map((metric) => [metric.key, metric]));
    expect(byKey.get("total")).toMatchObject({
      current: first.report.usage.length - 1,
      previous: first.report.usage.length,
      delta: -1,
    });
    expect(byKey.get("cycles")?.delta).toBe(0);

    const reachLike: RunResultData = {
      commandId: "reach",
      report: {
        ...first.report,
        summary: { ...first.report.summary, reachableCount: 3, unreachableCount: 1 },
      },
    };
    const reachEarlier: RunResultData = {
      commandId: "reach",
      report: {
        ...first.report,
        summary: { ...first.report.summary, reachableCount: 1, unreachableCount: 2 },
      },
    };
    const reachDelta = computeDelta(reachLike, reachEarlier);
    expect(reachDelta.find((metric) => metric.key === "reachable")).toMatchObject({
      current: 3,
      previous: 1,
      delta: 2,
    });
    expect(reachDelta.find((metric) => metric.key === "unreachable")?.delta).toBe(-1);

    // Mismatched commands never produce fabricated deltas.
    expect(computeDelta(scanResult, traceResult)).toEqual([]);
    expect(computeDelta(traceResult, unusedResult)).toEqual([]);
  });

  it("builds a deterministic layered route graph with record-mapped nodes and filter support", () => {
    if (scanResult.commandId !== "scan") {
      throw new Error("expected scan result");
    }
    const graphData = graphDataOf(scanResult);
    expect(graphData).toBeDefined();
    expect(graphData?.rootName).toBe("node-basic-fixture");
    expect(graphData?.workspaces.map((workspace) => workspace.name)).toEqual([
      "node-basic-fixture",
    ]);
    expect(graphData?.records).toHaveLength(scanResult.report.usage.length);
    expect(graphData?.records.every((record, index) => record.index === index)).toBe(true);

    if (graphData === undefined) {
      return;
    }
    const layout = layoutRouteGraph(graphData);
    expect(layout.width).toBeGreaterThan(950);
    expect(layout.height).toBeGreaterThanOrEqual(360);
    expect(layout.columns.map((column) => column.index)).toEqual([0, 1, 2, 3]);
    expect(layout.nodes.some((node) => node.column === 0 && node.kind === "workspace")).toBe(true);
    expect(layout.nodes.some((node) => node.column === 1 && node.kind === "package")).toBe(true);
    expect(layout.edges.length).toBeGreaterThan(0);
    expect(layout.nodes.every((node) => node.height === 40 && node.width > 0)).toBe(true);
    expect(layout.edges.every((edge) => edge.path.startsWith("M "))).toBe(true);
    for (let leftIndex = 0; leftIndex < layout.nodes.length; leftIndex += 1) {
      const left = layout.nodes[leftIndex];
      for (let rightIndex = leftIndex + 1; rightIndex < layout.nodes.length; rightIndex += 1) {
        const right = layout.nodes[rightIndex];
        if (left === undefined || right === undefined) {
          continue;
        }
        const overlaps =
          left.x < right.x + right.width &&
          left.x + left.width > right.x &&
          left.y < right.y + right.height &&
          left.y + left.height > right.y;
        expect(overlaps).toBe(false);
      }
    }
    const nodeById = new Map(layout.nodes.map((node) => [node.id, node]));
    expect(
      layout.edges.every((edge) => {
        const from = nodeById.get(edge.from);
        const to = nodeById.get(edge.to);
        return (
          from !== undefined &&
          to !== undefined &&
          to.column > from.column &&
          to.x > from.x + from.width
        );
      }),
    ).toBe(true);

    const mapped = layout.nodes.filter((node) => node.recordIndex !== undefined);
    expect(mapped.length).toBeGreaterThan(0);
    const rows = collectRows(scanResult);
    for (const node of mapped) {
      expect(rows[node.recordIndex ?? -1]).toBeDefined();
    }
    expect(layoutRouteGraph(graphData)).toEqual(layout);

    const firstIndex = graphData.records[0]?.index;
    expect(firstIndex).toBe(0);
    const filteredLayout = layoutRouteGraph(graphData, new Set([0]));
    expect(filteredLayout.nodes.length).toBeLessThanOrEqual(layout.nodes.length);
    expect(
      filteredLayout.nodes
        .filter((node) => node.recordIndex !== undefined)
        .every((node) => node.recordIndex === 0),
    ).toBe(true);

    const emptyLayout = layoutRouteGraph(graphData, new Set());
    expect(emptyLayout.edges).toHaveLength(0);
    expect(emptyLayout.nodes.every((node) => node.kind === "workspace")).toBe(true);

    // Commands without a full report never fabricate graph data.
    expect(graphDataOf(traceResult)).toBeUndefined();
    expect(graphDataOf(unusedResult)).toBeUndefined();
    expect(graphDataOf(null)).toBeUndefined();
  });

  it("keeps dense multi-workspace route graphs overlap-free with forward routes", () => {
    const makeRecord = (
      index: number,
      workspace: string,
      packageName: string,
      shortestPaths: readonly (readonly string[])[],
    ): RouteGraphRecord => ({
      index,
      workspace,
      packageName,
      declaredSections: ["dependencies"],
      resolvedVersions: ["1.0.0"],
      status: "USED",
      runtimeUsed: true,
      typeOnlyUsed: false,
      depth: shortestPaths[0] !== undefined ? shortestPaths[0].length - 1 : null,
      direct: true,
      proof: "PROVEN",
      evidence: [],
      shortestPaths: shortestPaths.map((dependencyPath) => [...dependencyPath]),
      transitive: [],
      cycle: false,
      cycleChains: [],
      duplicate: false,
      duplicateVersions: ["1.0.0"],
    });

    const workspaces = Array.from({ length: 6 }, (_, index) => ({
      name: `ws-${index}`,
      path: `packages/ws-${index}`,
    }));
    const records: RouteGraphRecord[] = [];
    let recordIndex = 0;
    for (let workspaceIndex = 0; workspaceIndex < workspaces.length; workspaceIndex += 1) {
      const workspaceId = `workspace:ws-${workspaceIndex}`;
      for (let dependencyIndex = 0; dependencyIndex < 12; dependencyIndex += 1) {
        const direct = `pkg-${dependencyIndex}@1.0.0`;
        const middle = `mid-${workspaceIndex}-${dependencyIndex % 4}@2.0.0`;
        const deep = `deep-${dependencyIndex % 5}@3.0.0`;
        const remainder = dependencyIndex % 3;
        const paths =
          remainder === 0
            ? [[workspaceId, direct, middle, deep]]
            : remainder === 1
              ? [[workspaceId, direct, middle]]
              : [[workspaceId, direct]];
        records.push(
          makeRecord(recordIndex, `ws-${workspaceIndex}`, `pkg-${dependencyIndex}`, paths),
        );
        recordIndex += 1;
      }
    }
    const data: RouteGraphData = {
      rootName: "dense-fixture",
      workspaces,
      records,
      cycles: [],
      duplicates: [],
    };

    const layout = layoutRouteGraph(data);
    expect(layout.nodes.length).toBeGreaterThan(40);
    expect(layout.edges.length).toBeGreaterThan(40);
    expect(layout.columns.map((column) => column.index)).toEqual(
      layout.columns.map((_, index) => index),
    );
    expect(new Set(layout.nodes.map((node) => node.id)).size).toBe(layout.nodes.length);
    expect(new Set(layout.edges.map((edge) => edge.id)).size).toBe(layout.edges.length);

    let overlaps = 0;
    for (let leftIndex = 0; leftIndex < layout.nodes.length; leftIndex += 1) {
      const left = layout.nodes[leftIndex];
      if (left === undefined) {
        continue;
      }
      for (let rightIndex = leftIndex + 1; rightIndex < layout.nodes.length; rightIndex += 1) {
        const right = layout.nodes[rightIndex];
        if (right === undefined) {
          continue;
        }
        if (
          left.x < right.x + right.width &&
          left.x + left.width > right.x &&
          left.y < right.y + right.height &&
          left.y + left.height > right.y
        ) {
          overlaps += 1;
        }
      }
    }
    expect(overlaps).toBe(0);

    const nodeById = new Map(layout.nodes.map((node) => [node.id, node]));
    const forwardViolations = layout.edges.filter((edge) => {
      const from = nodeById.get(edge.from);
      const to = nodeById.get(edge.to);
      return (
        from === undefined ||
        to === undefined ||
        to.column <= from.column ||
        to.x <= from.x + from.width
      );
    });
    expect(forwardViolations).toEqual([]);
    expect(layoutRouteGraph(data)).toEqual(layout);
  });

  it("curves dependency cycle routes on the side instead of pulling layers backward", () => {
    const record = (
      index: number,
      workspace: string,
      packageName: string,
      pathNodes: readonly string[],
    ): RouteGraphRecord => ({
      index,
      workspace,
      packageName,
      declaredSections: ["dependencies"],
      resolvedVersions: ["1.0.0"],
      status: "USED",
      runtimeUsed: true,
      typeOnlyUsed: false,
      depth: pathNodes.length - 1,
      direct: true,
      proof: "PROVEN",
      evidence: [],
      shortestPaths: [[...pathNodes]],
      transitive: [],
      cycle: false,
      cycleChains: [],
      duplicate: false,
      duplicateVersions: ["1.0.0"],
    });
    const data: RouteGraphData = {
      rootName: "cycle-fixture",
      workspaces: [
        { name: "ws-a", path: "packages/a" },
        { name: "ws-b", path: "packages/b" },
      ],
      records: [
        record(0, "ws-a", "cycle-a", ["workspace:ws-a", "cycle-a@1.0.0", "cycle-b@1.0.0"]),
        record(1, "ws-b", "cycle-b", ["workspace:ws-b", "cycle-b@1.0.0", "cycle-a@1.0.0"]),
      ],
      cycles: [],
      duplicates: [],
    };
    const layout = layoutRouteGraph(data);
    const nodeById = new Map(layout.nodes.map((node) => [node.id, node]));
    const cycleA = nodeById.get("cycle-a@1.0.0");
    const cycleB = nodeById.get("cycle-b@1.0.0");
    expect(cycleA).toBeDefined();
    expect(cycleB).toBeDefined();
    expect(cycleA?.column).toBe(1);
    expect(cycleB?.column).toBe(1);
    const cycleEdge = layout.edges.find(
      (edge) => edge.from === "cycle-b@1.0.0" && edge.to === "cycle-a@1.0.0",
    );
    expect(cycleEdge?.path).toContain("C ");
    expect(layout.nodes.every((node) => node.x >= 0 && node.y >= 0)).toBe(true);
    expect(layout.columns.map((column) => column.index)).toEqual([0, 1]);
  });

  it("suggests copy-only cleanup commands for UNUSED declared packages only", () => {
    if (unusedResult.commandId !== "unused") {
      throw new Error("expected unused result");
    }
    const rows = collectRows(unusedResult);
    const unusedRow = rows.find((row) => row.usage?.packageName === "lodash-es");
    expect(unusedRow?.status).toBe("UNUSED");
    if (unusedRow === undefined) {
      return;
    }
    expect(lockfileOf(unusedResult)).toBe("pnpm");
    expect(cleanupCommandFor(unusedResult, unusedRow)).toMatch(/^pnpm( --filter .+)? remove /);
    expect(cleanupCommandFor(unusedResult, unusedRow)).toContain("lodash-es");

    const nestedPayload: UnusedPayload = {
      ...unusedResult.payload,
      findings: unusedResult.payload.findings.map((record) => ({
        ...record,
        workspace: "web",
      })),
      repository: { ...unusedResult.payload.repository, lockfile: "npm" },
    };
    const nestedResult: RunResultData = {
      commandId: "unused",
      payload: nestedPayload,
    };
    const nestedRow = collectRows(nestedResult)[rows.indexOf(unusedRow)];
    if (nestedRow !== undefined) {
      expect(cleanupCommandFor(nestedResult, nestedRow)).toBe("npm uninstall lodash-es");
    }

    const manifestScan = scanResult.commandId === "scan" ? scanResult : undefined;
    if (manifestScan !== undefined) {
      const scanRows = collectRows(manifestScan);
      const usedRow = scanRows.find((row) => row.status === "USED");
      expect(usedRow).toBeDefined();
      if (usedRow !== undefined) {
        expect(cleanupCommandFor(manifestScan, usedRow)).toBeUndefined();
      }
      const phantomRow = scanRows.find((row) => row.status === "PHANTOM");
      if (phantomRow !== undefined) {
        expect(cleanupCommandFor(manifestScan, phantomRow)).toBeUndefined();
      }
      const pathRow = collectRows(traceResult).find((row) => row.kind === "path");
      if (pathRow !== undefined) {
        expect(cleanupCommandFor(traceResult, pathRow)).toBeUndefined();
      }
      // Nested workspace suggestions vary by detected lockfile and workspace path.
      const graphReport = manifestScan.report;
      const workspaceName = graphReport.graph.workspaces[0]?.name ?? "node-basic-fixture";
      const declared = graphReport.usage.find((record) => record.declaredSections.length > 0);
      if (declared !== undefined) {
        const fakeUnused = { ...declared, status: "UNUSED" as const };
        const fakeResult: RunResultData = {
          commandId: "scan",
          report: {
            ...graphReport,
            usage: [fakeUnused],
            graph: {
              ...graphReport.graph,
              workspaces: graphReport.graph.workspaces.map((workspace) => ({
                ...workspace,
                path: "packages/app",
              })),
            },
          },
        };
        expect(lockfileOf(fakeResult)).toBe("npm");
        const row = collectRows(fakeResult)[0];
        if (row !== undefined) {
          expect(cleanupCommandFor(fakeResult, row)).toBe(
            `npm uninstall ${fakeUnused.packageName} -w ${workspaceName}`,
          );
        }
      }
    }
  });

  it("formats durations, clocks, stage updates, and stage keys deterministically", () => {
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(0)).toBe("0 ms");
    expect(formatDuration(999.4)).toBe("999 ms");
    expect(formatDuration(1000)).toBe("1.00 s");
    expect(formatDuration(12_500)).toBe("12.5 s");
    expect(formatDuration(61_000)).toBe("1m 01s");
    expect(formatClock(undefined)).toBe("—");
    expect(formatClock("not-a-date")).toBe("not-a-date");
    expect(formatClock("2026-01-02T03:04:05.000Z")).toMatch(/^\d{2}:\d{2}:\d{2}$/);

    expect(stageLabelKey("graph")).toBe("stage.graph");
    expect(stageLabelKey("reachability")).toBe("stage.reachability");
    expect(stageLabelKey("unknown-stage")).toBe("stage.status");

    const initial = [
      { id: "graph", status: "started" as const },
      { id: "analyze", status: "started" as const },
    ];
    expect(updatedStages(initial, { id: "graph", status: "completed" })).toEqual([
      { id: "graph", status: "completed" },
      { id: "analyze", status: "started" },
    ]);
    expect(updatedStages(initial, { id: "trace", status: "started" })).toEqual([
      ...initial,
      { id: "trace", status: "started" },
    ]);
  });

  it("computes readable initial route graph viewports", () => {
    const fittedStage = initialGraphViewport(950, 500, 800, 500);
    expect(fittedStage).toEqual(fitGraphViewport(950, 500));
    expect(initialGraphViewport(950, 500, 0, 0)).toEqual(fitGraphViewport(950, 500));
    expect(initialGraphViewport(950, 500, Number.NaN, 500)).toEqual(fitGraphViewport(950, 500));

    const tall = initialGraphViewport(900, 1700, 800, 500);
    expect(tall.width).toBe(900);
    expect(tall.height).toBeCloseTo((900 * 500) / 800, 8);
    expect(tall.x).toBe(0);
    expect(tall.y).toBeCloseTo((1700 - (900 * 500) / 800) / 2, 8);
    expect(initialGraphViewport(900, 1700, 800, 500)).toEqual(tall);

    const wide = initialGraphViewport(2000, 700, 800, 500);
    expect(wide.height).toBe(700);
    expect(wide.width).toBeCloseTo((700 * 800) / 500, 8);
    expect(wide.y).toBe(0);
    expect(wide.x).toBeCloseTo((2000 - (700 * 800) / 500) / 2, 8);
    expect(initialGraphViewport(2000, 700, 800, 500)).toEqual(wide);
  });

  it("computes clamped anchor-preserving route graph zoom and pan viewports", () => {
    const fitted = fitGraphViewport(950, 500);
    expect(fitted).toEqual({ x: 0, y: 0, width: 950, height: 500 });
    expect(graphZoomPercent(fitted, 950)).toBe(100);

    const zoomed = zoomGraphViewport(fitted, 950, 500, 475, 250, 0.5);
    expect(zoomed.width).toBe(475);
    expect(zoomed.height).toBe(250);
    expect(zoomed.x).toBe(237.5);
    expect(zoomed.y).toBe(125);
    expect(graphZoomPercent(zoomed, 950)).toBe(200);
    // The user-space point under the cursor stays at the same viewport fraction.
    expect((475 - zoomed.x) / zoomed.width).toBeCloseTo(475 / 950, 8);
    expect((250 - zoomed.y) / zoomed.height).toBeCloseTo(250 / 500, 8);

    const maxIn = zoomGraphViewport(fitted, 950, 500, 0, 0, 0.0001);
    expect(maxIn.width).toBeCloseTo(950 / GRAPH_MAX_ZOOM, 8);
    expect(maxIn.height).toBeCloseTo(500 / GRAPH_MAX_ZOOM, 8);
    const maxOut = zoomGraphViewport(fitted, 950, 500, 0, 0, 100);
    expect(maxOut.width).toBeCloseTo(950 * GRAPH_MAX_ZOOM_OUT, 8);
    expect(maxOut.height).toBeCloseTo(500 * GRAPH_MAX_ZOOM_OUT, 8);

    // Invalid input never corrupts or jitters the viewport.
    expect(zoomGraphViewport(zoomed, 950, 500, 0, 0, 0)).toBe(zoomed);
    expect(zoomGraphViewport(zoomed, 950, 500, 0, 0, Number.NaN)).toBe(zoomed);
    expect(panGraphViewport(zoomed, 950, 500, Number.NaN, 0)).toBe(zoomed);

    const clampedPan = panGraphViewport(fitted, 950, 500, 10_000, 10_000);
    expect(clampedPan.x).toBeCloseTo(950 * 0.12, 8);
    expect(clampedPan.y).toBeCloseTo(500 * 0.12, 8);
    expect(panGraphViewport(fitted, 950, 500, -10_000, -10_000)).toEqual({
      x: -950 * 0.12,
      y: -500 * 0.12,
      width: 950,
      height: 500,
    });
    const zoomedPan = panGraphViewport(zoomed, 950, 500, 10_000, 10_000);
    expect(zoomedPan.x).toBeCloseTo(950 - 475 + 475 * 0.12, 8);
    expect(zoomedPan.y).toBeCloseTo(500 - 250 + 250 * 0.12, 8);
    expect(clampGraphViewport(zoomed, 950, 500)).toEqual(zoomed);
  });

  it("provides complete EN/ID workbench copy with identical key sets", () => {
    const enKeys = Object.keys(UI_DICT.en).sort();
    const idKeys = Object.keys(UI_DICT.id).sort();
    expect(idKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(150);
    for (const key of enKeys) {
      expect(UI_DICT.en[key as keyof typeof UI_DICT.en].length, key).toBeGreaterThan(0);
      expect(UI_DICT.id[key as keyof typeof UI_DICT.id].length, key).toBeGreaterThan(0);
    }
    expect(translateUiText("en", "app.title")).toBe("Zetilace Sieve");
    expect(translateUiText("id", "result.view.table")).toBe("Tampilan Tabel");
    expect(translateUiText("id", "history.sequence", { sequence: 3 })).toBe("Eksekusi #3");
    expect(translateUiText("en", "result.count", { shown: 2, total: 5 })).toBe("2 of 5 findings");
    expect(translateUiText("id", "result.count", { shown: 2, total: 5 })).toBe("2 dari 5 temuan");
    expect(resolveUiLocale("id")).toBe("id");
    expect(resolveUiLocale("fr")).toBe("en");
    expect(
      localizeText(
        { en: "Hello", id: "Halo" } satisfies { en: string; id: string },
        "id" as UiLocale,
      ),
    ).toBe("Halo");
  });
});
