import vm from "node:vm";

import type { PackageUsageRecord, SieveReport } from "@zetilace/sieve-graph";
import {
  buildRouteGraphData,
  escapeHtml,
  I18N_DICT,
  REPORT_LANG_STORAGE_KEY,
  renderHtml,
  renderJson,
  renderSarif,
  renderTerminal,
  resolveReportLocale,
  translateReportText,
} from "@zetilace/sieve-reporter";
import { describe, expect, it } from "vitest";

import { safeJsonForScript } from "../src/html-script.js";

function makeReport(options: { extended?: boolean; generatedAt?: string } = {}): SieveReport {
  const extended = options.extended ?? true;
  return {
    schemaVersion: "1.0.0",
    tool: { name: "Zetilace Sieve", version: "0.1.0" },
    ...(options.generatedAt !== undefined ? { generatedAt: options.generatedAt } : {}),
    repository: {
      rootName: "fixture-report",
      lockfile: "pnpm",
      adapters: ["react", "node"],
      offline: true,
    },
    summary: {
      workspaceCount: 2,
      totalNodes: 7,
      directDeclaredCount: 4,
      transitiveCount: 2,
      duplicatePackageCount: 1,
      cycleCount: 1,
      usedCount: 1,
      configOrPluginCount: 1,
      unusedCount: 1,
      phantomCount: 1,
      indeterminateCount: 1,
      ...(extended ? { reachableCount: 1, unreachableCount: 1, impactedCallSiteCount: 2 } : {}),
    },
    graph: {
      lockfile: "pnpm",
      workspaces: [
        {
          name: "web",
          path: ".",
          adapters: ["node", "react"],
          declaredDependencies: { react: "^19.3.1", "lodash-es": "^4.17.21" },
          declaredDevDependencies: { vite: "^7.0.0" },
          declaredPeerDependencies: {},
          declaredOptionalDependencies: {},
        },
        {
          name: "shared",
          path: "packages/shared",
          adapters: ["node"],
          declaredDependencies: { zod: "^4.6.7" },
          declaredDevDependencies: {},
          declaredPeerDependencies: {},
          declaredOptionalDependencies: {},
        },
      ],
      nodes: [
        {
          id: "react@19.3.1",
          name: "react",
          version: "19.3.1",
          isInternal: false,
          isDevOnly: false,
          isOptional: false,
          directInWorkspaces: ["web"],
          minDepth: 1,
        },
        {
          id: "ms@2.1.3",
          name: "ms",
          version: "2.1.3",
          isInternal: false,
          isDevOnly: false,
          isOptional: false,
          directInWorkspaces: [],
          minDepth: 2,
        },
        {
          id: "vite@7.0.0",
          name: "vite",
          version: "7.0.0",
          isInternal: false,
          isDevOnly: true,
          isOptional: false,
          directInWorkspaces: ["web"],
          minDepth: 1,
        },
        {
          id: "lodash-es@4.17.21",
          name: "lodash-es",
          version: "4.17.21",
          isInternal: false,
          isDevOnly: false,
          isOptional: false,
          directInWorkspaces: ["web"],
          minDepth: 1,
        },
        {
          id: "zod@4.6.7",
          name: "zod",
          version: "4.6.7",
          isInternal: false,
          isDevOnly: false,
          isOptional: false,
          directInWorkspaces: ["shared"],
          minDepth: 1,
        },
        {
          id: "@fixture/shared@workspace:packages/shared",
          name: "@fixture/shared",
          version: "workspace:packages/shared",
          isInternal: true,
          isDevOnly: false,
          isOptional: false,
          directInWorkspaces: ["web"],
          minDepth: 1,
        },
        {
          id: "debug@4.4.3",
          name: "debug",
          version: "4.4.3",
          isInternal: false,
          isDevOnly: false,
          isOptional: false,
          directInWorkspaces: [],
          minDepth: 2,
        },
      ],
      edges: [
        { from: "workspace:web", to: "react@19.3.1", kind: "dependencies", range: "^19.3.1" },
        { from: "workspace:web", to: "vite@7.0.0", kind: "devDependencies", range: "^7.0.0" },
        { from: "workspace:web", to: "ms@2.1.3", kind: "transitive" },
      ],
      cycles: [["debug@4.4.3", "ms@2.1.3"]],
      duplicates: [{ name: "ms", versions: ["2.0.0", "2.1.3"] }],
    },
    usage: [
      {
        workspace: "web",
        packageName: "react",
        declaredSections: ["dependencies"],
        resolvedVersions: ["19.3.1"],
        status: "USED",
        runtimeUsed: true,
        typeOnlyUsed: false,
        evidence: [
          {
            file: "src/App.tsx",
            line: 4,
            column: 15,
            specifier: "react",
            resolvedPath: "node_modules/react/index.js",
            importKind: "esm-static",
            boundary: "client",
            proof: "PROVEN",
            adapter: "react",
          },
          {
            file: "src/App.tsx",
            line: 2,
            column: 1,
            specifier: "react/jsx-runtime",
            importKind: "jsx-runtime",
            boundary: "client",
            proof: "ADAPTER",
            adapter: "react",
            note: "JSX syntax present",
          },
        ],
        shortestPaths: [["workspace:web", "react@19.3.1"]],
      },
      {
        workspace: "web",
        packageName: "ms",
        declaredSections: [],
        resolvedVersions: ["2.1.3"],
        status: "PHANTOM",
        runtimeUsed: true,
        typeOnlyUsed: false,
        evidence: [
          {
            file: "src/index.ts",
            line: 7,
            column: 12,
            specifier: "ms",
            importKind: "cjs-require",
            boundary: "client",
            proof: "PROVEN",
            adapter: "react",
          },
        ],
        shortestPaths: [["workspace:web", "ms@2.1.3"]],
      },
      {
        workspace: "web",
        packageName: "vite",
        declaredSections: ["devDependencies"],
        resolvedVersions: ["7.0.0"],
        status: "CONFIG_OR_PLUGIN",
        runtimeUsed: false,
        typeOnlyUsed: false,
        evidence: [
          {
            file: "package.json",
            line: 8,
            column: 20,
            specifier: "vite",
            importKind: "script-bin",
            boundary: "unknown",
            proof: "ADAPTER",
            adapter: "node",
            note: "scripts.dev: vite",
          },
          {
            file: "vite.config.ts",
            line: 1,
            column: 20,
            specifier: "vite",
            importKind: "config-plugin",
            boundary: "unknown",
            proof: "ADAPTER",
            adapter: "react",
            note: "Framework config file",
          },
        ],
        shortestPaths: [["workspace:web", "vite@7.0.0"]],
      },
      {
        workspace: "web",
        packageName: "lodash-es",
        declaredSections: ["dependencies"],
        resolvedVersions: ["4.17.21"],
        status: "UNUSED",
        runtimeUsed: false,
        typeOnlyUsed: false,
        evidence: [],
        shortestPaths: [["workspace:web", "lodash-es@4.17.21"]],
      },
      {
        workspace: "shared",
        packageName: "zod",
        declaredSections: ["dependencies"],
        resolvedVersions: ["4.6.7"],
        status: "INDETERMINATE",
        runtimeUsed: false,
        typeOnlyUsed: false,
        evidence: [],
        shortestPaths: [],
      },
      {
        workspace: "web",
        packageName: "@fixture/shared",
        declaredSections: ["dependencies"],
        resolvedVersions: ["workspace:packages/shared"],
        status: "INTERNAL_WORKSPACE",
        runtimeUsed: true,
        typeOnlyUsed: false,
        evidence: [
          {
            file: "src/App.tsx",
            line: 1,
            column: 1,
            specifier: "@fixture/shared",
            importKind: "esm-static",
            boundary: "client",
            proof: "PROVEN",
            adapter: "react",
          },
        ],
        shortestPaths: [["workspace:web", "@fixture/shared@workspace:packages/shared"]],
      },
    ],
    diagnostics: [
      {
        code: "DYNAMIC_REQUIRE",
        severity: "warning",
        message: "Dynamic require() with a non-literal argument cannot be resolved statically.",
        file: "src/loader.ts",
        line: 9,
        column: 14,
        packageName: "ms",
      },
      {
        code: "PARSE_FALLBACK_FLOW",
        severity: "info",
        message: "Flow syntax detected; parsed with the @babel/parser fallback.",
        file: "src/legacy.js",
      },
    ],
    ...(extended
      ? {
          reachability: [
            {
              advisoryId: "GHSA-test-0001",
              packageName: "ms",
              affectedVersion: "2.1.3",
              vulnerableSymbols: ["parse"],
              status: "REACHABLE" as const,
              entryPoint: "src/index.ts",
              boundary: "client" as const,
              callChain: [
                { file: "src/index.ts", line: 7, symbol: "require" },
                { file: "node_modules/ms/index.js", line: 12, symbol: "parse" },
              ],
              reason: "Call path reaches ms@2.1.3 from src/index.ts.",
            },
            {
              advisoryId: "GHSA-test-0002",
              packageName: "lodash-es",
              affectedVersion: "4.17.21",
              vulnerableSymbols: ["template"],
              status: "UNREACHABLE" as const,
              callChain: [],
              reason: "No call site reaches lodash-es.",
            },
          ],
          impact: [
            {
              packageName: "ms",
              fromVersion: "2.1.3",
              toVersion: "3.0.0",
              symbol: "parse",
              changeKind: "REMOVED" as const,
              affectedUsages: [
                { file: "src/index.ts", line: 7, column: 12 },
                { file: "src/a.ts", line: 2, column: 1 },
              ],
            },
          ],
        }
      : {}),
  };
}

function findUsage(report: SieveReport, packageName: string): PackageUsageRecord {
  const record = report.usage.find((candidate) => candidate.packageName === packageName);
  if (record === undefined) {
    throw new Error(`Missing usage record for ${packageName}`);
  }
  return record;
}

describe("renderJson", () => {
  it("emits canonical sorted JSON with schema 1.0.0 and no volatile timestamp", () => {
    const report = makeReport();
    const json = renderJson(report);
    const parsed = JSON.parse(json) as Record<string, unknown>;

    expect(json.endsWith("\n")).toBe(true);
    expect(parsed["schemaVersion"]).toBe("1.0.0");
    expect(Object.keys(parsed)).toEqual([
      "schemaVersion",
      "tool",
      "repository",
      "summary",
      "graph",
      "usage",
      "diagnostics",
      "reachability",
      "impact",
    ]);
    expect(parsed).not.toHaveProperty("generatedAt");
    expect((parsed["repository"] as { adapters: string[] }).adapters).toEqual(["node", "react"]);

    const canonicalUsage = parsed["usage"] as Array<{
      workspace: string;
      packageName: string;
      evidence: Array<{ file: string; line: number }>;
      shortestPaths: string[][];
    }>;
    expect(canonicalUsage.map((record) => `${record.workspace}:${record.packageName}`)).toEqual([
      "shared:zod",
      "web:@fixture/shared",
      "web:lodash-es",
      "web:ms",
      "web:react",
      "web:vite",
    ]);
    const react = canonicalUsage.find((record) => record.packageName === "react");
    expect(react?.evidence.map((evidence) => evidence.line)).toEqual([2, 4]);

    // Unsorted input normalizes to the same canonical bytes.
    const shuffled = structuredClone(report);
    shuffled.usage.reverse();
    shuffled.diagnostics.reverse();
    shuffled.repository.adapters.reverse();
    const reactRecord = findUsage(shuffled, "react");
    reactRecord.evidence.reverse();
    const impact = shuffled.impact?.[0];
    impact?.affectedUsages.reverse();
    expect(renderJson(shuffled)).toBe(json);
    expect(renderJson(report)).toBe(json);
  });

  it("preserves generatedAt only when deterministic mode is disabled", () => {
    const report = makeReport({ generatedAt: "2026-12-19T00:00:00.000Z" });
    const deterministic = JSON.parse(renderJson(report)) as Record<string, unknown>;
    expect(deterministic).not.toHaveProperty("generatedAt");

    const explicit = JSON.parse(renderJson(report, { deterministic: false })) as Record<
      string,
      unknown
    >;
    expect(explicit["generatedAt"]).toBe("2026-12-19T00:00:00.000Z");
    expect(renderJson(report, { deterministic: false })).toBe(
      renderJson(report, { deterministic: false }),
    );
  });

  it("supports compact deterministic JSON", () => {
    const report = makeReport();
    const compact = renderJson(report, { space: 0 });
    expect(compact).toBe(`${JSON.stringify(JSON.parse(renderJson(report)))}\n`);
  });
});

describe("renderSarif", () => {
  it("emits valid SARIF 2.1.0 with schema-mapped rule levels and deterministic results", () => {
    const report = makeReport();
    const raw = renderSarif(report);
    const log = JSON.parse(raw) as {
      $schema: string;
      version: string;
      runs: Array<{
        tool: {
          driver: {
            name: string;
            version: string;
            rules: Array<{
              id: string;
              name: string;
              defaultConfiguration: { level: string };
            }>;
          };
        };
        properties: Record<string, unknown>;
        results: Array<{
          ruleId: string;
          level: string;
          message: { text: string };
          locations: Array<{
            physicalLocation: {
              artifactLocation: { uri: string };
              region: { startLine: number; startColumn?: number };
            };
          }>;
          properties: Record<string, unknown>;
        }>;
      }>;
    };

    expect(log["$schema"]).toContain("sarif-2.1.0");
    expect(log.version).toBe("2.1.0");
    expect(log.runs).toHaveLength(1);
    const run = log.runs[0];
    expect(run?.tool.driver.name).toBe("Zetilace Sieve");
    expect(run?.tool.driver.version).toBe("0.1.0");
    expect(
      run?.tool.driver.rules.map((rule) => [rule.id, rule.defaultConfiguration.level]),
    ).toEqual([
      ["sieve/phantom-dependency", "error"],
      ["sieve/unused-dependency", "warning"],
      ["sieve/indeterminate-usage", "note"],
      ["sieve/reachable-vulnerability", "error"],
    ]);
    expect(run?.properties["schemaVersion"]).toBe("1.0.0");

    const results = run?.results ?? [];
    expect(results.map((result) => [result.ruleId, result.level])).toEqual([
      ["sieve/indeterminate-usage", "note"],
      ["sieve/phantom-dependency", "error"],
      ["sieve/reachable-vulnerability", "error"],
      ["sieve/unused-dependency", "warning"],
    ]);
    for (const result of results) {
      const location = result.locations[0]?.physicalLocation;
      expect(location?.artifactLocation.uri.length).toBeGreaterThan(0);
      expect(location?.region.startLine).toBeGreaterThanOrEqual(1);
      expect(result.message.text.length).toBeGreaterThan(0);
    }

    const phantom = results.find((result) => result.ruleId === "sieve/phantom-dependency");
    expect(phantom?.locations[0]?.physicalLocation).toMatchObject({
      artifactLocation: { uri: "src/index.ts" },
      region: { startLine: 7, startColumn: 12 },
    });
    expect(phantom?.properties["workspace"]).toBe("web");

    const unused = results.find((result) => result.ruleId === "sieve/unused-dependency");
    expect(unused?.locations[0]?.physicalLocation.artifactLocation.uri).toBe("package.json");

    expect(raw).not.toContain("GHSA-test-0002");
    expect(renderSarif(report)).toBe(raw);

    const shuffled = structuredClone(report);
    shuffled.usage.reverse();
    shuffled.diagnostics.reverse();
    shuffled.reachability?.reverse();
    expect(renderSarif(shuffled)).toBe(raw);
  });

  it("omits unreachable proofs and non-actionable usage statuses from results", () => {
    const report = makeReport();
    const withoutReachable = structuredClone(report);
    if (withoutReachable.reachability !== undefined) {
      withoutReachable.reachability = withoutReachable.reachability.filter(
        (proof) => proof.status !== "REACHABLE",
      );
    }
    const raw = renderSarif(withoutReachable);
    const log = JSON.parse(raw) as { runs: Array<{ results: unknown[] }> };
    expect(log.runs[0]?.results).toHaveLength(3);
    expect(raw).not.toContain('sieve/reachable-vulnerability","level');
    expect(raw).not.toContain("GHSA-test-0002");
  });
});

describe("report i18n", () => {
  it("keeps EN and ID dictionary key sets aligned with non-empty translations", () => {
    const enKeys = Object.keys(I18N_DICT.en).sort();
    const idKeys = Object.keys(I18N_DICT.id).sort();
    expect(idKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(I18N_DICT.en[key]?.trim().length, `en:${key}`).toBeGreaterThan(0);
      expect(I18N_DICT.id[key]?.trim().length, `id:${key}`).toBeGreaterThan(0);
    }
    expect(REPORT_LANG_STORAGE_KEY).toBe("sieve-report-lang");
  });

  it("interpolates params, handles plurals, and falls back safely", () => {
    expect(translateReportText("en", "view.graph")).toBe("Route Graph");
    expect(translateReportText("id", "view.graph")).toBe("Graf Rute");
    expect(translateReportText("en", "findings.count", { shown: 2, total: 5 })).toBe(
      "2 of 5 findings",
    );
    expect(translateReportText("id", "findings.count", { shown: 2, total: 5 })).toBe(
      "2 dari 5 temuan",
    );
    expect(translateReportText("en", "table.shortestPaths", { count: 1 })).toBe("1 shortest path");
    expect(translateReportText("en", "table.shortestPaths", { count: 3 })).toBe("3 shortest paths");
    expect(translateReportText("id", "table.shortestPaths", { count: 1 })).toBe(
      "1 jalur terpendek",
    );
    expect(translateReportText("id", "table.shortestPaths", { count: 4 })).toBe(
      "4 jalur terpendek",
    );
    expect(translateReportText("id", "missing.key")).toBe("missing.key");
    expect(translateReportText("id", "section.01.note", { workspaceCount: 2, totalNodes: 7 })).toBe(
      "Pemindaian lokal deterministik pada 2 workspace dan 7 node graf dependensi.",
    );
    expect(resolveReportLocale("id")).toBe("id");
    expect(resolveReportLocale("en")).toBe("en");
    expect(resolveReportLocale("fr")).toBe("en");
    expect(resolveReportLocale(undefined)).toBe("en");

    const partialId = { ...I18N_DICT.id };
    delete partialId["view.graph"];
    expect(translateReportText("id", "view.graph")).toBe("Graf Rute");
  });
});

describe("route graph data", () => {
  it("builds deterministic workspace, evidence, transitive, cycle, and duplicate data", () => {
    const report = structuredClone(makeReport());
    report.usage.sort((a, b) => {
      const left = `${a.workspace}:${a.packageName}`;
      const right = `${b.workspace}:${b.packageName}`;
      return left < right ? -1 : left > right ? 1 : 0;
    });
    for (const record of report.usage) {
      record.evidence.sort((a, b) => {
        if (a.file !== b.file) return a.file < b.file ? -1 : 1;
        if (a.line !== b.line) return a.line - b.line;
        return a.column - b.column;
      });
    }
    const graph = buildRouteGraphData(report);

    expect(graph.rootName).toBe("fixture-report");
    expect(graph.workspaces).toEqual([
      { name: "shared", path: "packages/shared" },
      { name: "web", path: "." },
    ]);
    expect(graph.cycles).toEqual([["debug@4.4.3", "ms@2.1.3"]]);
    expect(graph.duplicates).toEqual([{ name: "ms", versions: ["2.0.0", "2.1.3"] }]);
    expect(
      graph.records.map((record) => `${record.index}:${record.workspace}:${record.packageName}`),
    ).toEqual([
      "0:shared:zod",
      "1:web:@fixture/shared",
      "2:web:lodash-es",
      "3:web:ms",
      "4:web:react",
      "5:web:vite",
    ]);

    const react = graph.records.find((record) => record.packageName === "react");
    expect(react).toMatchObject({
      status: "USED",
      direct: true,
      declaredSections: ["dependencies"],
      resolvedVersions: ["19.3.1"],
      runtimeUsed: true,
      typeOnlyUsed: false,
      proof: "ADAPTER / PROVEN",
      transitive: [],
      cycle: false,
      duplicate: false,
    });
    expect(react?.evidence).toHaveLength(2);
    expect(react?.evidence.map((entry) => `${entry.file}:${entry.line}:${entry.column}`)).toEqual([
      "src/App.tsx:2:1",
      "src/App.tsx:4:15",
    ]);
    expect(react?.shortestPaths).toEqual([["workspace:web", "react@19.3.1"]]);

    const ms = graph.records.find((record) => record.packageName === "ms");
    expect(ms).toMatchObject({
      workspace: "web",
      status: "PHANTOM",
      direct: false,
      depth: 1,
      proof: "PROVEN",
      cycle: true,
      cycleChains: [["debug@4.4.3", "ms@2.1.3"]],
      duplicate: true,
      duplicateVersions: ["2.0.0", "2.1.3"],
    });

    const zod = graph.records.find((record) => record.packageName === "zod");
    expect(zod).toMatchObject({
      workspace: "shared",
      status: "INDETERMINATE",
      direct: true,
      depth: 1,
      proof: "INDETERMINATE",
      evidence: [],
      shortestPaths: [],
    });

    const lodash = graph.records.find((record) => record.packageName === "lodash-es");
    expect(lodash).toMatchObject({ status: "UNUSED", proof: "—", direct: true });

    const withTransitive = structuredClone(report);
    const reactRecord = findUsage(withTransitive, "react");
    reactRecord.shortestPaths.push([
      "workspace:web",
      "react@19.3.1",
      "scheduler@0.26.0",
      "object-assign@4.1.1",
    ]);
    const transitiveGraph = buildRouteGraphData(withTransitive);
    const transitiveReact = transitiveGraph.records.find(
      (record) => record.packageName === "react",
    );
    expect(transitiveReact?.transitive).toEqual(["object-assign@4.1.1", "scheduler@0.26.0"]);
  });
});

describe("renderHtml", () => {
  it("renders the Warm Editorial Minimalism structure, tokens, and print CSS offline", () => {
    const html = renderHtml(makeReport());

    for (const token of [
      "#FAF9F5",
      "#F3F0EA",
      "#191919",
      "#5C5A55",
      "#D97757",
      "#E5E0D8",
      "#141413",
      "#2E5A44",
      "#9A5B25",
      "#B4412D",
    ]) {
      expect(html).toContain(token);
    }
    expect(html).toContain('data-theme="light"');
    expect(html).toContain('id="theme-toggle"');
    expect(html).toContain('<span class="section-index">01</span>');
    expect(html).toContain('<span class="section-index">02</span>');
    expect(html).toContain('<span class="section-index">03</span>');
    expect(html).toContain('<span class="section-index">04</span>');
    expect(html).toContain('<span class="section-index">05</span>');
    expect(html).toContain('<span class="section-index">06</span>');
    expect(html).toContain("Executive KPI Ledger");
    expect(html).toContain("Findings Ledger");
    expect(html).toContain("Declared vs Effective Summary");
    expect(html).toContain("Diagnostics &amp; Honest Limits");
    expect(html).toContain("Reachability Proofs");
    expect(html).toContain("Change Impact");
    expect(html).toContain('class="impact-card"');
    expect(html).toContain("impact-status--removed");
    expect(html).toContain("src/index.ts:7:12");
    expect(html).toContain("src/a.ts:2:1");
    expect(html).toContain("Impacted Call Sites");
    expect(html).toContain(
      "Generated locally by Zetilace Sieve · From First Logic to Infinite Scale.",
    );
    expect(html).toContain("github.com/theaeltra/Zetilace-Sieve");
    expect(html).toContain('<details class="proof-details">');
    expect(html).toContain("src/App.tsx:4:15");
    expect(html).toContain("workspace:web → react@19.3.1");
    expect(html).toContain("GHSA-test-0001");
    expect(html).toContain("GHSA-test-0002");
    expect(html).toContain("@media print");
    expect(html).toContain("break-inside: avoid");
    expect(html).toContain("beforeprint");

    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(/box-shadow|text-shadow|drop-shadow|gradient|@import/i);
    expect(html.match(/<script\b/gi)).toHaveLength(1);

    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(script).toContain("beforeprint");
    expect(() => new vm.Script(script)).not.toThrow();
  });

  it("normalizes shuffled input to byte-identical HTML", () => {
    const report = makeReport();
    const html = renderHtml(report);
    const shuffled = structuredClone(report);
    shuffled.usage.reverse();
    shuffled.diagnostics.reverse();
    shuffled.repository.adapters.reverse();
    shuffled.reachability?.reverse();
    shuffled.impact?.reverse();
    for (const record of shuffled.usage) {
      record.evidence.reverse();
      record.shortestPaths.reverse();
    }
    for (const record of shuffled.impact ?? []) {
      record.affectedUsages.reverse();
    }
    expect(renderHtml(shuffled)).toBe(html);
  });

  it("supports dark theme, escaped titles, and conditional v0.2/v0.3 sections", () => {
    const report = makeReport({ extended: false });
    const html = renderHtml(report, {
      theme: "dark",
      title: '<Custom & "Title">',
    });

    expect(html).toContain('data-theme="dark"');
    expect(html).toContain("&lt;Custom &amp; &quot;Title&quot;&gt;");
    expect(html).not.toContain("<Custom");
    expect(html).not.toContain('<section class="report-section" id="reachability">');
    expect(html).not.toContain('<section class="report-section" id="impact">');
    expect(html).not.toContain('data-i18n="section.reachability.title"');
    expect(html).not.toContain('data-i18n="section.impact.title"');

    const withExtras = renderHtml(makeReport(), { title: "Release Audit" });
    expect(withExtras).toContain("Release Audit");
    expect(withExtras).toContain('<section class="report-section" id="reachability">');
    expect(withExtras).toContain('<section class="report-section" id="impact">');
  });

  it("renders classified change impact cards and zero-call-site messages", () => {
    const report = makeReport();
    report.impact?.push({
      packageName: "ms",
      fromVersion: "2.1.3",
      toVersion: "3.0.0",
      symbol: "format",
      changeKind: "ADDED",
      affectedUsages: [],
    });
    const html = renderHtml(report);

    expect(html).toContain('<section class="report-section" id="impact">');
    expect(html).toContain("impact-status--removed");
    expect(html).toContain("impact-status--added");
    expect(html).toContain("Affected call sites (2)");
    expect(html).toContain("No affected call sites.");
    expect(html).toContain("ms@2.1.3 → @3.0.0");
    expect(html).not.toMatch(/box-shadow|text-shadow|drop-shadow|gradient|@import/i);
  });

  it("renders the offline Route Graph workspace and embedded data", () => {
    const html = renderHtml(makeReport());
    const markup = html.replace(/<script>[\s\S]*?<\/script>/, "");

    expect(markup).toContain('<html lang="en" data-theme="light">');
    expect(markup).toContain('id="view-tab-table"');
    expect(markup).toContain('id="view-tab-graph"');
    expect(markup).toContain('data-view="table"');
    expect(markup).toContain('data-view="graph"');
    expect(markup).toContain("Table View");
    expect(markup).toContain("Route Graph");
    expect(markup).toContain('id="findings-graph-panel"');
    expect(markup).toContain('data-graph-total="6"');
    expect(markup).toContain('data-graph-page-size="8"');
    expect(markup).toContain('id="route-graph-svg"');
    expect(markup).toContain('id="graph-viewport"');
    expect(markup).toContain('id="graph-edges"');
    expect(markup).toContain('id="graph-nodes"');
    expect(markup).toContain('id="arrow-used"');
    expect(markup).toContain('id="arrow-cycle"');
    expect(markup).toContain('id="arrow-active"');
    expect(markup).toContain('id="graph-inspector"');
    expect(markup).toContain("Node Inspector");
    expect(markup).toContain("Select a node to inspect its route.");
    expect(markup).toContain('id="graph-legend"');
    expect(markup).toContain("WORKSPACE");
    expect(markup).toContain("DIRECT DEPENDENCIES");
    expect(markup).toContain("EVIDENCE / ADAPTER");
    expect(markup).toContain("TRANSITIVE / CYCLES");
    expect(markup).toContain('data-graph-filter="all"');
    expect(markup).toContain('data-graph-filter="USED"');
    expect(markup).toContain('data-graph-filter="CONFIG_OR_PLUGIN"');
    expect(markup).toContain('data-graph-filter="UNUSED"');
    expect(markup).toContain('data-graph-filter="PHANTOM"');
    expect(markup).toContain('data-graph-filter="INDETERMINATE"');
    expect(markup).toContain('data-graph-filter="cycles"');
    expect(markup).toContain('data-graph-filter="duplicates"');
    expect(markup).toContain("Filter node or path...");
    expect(markup).toContain('data-graph-action="fit"');
    expect(markup).toContain('data-graph-action="zoom-in"');
    expect(markup).toContain('data-graph-action="zoom-out"');
    expect(markup).toContain('data-graph-action="reset"');
    expect(markup).toContain('id="graph-prev"');
    expect(markup).toContain('id="graph-next"');
    expect(markup).toContain("Page 1 / 1 · 6 routes");
    expect(markup).toContain('id="lang-en"');
    expect(markup).toContain('id="lang-id"');
    expect(markup).toContain('data-lang="en"');
    expect(markup).toContain('data-lang="id"');
    expect(markup).toContain('data-i18n="section.01.title"');
    expect(markup).toContain("data-i18n-params=");

    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(script).toContain("var I18N =");
    expect(script).toContain("var GRAPH =");
    expect(script).toContain("var META =");
    expect(script).toContain('STORAGE_KEY = "sieve-report-lang"');
    expect(script).toContain("document.createElementNS");
    expect(script).toContain("localStorage.setItem");
    expect(script).toContain("Node Inspector");
    expect(script).toContain("GRAPH_ROUTE_HEIGHT = 88");
    expect(script).not.toContain("innerHTML");
    expect(script).not.toContain("insertAdjacentHTML");
    expect(script).not.toMatch(/<script[^>]+src=/i);
  });

  it("paginates Route Graph summary information for large report sets", () => {
    const report = makeReport();
    const template = report.usage[0];
    if (template === undefined) {
      throw new Error("Missing usage template");
    }
    for (let index = 0; index < 4; index += 1) {
      const extra = structuredClone(template);
      extra.packageName = `extra-${index}`;
      extra.workspace = "web";
      report.usage.push(extra);
    }
    const markup = renderHtml(report).replace(/<script>[\s\S]*?<\/script>/, "");
    expect(markup).toContain('data-graph-total="10"');
    expect(markup).toContain("Page 1 / 2 · 10 routes");
  });

  it("server-renders Indonesian copy and keeps technical values raw", () => {
    const html = renderHtml(makeReport(), { lang: "id" });
    const markup = html.replace(/<script>[\s\S]*?<\/script>/, "");

    expect(markup).toContain('<html lang="id" data-theme="light">');
    expect(markup).toContain('class="lang-button is-active" id="lang-id"');
    expect(markup).toContain('<span class="section-index">01</span>');
    expect(markup).toContain("Ringkasan KPI Eksekutif");
    expect(markup).toContain("Ledger Temuan");
    expect(markup).toContain("Tampilan Tabel");
    expect(markup).toContain("Graf Rute");
    expect(markup).toContain("Inspektur Node");
    expect(markup).toContain("Filter node atau jalur...");
    expect(markup).toContain("Semua status");
    expect(markup).toContain(
      "Pemindaian lokal deterministik pada 2 workspace dan 7 node graf dependensi.",
    );
    expect(markup).toContain("Dihasilkan secara lokal oleh Zetilace Sieve");
    expect(markup).toContain("workspace:web → react@19.3.1");
    expect(markup).toContain("CONFIG_OR_PLUGIN");
    expect(markup).toContain("PHANTOM");
    expect(markup).toContain("src/App.tsx:4:15");
    expect(markup).not.toContain("Executive KPI Ledger");
    expect(markup).not.toContain("Findings Ledger");
    expect(markup).not.toContain("Table View");
    expect(markup).not.toContain("Page 1 /");
    expect(markup).toContain('data-i18n="section.01.title"');
    expect(markup).not.toMatch(/https?:\/\//i);
    expect(html.match(/<script\b/gi)).toHaveLength(1);
    const idScript = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(idScript).toContain("Lompat ke baris tabel");
    expect(idScript).toContain("Graf rute dependensi");

    const custom = renderHtml(makeReport(), {
      lang: "id",
      title: "Audit Rilis <Aman>",
    });
    const customMarkup = custom.replace(/<script>[\s\S]*?<\/script>/, "");
    expect(customMarkup).toContain("Audit Rilis &lt;Aman&gt;");
    expect(customMarkup).toContain(
      "<title>Audit Rilis &lt;Aman&gt; · fixture-report · Zetilace Sieve</title>",
    );
    const customScript = /<script>([\s\S]*?)<\/script>/.exec(custom)?.[1] ?? "";
    expect(customScript).toContain("Audit Rilis \\u003cAman\\u003e");
    expect(customScript).toContain("var locale = META.locale");
  });

  it("hides interactive controls in print CSS while keeping the table visible", () => {
    const html = renderHtml(makeReport());
    const printCss = html.slice(html.indexOf("@media print"));
    expect(printCss).toContain(".theme-toggle");
    expect(printCss).toContain(".lang-switch");
    expect(printCss).toContain(".view-switcher");
    expect(printCss).toContain(".graph-panel");
    expect(printCss).toContain("display: none !important");
    expect(printCss).toContain(".view-panel--table[hidden]");
    expect(printCss).toContain("display: block !important");
  });

  it("escapes hostile script data without breaking the single inline script", () => {
    expect(safeJsonForScript({ text: "</script><script>alert(1)</script>&\u2028\u2029" })).toBe(
      '{"text":"\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e\\u0026\\u2028\\u2029"}',
    );
    const hostile = '</script><script>alert("x")</script>';
    const report = makeReport();
    report.repository.rootName = `root${hostile}`;
    const first = report.usage[0];
    if (first === undefined) {
      throw new Error("Missing usage record");
    }
    first.packageName = `pkg${hostile}`;
    first.workspace = `ws${hostile}`;
    const firstEvidence = first.evidence[0];
    if (firstEvidence !== undefined) {
      firstEvidence.specifier = hostile;
      firstEvidence.file = `src/${hostile}.ts`;
    }
    const html = renderHtml(report, { title: `title${hostile}`, lang: "id" });
    const markup = html.replace(/<script>[\s\S]*?<\/script>/, "");

    expect(html.match(/<script\b/gi)).toHaveLength(1);
    expect(markup).not.toContain("</script><script");
    expect(markup).not.toContain("<script>alert");
    expect(markup).toContain("&lt;/script&gt;");
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(script).not.toContain("</script>");
    expect(script).toContain("\\u003c/script\\u003e");
    expect(script).toContain("\\u003cscript\\u003e");
    expect(() => new vm.Script(script)).not.toThrow();
  });

  it("HTML-escapes every dynamic field against XSS injection", () => {
    const report = makeReport();
    report.repository.rootName = '"><script>alert("root")</script>';
    for (const record of report.usage) {
      record.packageName = `${record.packageName}"><script>alert("pkg")</script>`;
      record.workspace = `${record.workspace}<script>alert("ws")</script>`;
      for (const evidence of record.evidence) {
        evidence.file = `${evidence.file}"><img src=x onerror=alert(1)>`;
        evidence.specifier = `</span><script>alert("spec")</script>`;
        evidence.note = "& <b>note</b>";
      }
    }
    const firstDiagnostic = report.diagnostics[0];
    if (firstDiagnostic !== undefined) {
      firstDiagnostic.message = "<script>alert('diag')</script>";
      firstDiagnostic.file = '"><iframe src=javascript:alert(1)>';
    }
    const proof = report.reachability?.[0];
    if (proof !== undefined) {
      proof.reason = "<script>alert('reach')</script>";
      proof.packageName = "<img src=x onerror=alert(2)>";
    }
    const impact = report.impact?.[0];
    if (impact !== undefined) {
      impact.symbol = "</td><script>alert('impact')</script>";
      impact.packageName = "<svg onload=alert(3)>";
      const firstUsage = impact.affectedUsages[0];
      if (firstUsage !== undefined) {
        firstUsage.file = '"><img src=x onerror=alert(3)>';
      }
    }

    const html = renderHtml(report);

    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<svg onload");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("<svg onload");
    expect(html).toContain("&lt;svg onload=alert(3)&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(3)&gt;");
    expect(html).not.toContain("<b>note</b>");
    expect(html).not.toContain("</span><script");
    expect(html.match(/<script\b/gi)).toHaveLength(1);
    expect(html).toContain("&lt;script&gt;alert(&#39;diag&#39;)&lt;/script&gt;");
    expect(html).toContain("&lt;script&gt;alert(&quot;ws&quot;)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&amp; &lt;b&gt;note&lt;/b&gt;");
    expect(escapeHtml(`<a href="'">&`)).toBe("&lt;a href=&quot;&#39;&quot;&gt;&amp;");
  });
});

describe("renderTerminal", () => {
  it("renders a calm, deterministic summary without ANSI when color is disabled", () => {
    const report = makeReport();
    const output = renderTerminal(report, { noColor: true });

    expect(output).not.toContain("\u001b");
    expect(output.endsWith("\n")).toBe(true);
    expect(output).toContain("Zetilace Sieve v0.1.0");
    expect(output).toContain("schema 1.0.0");
    expect(output).toContain("Summary");
    expect(output).toContain("Usage");
    expect(output).toContain("PHANTOM");
    expect(output).toContain("UNUSED");
    expect(output).toContain("INDETERMINATE");
    expect(output).toContain("Attention");
    expect(output).toContain("src/index.ts:7:12");
    expect(output).toContain("Reachability");
    expect(output).toContain("GHSA-test-0001");
    expect(output).toContain("GHSA-test-0002");
    expect(output).toContain("client boundary");
    expect(output).toContain("src/index.ts:7");
    expect(output).toContain("node_modules/ms/index.js:12");
    expect(output).toContain("No call site reaches lodash-es.");
    expect(output).toContain("Change Impact");
    expect(renderTerminal(report, { noColor: true })).toBe(output);

    const truncated = renderTerminal(report, { noColor: true, maxFindings: 1 });
    expect(truncated).toContain("... and 2 more");

    const stripped = structuredClone(report);
    const phantom = findUsage(stripped, "ms");
    phantom.packageName = "safe\u001b[31mname";
    const safeOutput = renderTerminal(stripped, { noColor: true });
    expect(safeOutput).not.toContain("\u001b");
    expect(safeOutput).toContain("safe [31mname");
  });

  it("respects NO_COLOR, --no-color, and explicit color options", () => {
    const report = makeReport();
    const originalNoColor = process.env["NO_COLOR"];
    const originalArgv = [...process.argv];
    try {
      delete process.env["NO_COLOR"];
      process.argv = originalArgv.filter((arg) => arg !== "--no-color");

      const colored = renderTerminal(report, { color: true });
      expect(colored).toContain("\u001b[");
      expect(renderTerminal(report, { color: false })).not.toContain("\u001b");

      process.env["NO_COLOR"] = "1";
      expect(renderTerminal(report, { color: true })).not.toContain("\u001b");

      delete process.env["NO_COLOR"];
      process.argv = [...originalArgv, "--no-color"];
      expect(renderTerminal(report, { color: true })).not.toContain("\u001b");
    } finally {
      process.argv = originalArgv;
      if (originalNoColor === undefined) {
        delete process.env["NO_COLOR"];
      } else {
        process.env["NO_COLOR"] = originalNoColor;
      }
    }
  });
});

describe("schema validation", () => {
  it("rejects unsupported report schema versions across all renderers", () => {
    const invalid = { ...makeReport(), schemaVersion: "2.0.0" } as unknown as SieveReport;

    expect(() => renderJson(invalid)).toThrow(/expected "1\.0\.0"/);
    expect(() => renderSarif(invalid)).toThrow(/expected "1\.0\.0"/);
    expect(() => renderHtml(invalid)).toThrow(/expected "1\.0\.0"/);
    expect(() => renderTerminal(invalid, { noColor: true })).toThrow(/expected "1\.0\.0"/);
  });
});
