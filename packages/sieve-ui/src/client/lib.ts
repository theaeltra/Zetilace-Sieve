import type { PackageUsageRecord, SieveReport, UsageStatus } from "@zetilace/sieve-graph";
import type {
  CyclesPayload,
  ImpactSummary,
  IntelStatusPayload,
  IntelSyncPayload,
  RunResultData,
  TracePayload,
  UnusedPayload,
} from "../shared/api-types.js";
import { buildCliCommand } from "../shared/command-builder.js";
import type { UiTextKey } from "../shared/i18n.js";
import { getCommandDefinition, orderedCommandOptions } from "../shared/registry.js";
import {
  buildRouteGraphData,
  type RouteGraphData,
  type RouteGraphRecord,
} from "../shared/route-graph.js";
import type {
  CommandId,
  CommandOption,
  CommandValidationIssue,
  OptionValue,
} from "../shared/types.js";
import { parseRunParams } from "../shared/validation.js";

export type ParamStateValue = string | boolean;
export type ParamState = Readonly<Record<string, ParamStateValue>>;

export const STATUS_ORDER = [
  "USED",
  "CONFIG_OR_PLUGIN",
  "INTERNAL_WORKSPACE",
  "UNUSED",
  "PHANTOM",
  "INDETERMINATE",
] as const satisfies readonly UsageStatus[];

export function runOptions(commandId: CommandId): readonly CommandOption[] {
  const definition = getCommandDefinition(commandId);
  if (definition === undefined) {
    return [];
  }
  return orderedCommandOptions(definition).filter((option) => option.surface === "run");
}

export function initialParamState(commandId: CommandId): ParamState {
  const state: Record<string, ParamStateValue> = {};
  for (const option of runOptions(commandId)) {
    if (option.kind === "flag" && option.valueType === "boolean") {
      state[option.key] = Boolean(option.defaultValue ?? false);
    } else if (option.defaultValue !== undefined) {
      state[option.key] = String(option.defaultValue);
    } else {
      state[option.key] = "";
    }
  }
  return state;
}

export function createParamStateMap(): Record<CommandId, ParamState> {
  const entries: Partial<Record<CommandId, ParamState>> = {};
  for (const commandId of [
    "scan",
    "trace",
    "unused",
    "cycles",
    "report",
    "reach",
    "impact",
    "intel-sync",
    "intel-status",
  ] as const) {
    entries[commandId] = initialParamState(commandId);
  }
  return entries as Record<CommandId, ParamState>;
}

/** Converts raw field state into a validated API payload shape. */
export function paramsFromState(
  commandId: CommandId,
  state: ParamState,
): Record<string, OptionValue> {
  const payload: Record<string, OptionValue> = {};
  for (const option of runOptions(commandId)) {
    const raw = state[option.key];
    if (option.kind === "flag" && option.valueType === "boolean") {
      payload[option.key] = raw === true;
      continue;
    }
    if (typeof raw !== "string") {
      continue;
    }
    if (option.kind === "flag" && option.valueType === "integer") {
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        continue;
      }
      if (/^\d+$/.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isSafeInteger(parsed)) {
          payload[option.key] = parsed;
        } else {
          payload[option.key] = trimmed;
        }
      } else {
        payload[option.key] = trimmed;
      }
      continue;
    }
    if (raw.length > 0) {
      payload[option.key] = raw;
    }
  }
  return payload;
}

export interface PreviewResult {
  readonly command: string | null;
  readonly issues: readonly CommandValidationIssue[];
}

export function previewCommand(commandId: CommandId, state: ParamState): PreviewResult {
  const payload = paramsFromState(commandId, state);
  const parsed = parseRunParams(commandId, payload);
  if (!parsed.success) {
    return { command: null, issues: parsed.issues };
  }
  try {
    const command = buildCliCommand(commandId, parsed.params);
    const previewParsed = parseRunParams(commandId, parsed.params);
    if (!previewParsed.success) {
      return { command: null, issues: previewParsed.issues };
    }
    return { command, issues: [] };
  } catch (error) {
    return {
      command: null,
      issues: [
        {
          key: "$",
          message: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

export interface ResultRow {
  readonly id: string;
  readonly kind: "usage" | "cycle" | "path" | "metric";
  readonly title: string;
  readonly workspace: string;
  readonly status?: UsageStatus;
  readonly details: string;
  readonly location: string;
  readonly searchText: string;
  readonly recordIndex?: number;
  readonly usage?: PackageUsageRecord;
  readonly cycle?: readonly string[];
  readonly path?: readonly string[];
  readonly metric?: { readonly key: string; readonly value: string };
}

function usageSearchText(record: PackageUsageRecord): string {
  const evidence = record.evidence
    .map((entry) =>
      [
        entry.file,
        `${entry.line}:${entry.column}`,
        entry.specifier,
        entry.importKind,
        entry.boundary,
        entry.proof,
        entry.adapter,
        entry.resolvedPath ?? "",
        entry.note ?? "",
      ].join(" "),
    )
    .join(" ");
  return [
    record.workspace,
    record.packageName,
    record.status,
    record.declaredSections.join(" "),
    record.resolvedVersions.join(" "),
    record.shortestPaths.map((path) => path.join(" ")).join(" "),
    evidence,
  ]
    .join(" ")
    .toLowerCase();
}

function usageRow(record: PackageUsageRecord, index: number, recordIndex?: number): ResultRow {
  const firstEvidence = record.evidence[0];
  const location =
    firstEvidence !== undefined
      ? `${firstEvidence.file}:${firstEvidence.line}:${firstEvidence.column}`
      : "—";
  const firstEvidenceSummary =
    firstEvidence !== undefined
      ? `${firstEvidence.importKind} "${firstEvidence.specifier}"`
      : record.declaredSections.length > 0
        ? record.declaredSections.join(", ")
        : "—";
  return {
    id: `usage:${index}`,
    kind: "usage",
    title: record.packageName,
    workspace: record.workspace,
    status: record.status,
    details: `${record.evidence.length} evidence · ${firstEvidenceSummary}`,
    location,
    searchText: usageSearchText(record),
    ...(recordIndex !== undefined ? { recordIndex } : {}),
    usage: record,
  };
}

function usageRowsFromReport(report: SieveReport): ResultRow[] {
  return report.usage.map((record, index) => usageRow(record, index, index));
}

function traceRows(payload: TracePayload): ResultRow[] {
  const rows = payload.usages.map((record, index) => usageRow(record, index));
  payload.paths.forEach((pathNodes, index) => {
    rows.push({
      id: `path:${index}`,
      kind: "path",
      title: pathNodes.join(" → "),
      workspace: "—",
      details: `${pathNodes.length} node(s)`,
      location: "—",
      searchText: pathNodes.join(" ").toLowerCase(),
      path: pathNodes,
    });
  });
  return rows;
}

function cyclesRows(payload: CyclesPayload): ResultRow[] {
  return payload.cycles.map((cycle, index) => ({
    id: `cycle:${index}`,
    kind: "cycle" as const,
    title: cycle.join(" → "),
    workspace: "—",
    details: `${cycle.length} node(s)`,
    location: "—",
    searchText: cycle.join(" ").toLowerCase(),
    cycle,
  }));
}

function statusRows(status: IntelStatusPayload["status"]): ResultRow[] {
  const fields: Array<[string, string]> = [
    ["initialized", status.initialized ? "true" : "false"],
    ["schemaVersion", status.schemaVersion === null ? "—" : String(status.schemaVersion)],
    ["advisoryCount", String(status.advisoryCount)],
    ["affectedEntryCount", String(status.affectedEntryCount)],
    ["packageMetadataCount", String(status.packageMetadataCount)],
    ["latestModifiedAt", status.latestModifiedAt ?? "—"],
    ["sources", status.sources.length > 0 ? status.sources.join(", ") : "—"],
  ];
  return fields.map(([key, value], index) => ({
    id: `metric:${index}`,
    kind: "metric",
    title: key,
    workspace: "—",
    details: value,
    location: "—",
    searchText: `${key} ${value}`.toLowerCase(),
    metric: { key, value },
  }));
}

function intelSyncRows(payload: IntelSyncPayload): ResultRow[] {
  const fields: Array<[string, string]> = [
    ["filesScanned", String(payload.result.filesScanned)],
    ["advisoriesImported", String(payload.result.advisoriesImported)],
    ["affectedEntriesImported", String(payload.result.affectedEntriesImported)],
    ["packageMetadataImported", String(payload.result.packageMetadataImported)],
    ["skippedAdvisories", String(payload.result.skippedAdvisories)],
    ["skippedPackageMetadata", String(payload.result.skippedPackageMetadata)],
  ];
  const rows: ResultRow[] = fields.map(([key, value], index) => ({
    id: `metric:${index}`,
    kind: "metric",
    title: key,
    workspace: "—",
    details: value,
    location: "—",
    searchText: `${key} ${value}`.toLowerCase(),
    metric: { key, value },
  }));
  statusRows(payload.status).forEach((row) => {
    rows.push({ ...row, id: `status:${row.id}` });
  });
  return rows;
}

export function collectRows(data: RunResultData): ResultRow[] {
  switch (data.commandId) {
    case "scan":
    case "report":
    case "reach":
    case "impact":
      return usageRowsFromReport(data.report);
    case "trace":
      return traceRows(data.payload);
    case "unused":
      return (data.payload as UnusedPayload).findings.map((record, index) =>
        usageRow(record, index),
      );
    case "cycles":
      return cyclesRows(data.payload);
    case "intel-sync":
      return intelSyncRows(data.payload);
    case "intel-status":
      return statusRows(data.payload.status);
  }
}

export function filterRows(
  rows: readonly ResultRow[],
  status: UsageStatus | "all",
  search: string,
): ResultRow[] {
  const tokens = search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  return rows.filter((row) => {
    if (row.kind !== "usage") {
      if (status !== "all") {
        return false;
      }
    } else if (status !== "all" && row.status !== status) {
      return false;
    }
    return tokens.every((token) => row.searchText.includes(token));
  });
}

export function statusCounts(rows: readonly ResultRow[]): {
  readonly all: number;
  readonly counts: Readonly<Record<UsageStatus, number>>;
} {
  const counts: Record<UsageStatus, number> = {
    USED: 0,
    CONFIG_OR_PLUGIN: 0,
    INTERNAL_WORKSPACE: 0,
    UNUSED: 0,
    PHANTOM: 0,
    INDETERMINATE: 0,
  };
  let all = 0;
  for (const row of rows) {
    if (row.kind !== "usage" || row.status === undefined) {
      continue;
    }
    counts[row.status] += 1;
    all += 1;
  }
  return { all, counts };
}

export function hasUsageRows(rows: readonly ResultRow[]): boolean {
  return rows.some((row) => row.kind === "usage");
}

export interface KpiCard {
  readonly key: string;
  readonly label?: string;
  readonly labelKey?: UiTextKey;
  readonly value: string;
  readonly filterStatus?: UsageStatus;
}

function statusKpis(rows: readonly ResultRow[]): KpiCard[] {
  const { all, counts } = statusCounts(rows);
  if (!hasUsageRows(rows)) {
    return [];
  }
  const cards: KpiCard[] = [
    { key: "status-all", labelKey: "result.status.all", value: String(all) },
  ];
  for (const status of STATUS_ORDER) {
    cards.push({
      key: `status-${status}`,
      label: status,
      value: String(counts[status]),
      filterStatus: status,
    });
  }
  return cards;
}

export function collectKpis(data: RunResultData, rows: readonly ResultRow[]): KpiCard[] {
  const cards: KpiCard[] = [...statusKpis(rows)];
  switch (data.commandId) {
    case "scan":
    case "report": {
      const report = data.report;
      cards.push(
        { key: "total-packages", labelKey: "result.kpi.total", value: String(report.usage.length) },
        {
          key: "workspaces",
          labelKey: "result.kpi.workspaces",
          value: String(report.graph.workspaces.length),
        },
        {
          key: "duplicates",
          labelKey: "result.kpi.duplicates",
          value: String(report.summary.duplicatePackageCount),
        },
        { key: "cycles", labelKey: "result.kpi.cycles", value: String(report.summary.cycleCount) },
        { key: "nodes", labelKey: "result.kpi.nodes", value: String(report.summary.totalNodes) },
      );
      break;
    }
    case "reach": {
      const report = data.report;
      cards.push(
        {
          key: "reachable",
          labelKey: "result.kpi.reachable",
          value: String(report.summary.reachableCount ?? 0),
        },
        {
          key: "unreachable",
          labelKey: "result.kpi.unreachable",
          value: String(report.summary.unreachableCount ?? 0),
        },
        { key: "total-packages", labelKey: "result.kpi.total", value: String(report.usage.length) },
      );
      break;
    }
    case "impact": {
      const report = data.report;
      const analysis = data.analysis as ImpactSummary;
      cards.push(
        {
          key: "impacted",
          labelKey: "result.kpi.impacted",
          value: String(report.summary.impactedCallSiteCount ?? 0),
        },
        { key: "changes", labelKey: "result.kpi.changes", value: String(analysis.changeCount) },
        {
          key: "symbols",
          labelKey: "result.kpi.symbols",
          value: `${analysis.fromSymbolCount} → ${analysis.toSymbolCount}`,
        },
        { key: "total-packages", labelKey: "result.kpi.total", value: String(report.usage.length) },
      );
      break;
    }
    case "trace": {
      const payload = data.payload;
      cards.push(
        {
          key: "versions",
          labelKey: "result.kpi.versions",
          value: String(payload.versions.length),
        },
        { key: "paths", labelKey: "result.kpi.paths", value: String(payload.paths.length) },
        { key: "usages", labelKey: "result.kpi.usages", value: String(payload.usages.length) },
      );
      break;
    }
    case "unused": {
      const payload = data.payload;
      cards.push({
        key: "findings",
        labelKey: "result.kpi.findings",
        value: String(payload.findings.length),
      });
      break;
    }
    case "cycles": {
      cards.push({
        key: "cycles",
        labelKey: "result.kpi.cycles",
        value: String((data.payload as CyclesPayload).cycleCount),
      });
      break;
    }
    case "intel-sync": {
      const payload: IntelSyncPayload = data.payload;
      cards.push(
        {
          key: "files-scanned",
          labelKey: "result.kpi.filesScanned",
          value: String(payload.result.filesScanned),
        },
        {
          key: "advisories-imported",
          labelKey: "result.kpi.advisories",
          value: String(payload.status.advisoryCount),
        },
        {
          key: "affected-imported",
          labelKey: "result.kpi.affectedEntries",
          value: String(payload.status.affectedEntryCount),
        },
        {
          key: "metadata-imported",
          labelKey: "result.kpi.packageMetadata",
          value: String(payload.status.packageMetadataCount),
        },
      );
      break;
    }
    case "intel-status": {
      const status = (data.payload as IntelStatusPayload).status;
      cards.push(
        {
          key: "advisories",
          labelKey: "result.kpi.advisories",
          value: String(status.advisoryCount),
        },
        {
          key: "affected",
          labelKey: "result.kpi.affectedEntries",
          value: String(status.affectedEntryCount),
        },
        {
          key: "metadata",
          labelKey: "result.kpi.packageMetadata",
          value: String(status.packageMetadataCount),
        },
      );
      break;
    }
  }
  return cards;
}

export interface DeltaMetric {
  readonly key: string;
  readonly labelKey: UiTextKey;
  readonly current: number;
  readonly previous: number;
  readonly delta: number;
}

function metric(key: string, labelKey: UiTextKey, current: number, previous: number): DeltaMetric {
  return { key, labelKey, current, previous, delta: current - previous };
}

function usageStatusCount(rows: readonly ResultRow[], status: UsageStatus): number {
  return statusCounts(rows).counts[status];
}

export function computeDelta(data: RunResultData, previous: RunResultData): DeltaMetric[] {
  if (data.commandId === "scan" || data.commandId === "report" || data.commandId === "reach") {
    if (
      previous.commandId === "scan" ||
      previous.commandId === "report" ||
      previous.commandId === "reach"
    ) {
      const currentReport = data.report;
      const previousReport = previous.report;
      const currentRows = usageRowsFromReport(currentReport);
      const previousRows = usageRowsFromReport(previousReport);
      const metrics: DeltaMetric[] = [
        metric(
          "total",
          "result.kpi.total",
          currentReport.usage.length,
          previousReport.usage.length,
        ),
        metric(
          "used",
          "status.used",
          usageStatusCount(currentRows, "USED"),
          usageStatusCount(previousRows, "USED"),
        ),
        metric(
          "unused",
          "status.unused",
          usageStatusCount(currentRows, "UNUSED"),
          usageStatusCount(previousRows, "UNUSED"),
        ),
        metric(
          "phantom",
          "status.phantom",
          usageStatusCount(currentRows, "PHANTOM"),
          usageStatusCount(previousRows, "PHANTOM"),
        ),
        metric(
          "cycles",
          "result.kpi.cycles",
          currentReport.summary.cycleCount,
          previousReport.summary.cycleCount,
        ),
      ];
      if (data.commandId === "reach" && previous.commandId === "reach") {
        metrics.push(
          metric(
            "reachable",
            "result.kpi.reachable",
            currentReport.summary.reachableCount ?? 0,
            previousReport.summary.reachableCount ?? 0,
          ),
          metric(
            "unreachable",
            "result.kpi.unreachable",
            currentReport.summary.unreachableCount ?? 0,
            previousReport.summary.unreachableCount ?? 0,
          ),
        );
      }
      return metrics;
    }
  }
  if (data.commandId === "impact" && previous.commandId === "impact") {
    return [
      metric(
        "impacted",
        "result.kpi.impacted",
        data.report.summary.impactedCallSiteCount ?? 0,
        previous.report.summary.impactedCallSiteCount ?? 0,
      ),
      metric(
        "changes",
        "result.kpi.changes",
        data.analysis.changeCount,
        previous.analysis.changeCount,
      ),
    ];
  }
  if (data.commandId === "trace" && previous.commandId === "trace") {
    return [
      metric(
        "versions",
        "result.kpi.versions",
        data.payload.versions.length,
        previous.payload.versions.length,
      ),
      metric("paths", "result.kpi.paths", data.payload.paths.length, previous.payload.paths.length),
      metric(
        "usages",
        "result.kpi.usages",
        data.payload.usages.length,
        previous.payload.usages.length,
      ),
    ];
  }
  if (data.commandId === "unused" && previous.commandId === "unused") {
    return [
      metric(
        "findings",
        "result.kpi.findings",
        data.payload.findings.length,
        previous.payload.findings.length,
      ),
    ];
  }
  if (data.commandId === "cycles" && previous.commandId === "cycles") {
    return [
      metric("cycles", "result.kpi.cycles", data.payload.cycleCount, previous.payload.cycleCount),
    ];
  }
  if (data.commandId === "intel-sync" && previous.commandId === "intel-sync") {
    return [
      metric(
        "files",
        "result.kpi.filesScanned",
        data.payload.result.filesScanned,
        previous.payload.result.filesScanned,
      ),
      metric(
        "advisories",
        "result.kpi.advisories",
        data.payload.status.advisoryCount,
        previous.payload.status.advisoryCount,
      ),
    ];
  }
  if (data.commandId === "intel-status" && previous.commandId === "intel-status") {
    return [
      metric(
        "advisories",
        "result.kpi.advisories",
        data.payload.status.advisoryCount,
        previous.payload.status.advisoryCount,
      ),
      metric(
        "affected",
        "result.kpi.affectedEntries",
        data.payload.status.affectedEntryCount,
        previous.payload.status.affectedEntryCount,
      ),
    ];
  }
  return [];
}

const STATUS_DELTA_LABELS: Readonly<Record<string, UiTextKey>> = {};

export function deltaLabelKey(metric: DeltaMetric): UiTextKey {
  return STATUS_DELTA_LABELS[metric.key] ?? metric.labelKey;
}

function shellQuote(token: string): string {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(token)) {
    return token;
  }
  return `'${token.replaceAll("'", "'\\''")}'`;
}

function reportOf(data: RunResultData): SieveReport | undefined {
  switch (data.commandId) {
    case "scan":
    case "report":
    case "reach":
    case "impact":
      return data.report;
    default:
      return undefined;
  }
}

export function lockfileOf(data: RunResultData): string {
  const report = reportOf(data);
  if (report !== undefined) {
    return report.repository.lockfile;
  }
  if (data.commandId === "trace" || data.commandId === "unused" || data.commandId === "cycles") {
    return data.payload.repository.lockfile;
  }
  return "none";
}

/**
 * Suggests a copy-only package-manager cleanup command for an UNUSED package.
 * The dashboard never executes it and never mutates manifests or lockfiles.
 */
export function cleanupCommandFor(data: RunResultData, row: ResultRow): string | undefined {
  if (row.kind !== "usage" || row.usage === undefined || row.usage.status !== "UNUSED") {
    return undefined;
  }
  const record = row.usage;
  const pkg = shellQuote(record.packageName);
  const lockfile = lockfileOf(data);
  const report = reportOf(data);
  const workspacePath =
    report?.graph.workspaces.find((workspace) => workspace.name === record.workspace)?.path ?? ".";
  const inNestedWorkspace = workspacePath !== ".";
  switch (lockfile) {
    case "npm":
      return inNestedWorkspace
        ? `npm uninstall ${pkg} -w ${shellQuote(record.workspace)}`
        : `npm uninstall ${pkg}`;
    case "pnpm":
      return inNestedWorkspace
        ? `pnpm --filter ${shellQuote(record.workspace)} remove ${pkg}`
        : `pnpm remove ${pkg}`;
    case "yarn-v1":
    case "yarn-berry":
      return inNestedWorkspace
        ? `yarn workspace ${shellQuote(record.workspace)} remove ${pkg}`
        : `yarn remove ${pkg}`;
    case "bun-text":
      return inNestedWorkspace
        ? `cd ${shellQuote(workspacePath)} && bun remove ${pkg}`
        : `bun remove ${pkg}`;
    default:
      return `npm uninstall ${pkg}`;
  }
}

export function formatDuration(ms: number | undefined): string {
  if (ms === undefined) {
    return "—";
  }
  if (ms < 1000) {
    return `${Math.max(0, Math.round(ms))} ms`;
  }
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(seconds < 10 ? 2 : 1)} s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${String(rest).padStart(2, "0")}s`;
}

export function formatClock(iso: string | undefined): string {
  if (iso === undefined) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function stageLabelKey(stageId: string): UiTextKey {
  switch (stageId) {
    case "graph":
      return "stage.graph";
    case "analyze":
      return "stage.analyze";
    case "reachability":
      return "stage.reachability";
    case "trace":
      return "stage.trace";
    case "filter":
      return "stage.filter";
    case "cycles":
      return "stage.cycles";
    case "impact":
      return "stage.impact";
    case "import":
      return "stage.import";
    case "status":
      return "stage.status";
    case "error":
      return "stage.error";
    default:
      return "stage.status";
  }
}

export function updatedStages(
  previous: readonly { id: string; status: "started" | "completed" | "failed" }[],
  next: { id: string; status: "started" | "completed" | "failed" },
): { id: string; status: "started" | "completed" | "failed" }[] {
  const index = previous.findIndex((stage) => stage.id === next.id);
  if (index === -1) {
    return [...previous, next];
  }
  return previous.map((stage, stageIndex) => (stageIndex === index ? next : stage));
}

export function graphDataOf(data: RunResultData | null): RouteGraphData | undefined {
  const report = data === null ? undefined : reportOf(data);
  return report === undefined ? undefined : buildRouteGraphData(report);
}

export interface GraphNodeLayout {
  readonly id: string;
  readonly label: string;
  readonly sublabel: string;
  readonly column: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: "workspace" | "package";
  readonly status?: UsageStatus;
  readonly recordIndex?: number;
}

export interface GraphEdgeLayout {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly path: string;
}

export interface RouteGraphLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly GraphNodeLayout[];
  readonly edges: readonly GraphEdgeLayout[];
  readonly columns: readonly {
    readonly index: number;
    readonly x: number;
    readonly width: number;
  }[];
}

interface DraftGraphNode {
  readonly id: string;
  readonly label: string;
  readonly sublabel: string;
  readonly kind: "workspace" | "package";
  layer: number;
  status?: UsageStatus;
  recordIndex?: number;
}

interface LayoutEdgePair {
  readonly from: string;
  readonly to: string;
}

interface DraftGraphEdge extends LayoutEdgePair {
  readonly id: string;
}

const COLUMN_START_X = 24;
const COLUMN_GAP = 70;
const WORKSPACE_COLUMN_WIDTH = 210;
const PACKAGE_COLUMN_WIDTH = 230;
const NODE_HEIGHT = 40;
const ROW_GAP = 54;
const TOP = 64;
const SAME_LAYER_ARC = 36;
const ORDER_SWEEPS = 4;

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

function splitPackageNodeId(nodeId: string): { label: string; sublabel: string } {
  if (nodeId.startsWith("workspace:")) {
    return { label: nodeId.slice("workspace:".length), sublabel: "workspace" };
  }
  const atIndex = nodeId.lastIndexOf("@");
  if (atIndex > 0) {
    return { label: nodeId.slice(0, atIndex), sublabel: nodeId.slice(atIndex + 1) };
  }
  return { label: nodeId, sublabel: "" };
}

function nodeIdForRecord(record: RouteGraphRecord): string {
  if (record.shortestPaths.length > 0) {
    const path = record.shortestPaths[0] ?? [];
    for (let index = path.length - 1; index >= 1; index -= 1) {
      const nodeId = path[index];
      if (nodeId !== undefined && !nodeId.startsWith("workspace:")) {
        return nodeId;
      }
    }
  }
  const version = record.resolvedVersions[0];
  return version !== undefined ? `${record.packageName}@${version}` : `record:${record.index}`;
}

function recordNodeStatus(
  record: RouteGraphRecord,
  parts: { readonly label: string; readonly sublabel: string },
): UsageStatus | undefined {
  if (parts.label !== record.packageName) {
    return undefined;
  }
  if (record.resolvedVersions.length > 0 && !record.resolvedVersions.includes(parts.sublabel)) {
    return undefined;
  }
  return record.status;
}

/**
 * Assigns forward-only layers. Strongly connected components (dependency
 * cycles spanning workspaces) share one layer so every inter-component edge
 * still flows left-to-right; intra-component edges are curved separately.
 */
function computeGraphLayers(
  nodeIds: readonly string[],
  edges: readonly LayoutEdgePair[],
  initialLayers: ReadonlyMap<string, number>,
): Map<string, number> {
  const adjacency = new Map<string, string[]>();
  const reverse = new Map<string, string[]>();
  for (const id of nodeIds) {
    adjacency.set(id, []);
    reverse.set(id, []);
  }
  for (const edge of edges) {
    const targets = adjacency.get(edge.from);
    const sources = reverse.get(edge.to);
    if (targets === undefined || sources === undefined) {
      continue;
    }
    targets.push(edge.to);
    sources.push(edge.from);
  }
  for (const targets of adjacency.values()) {
    targets.sort(compareText);
  }
  for (const sources of reverse.values()) {
    sources.sort(compareText);
  }

  const visited = new Set<string>();
  const finishOrder: string[] = [];
  for (const start of nodeIds) {
    if (visited.has(start)) {
      continue;
    }
    const stack: { id: string; index: number }[] = [{ id: start, index: 0 }];
    visited.add(start);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (frame === undefined) {
        break;
      }
      const neighbors = adjacency.get(frame.id) ?? [];
      const next = neighbors[frame.index];
      if (next !== undefined) {
        frame.index += 1;
        if (!visited.has(next)) {
          visited.add(next);
          stack.push({ id: next, index: 0 });
        }
      } else {
        stack.pop();
        finishOrder.push(frame.id);
      }
    }
  }

  const componentOf = new Map<string, number>();
  let componentCount = 0;
  for (let index = finishOrder.length - 1; index >= 0; index -= 1) {
    const start = finishOrder[index];
    if (start === undefined || componentOf.has(start)) {
      continue;
    }
    const stack = [start];
    componentOf.set(start, componentCount);
    while (stack.length > 0) {
      const id = stack.pop();
      if (id === undefined) {
        continue;
      }
      for (const previous of reverse.get(id) ?? []) {
        if (!componentOf.has(previous)) {
          componentOf.set(previous, componentCount);
          stack.push(previous);
        }
      }
    }
    componentCount += 1;
  }

  const componentRank = new Array<number>(componentCount).fill(0);
  for (const id of nodeIds) {
    const component = componentOf.get(id);
    if (component === undefined) {
      continue;
    }
    const layer = initialLayers.get(id) ?? 0;
    const current = componentRank[component] ?? 0;
    if (layer > current) {
      componentRank[component] = layer;
    }
  }

  const componentEdgeMap = new Map<string, { from: number; to: number }>();
  for (const edge of edges) {
    const from = componentOf.get(edge.from);
    const to = componentOf.get(edge.to);
    if (from === undefined || to === undefined || from === to) {
      continue;
    }
    componentEdgeMap.set(`${from}\u0000${to}`, { from, to });
  }
  const componentEdges = [...componentEdgeMap.values()].sort(
    (left, right) => left.from - right.from || left.to - right.to,
  );
  for (let pass = 0; pass < componentCount; pass += 1) {
    let changed = false;
    for (const edge of componentEdges) {
      const fromRank = componentRank[edge.from] ?? 0;
      const toRank = componentRank[edge.to] ?? 0;
      if (toRank < fromRank + 1) {
        componentRank[edge.to] = fromRank + 1;
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }

  const layers = new Map<string, number>();
  for (const id of nodeIds) {
    const component = componentOf.get(id);
    layers.set(id, component === undefined ? 0 : (componentRank[component] ?? 0));
  }
  return layers;
}

function spreadPortOffset(index: number, count: number, nodeHeight: number): number {
  if (count <= 1) {
    return 0;
  }
  const usable = Math.min(nodeHeight - 12, (count - 1) * 4);
  return (index / (count - 1) - 0.5) * usable;
}

/**
 * Deterministic layered route graph derived from report paths. Every edge
 * moves from a lower layer to a higher layer (cycles are curved on the side),
 * rows are ordered with barycentric sweeps to reduce crossings, and edges get
 * separated ports so bundles stay readable.
 */
export function layoutRouteGraph(
  data: RouteGraphData,
  visibleRecordIndexes?: ReadonlySet<number>,
): RouteGraphLayout {
  const records = data.records.filter(
    (record) => visibleRecordIndexes === undefined || visibleRecordIndexes.has(record.index),
  );
  const nodes = new Map<string, DraftGraphNode>();
  const edgePairs = new Map<string, LayoutEdgePair>();

  const ensureWorkspace = (name: string, path = ""): string => {
    const id = `workspace:${name}`;
    if (!nodes.has(id)) {
      nodes.set(id, {
        id,
        label: name,
        sublabel: path.length > 0 ? path : "workspace",
        kind: "workspace",
        layer: 0,
      });
    }
    return id;
  };

  for (const workspace of data.workspaces) {
    ensureWorkspace(workspace.name, workspace.path);
  }

  const addEdge = (from: string, to: string): void => {
    if (from === to) {
      return;
    }
    edgePairs.set(`${from}\u0000${to}`, { from, to });
  };

  for (const record of records) {
    const workspaceId = ensureWorkspace(record.workspace);
    const fallbackNodeId = nodeIdForRecord(record);
    let connected = false;
    for (const pathNodes of record.shortestPaths) {
      if (pathNodes.length === 0) {
        continue;
      }
      const first = pathNodes[0] ?? "";
      const startId = first.startsWith("workspace:")
        ? ensureWorkspace(first.slice("workspace:".length))
        : workspaceId;
      let previous = startId;
      for (let index = 1; index < pathNodes.length; index += 1) {
        const rawNodeId = pathNodes[index];
        if (rawNodeId === undefined) {
          continue;
        }
        const isWorkspace = rawNodeId.startsWith("workspace:");
        const nodeId = isWorkspace
          ? ensureWorkspace(rawNodeId.slice("workspace:".length))
          : rawNodeId;
        const parts = splitPackageNodeId(rawNodeId);
        const status = isWorkspace ? undefined : recordNodeStatus(record, parts);
        const existing = nodes.get(nodeId);
        if (existing === undefined) {
          nodes.set(nodeId, {
            id: nodeId,
            label: parts.label,
            sublabel: parts.sublabel,
            kind: isWorkspace ? "workspace" : "package",
            layer: isWorkspace ? 0 : index,
            ...(status !== undefined ? { status } : {}),
            ...(status !== undefined ? { recordIndex: record.index } : {}),
          });
        } else {
          if (!isWorkspace) {
            existing.layer = Math.max(existing.layer, index);
          }
          if (existing.recordIndex === undefined && status !== undefined) {
            existing.status = status;
            existing.recordIndex = record.index;
          }
        }
        addEdge(previous, nodeId);
        previous = nodeId;
        connected = true;
      }
    }
    if (!connected) {
      const fallbackLayer = record.direct ? 1 : 2;
      const existing = nodes.get(fallbackNodeId);
      if (existing === undefined) {
        const parts = splitPackageNodeId(fallbackNodeId);
        nodes.set(fallbackNodeId, {
          id: fallbackNodeId,
          label: parts.label,
          sublabel: parts.sublabel,
          kind: "package",
          layer: fallbackLayer,
          status: record.status,
          recordIndex: record.index,
        });
      } else {
        existing.layer = Math.max(existing.layer, fallbackLayer);
        if (existing.recordIndex === undefined) {
          existing.status = record.status;
          existing.recordIndex = record.index;
        }
      }
      addEdge(workspaceId, fallbackNodeId);
    }
  }

  const nodeIds = [...nodes.keys()].sort(compareText);
  const initialLayers = new Map<string, number>();
  for (const id of nodeIds) {
    initialLayers.set(id, nodes.get(id)?.layer ?? 0);
  }
  const sortedEdgePairs = [...edgePairs.values()].sort(
    (left, right) => compareText(left.from, right.from) || compareText(left.to, right.to),
  );
  const layerByNode = computeGraphLayers(nodeIds, sortedEdgePairs, initialLayers);
  const usedLayers = [...new Set(layerByNode.values())].sort((left, right) => left - right);
  const columnByLayer = new Map<number, number>();
  usedLayers.forEach((layer, index) => {
    columnByLayer.set(layer, index);
  });

  const columnWidths: number[] = [];
  const columns: { index: number; x: number; width: number }[] = [];
  let cursor = COLUMN_START_X;
  usedLayers.forEach((_, columnIndex) => {
    const width = columnIndex === 0 ? WORKSPACE_COLUMN_WIDTH : PACKAGE_COLUMN_WIDTH;
    columnWidths.push(width);
    columns.push({ index: columnIndex, x: cursor, width });
    cursor += width + COLUMN_GAP;
  });
  const layoutWidth = Math.max(
    COLUMN_START_X * 2 + WORKSPACE_COLUMN_WIDTH,
    cursor - COLUMN_GAP + COLUMN_START_X,
  );

  const layerMembers = new Map<number, DraftGraphNode[]>();
  for (const column of columns) {
    layerMembers.set(column.index, []);
  }
  for (const id of nodeIds) {
    const node = nodes.get(id);
    if (node === undefined) {
      continue;
    }
    const columnIndex = columnByLayer.get(layerByNode.get(id) ?? 0) ?? 0;
    layerMembers.get(columnIndex)?.push(node);
  }
  for (const members of layerMembers.values()) {
    members.sort(
      (left, right) => compareText(left.label, right.label) || compareText(left.id, right.id),
    );
  }

  const nodeColumn = new Map<string, number>();
  for (const [columnIndex, members] of layerMembers) {
    for (const node of members) {
      nodeColumn.set(node.id, columnIndex);
    }
  }

  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  for (const id of nodeIds) {
    incoming.set(id, []);
    outgoing.set(id, []);
  }
  for (const edge of sortedEdgePairs) {
    const fromColumn = nodeColumn.get(edge.from);
    const toColumn = nodeColumn.get(edge.to);
    if (fromColumn === undefined || toColumn === undefined || fromColumn === toColumn) {
      continue;
    }
    outgoing.get(edge.from)?.push(edge.to);
    incoming.get(edge.to)?.push(edge.from);
  }

  const normalizedPosition = new Map<string, number>();
  const syncPositions = (columnIndex: number): void => {
    const members = layerMembers.get(columnIndex) ?? [];
    const count = Math.max(1, members.length);
    members.forEach((node, index) => {
      normalizedPosition.set(node.id, (index + 0.5) / count);
    });
  };
  for (const column of columns) {
    syncPositions(column.index);
  }

  const reorderColumn = (columnIndex: number, neighbors: ReadonlyMap<string, string[]>): void => {
    const members = layerMembers.get(columnIndex);
    if (members === undefined || members.length < 2) {
      return;
    }
    const scored = members.map((node, currentIndex) => {
      let total = 0;
      let count = 0;
      for (const neighborId of neighbors.get(node.id) ?? []) {
        const position = normalizedPosition.get(neighborId);
        if (position !== undefined) {
          total += position;
          count += 1;
        }
      }
      return {
        node,
        currentIndex,
        barycenter:
          count > 0
            ? total / count
            : (normalizedPosition.get(node.id) ?? (currentIndex + 0.5) / members.length),
      };
    });
    scored.sort((left, right) => {
      if (left.barycenter !== right.barycenter) {
        return left.barycenter - right.barycenter;
      }
      if (left.currentIndex !== right.currentIndex) {
        return left.currentIndex - right.currentIndex;
      }
      return compareText(left.node.id, right.node.id);
    });
    layerMembers.set(
      columnIndex,
      scored.map((entry) => entry.node),
    );
    syncPositions(columnIndex);
  };

  for (let sweep = 0; sweep < ORDER_SWEEPS; sweep += 1) {
    for (const column of columns.slice(1)) {
      reorderColumn(column.index, incoming);
    }
    for (const column of [...columns.slice(0, -1)].reverse()) {
      reorderColumn(column.index, outgoing);
    }
  }

  let maxRows = 0;
  for (const members of layerMembers.values()) {
    maxRows = Math.max(maxRows, members.length);
  }
  const placed = new Map<string, GraphNodeLayout>();
  for (const column of columns) {
    const members = layerMembers.get(column.index) ?? [];
    const offsetRows = Math.floor((maxRows - members.length) / 2);
    members.forEach((node, rowIndex) => {
      placed.set(node.id, {
        id: node.id,
        label: node.label,
        sublabel: node.sublabel,
        column: column.index,
        x: column.x,
        y: TOP + (offsetRows + rowIndex) * ROW_GAP,
        width: columnWidths[column.index] ?? PACKAGE_COLUMN_WIDTH,
        height: NODE_HEIGHT,
        kind: node.kind,
        ...(node.status !== undefined ? { status: node.status } : {}),
        ...(node.recordIndex !== undefined ? { recordIndex: node.recordIndex } : {}),
      });
    });
  }
  const sortedNodes = [...placed.values()].sort(
    (left, right) =>
      left.column - right.column || left.y - right.y || compareText(left.id, right.id),
  );

  const draftEdges: DraftGraphEdge[] = sortedEdgePairs.map((edge) => ({
    ...edge,
    id: `${edge.from}->${edge.to}`,
  }));
  const outgoingEdges = new Map<string, DraftGraphEdge[]>();
  const incomingEdges = new Map<string, DraftGraphEdge[]>();
  for (const edge of draftEdges) {
    outgoingEdges.set(edge.from, [...(outgoingEdges.get(edge.from) ?? []), edge]);
    incomingEdges.set(edge.to, [...(incomingEdges.get(edge.to) ?? []), edge]);
  }
  const fromPortY = new Map<string, number>();
  const toPortY = new Map<string, number>();
  for (const [nodeId, edges] of outgoingEdges) {
    const node = placed.get(nodeId);
    if (node === undefined) {
      continue;
    }
    edges.sort((left, right) => {
      const leftY = placed.get(left.to)?.y ?? 0;
      const rightY = placed.get(right.to)?.y ?? 0;
      return leftY - rightY || compareText(left.id, right.id);
    });
    edges.forEach((edge, index) => {
      fromPortY.set(
        edge.id,
        node.y + node.height / 2 + spreadPortOffset(index, edges.length, node.height),
      );
    });
  }
  for (const [nodeId, edges] of incomingEdges) {
    const node = placed.get(nodeId);
    if (node === undefined) {
      continue;
    }
    edges.sort((left, right) => {
      const leftY = placed.get(left.from)?.y ?? 0;
      const rightY = placed.get(right.from)?.y ?? 0;
      return leftY - rightY || compareText(left.id, right.id);
    });
    edges.forEach((edge, index) => {
      toPortY.set(
        edge.id,
        node.y + node.height / 2 + spreadPortOffset(index, edges.length, node.height),
      );
    });
  }

  const edges: GraphEdgeLayout[] = draftEdges.flatMap((edge) => {
    const fromNode = placed.get(edge.from);
    const toNode = placed.get(edge.to);
    if (fromNode === undefined || toNode === undefined) {
      return [];
    }
    const y1 = roundCoordinate(fromPortY.get(edge.id) ?? fromNode.y + fromNode.height / 2);
    const y2 = roundCoordinate(toPortY.get(edge.id) ?? toNode.y + toNode.height / 2);
    if (toNode.column > fromNode.column) {
      const x1 = roundCoordinate(fromNode.x + fromNode.width);
      const x2 = roundCoordinate(toNode.x);
      const control = roundCoordinate(Math.max(28, (x2 - x1) * 0.5));
      const path = `M ${x1} ${y1} C ${roundCoordinate(x1 + control)} ${y1}, ${roundCoordinate(x2 - control)} ${y2}, ${x2} ${y2}`;
      return [{ id: edge.id, from: edge.from, to: edge.to, path }];
    }
    const x1 = roundCoordinate(fromNode.x + fromNode.width);
    const x2 = roundCoordinate(toNode.x + toNode.width);
    const channel = roundCoordinate(Math.max(x1, x2) + SAME_LAYER_ARC);
    const path = `M ${x1} ${y1} C ${channel} ${y1}, ${channel} ${y2}, ${x2} ${y2}`;
    return [{ id: edge.id, from: edge.from, to: edge.to, path }];
  });

  const height = Math.max(360, TOP + maxRows * ROW_GAP + 48);
  return { width: layoutWidth, height, nodes: sortedNodes, edges, columns };
}

/** Visible SVG user-space rectangle for the interactive route graph canvas. */
export interface GraphViewport {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const GRAPH_MAX_ZOOM = 4;
export const GRAPH_MAX_ZOOM_OUT = 1.75;
export const GRAPH_MIN_FIT_SCALE = 0.6;
const GRAPH_PAN_FRACTION = 0.12;
const GRAPH_MIN_PAN_SLACK = 8;

export function fitGraphViewport(layoutWidth: number, layoutHeight: number): GraphViewport {
  return {
    x: 0,
    y: 0,
    width: Math.max(1, layoutWidth),
    height: Math.max(1, layoutHeight),
  };
}

/**
 * Picks the opening viewport: fit everything when labels stay readable,
 * otherwise fit the layout width and center vertically so routes are legible
 * immediately on large graphs (users can pan or press Fit to see the overview).
 */
export function initialGraphViewport(
  layoutWidth: number,
  layoutHeight: number,
  containerWidth: number,
  containerHeight: number,
): GraphViewport {
  const safeWidth = Math.max(1, layoutWidth);
  const safeHeight = Math.max(1, layoutHeight);
  if (
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return fitGraphViewport(safeWidth, safeHeight);
  }
  const scaleX = containerWidth / safeWidth;
  const scaleY = containerHeight / safeHeight;
  const fitScale = Math.min(scaleX, scaleY);
  if (fitScale >= GRAPH_MIN_FIT_SCALE) {
    return fitGraphViewport(safeWidth, safeHeight);
  }
  if (scaleX < scaleY) {
    // Width-limited overview: fit the height so labels stay legible, then pan sideways.
    const viewportWidth = safeHeight * (containerWidth / containerHeight);
    if (viewportWidth >= safeWidth) {
      return fitGraphViewport(safeWidth, safeHeight);
    }
    return {
      x: (safeWidth - viewportWidth) / 2,
      y: 0,
      width: viewportWidth,
      height: safeHeight,
    };
  }
  // Height-limited overview: fit the width and center vertically.
  const viewportHeight = safeWidth * (containerHeight / containerWidth);
  if (viewportHeight >= safeHeight) {
    return fitGraphViewport(safeWidth, safeHeight);
  }
  return {
    x: 0,
    y: (safeHeight - viewportHeight) / 2,
    width: safeWidth,
    height: viewportHeight,
  };
}

function clampViewportAxis(start: number, size: number, layoutSize: number): number {
  const safeLayout = Math.max(1, layoutSize);
  const slack = Math.max(GRAPH_MIN_PAN_SLACK, Math.min(size, safeLayout) * GRAPH_PAN_FRACTION);
  if (size >= safeLayout) {
    const centered = (safeLayout - size) / 2;
    return Math.min(Math.max(start, centered - slack), centered + slack);
  }
  return Math.min(Math.max(start, -slack), safeLayout - size + slack);
}

export function clampGraphViewport(
  viewport: GraphViewport,
  layoutWidth: number,
  layoutHeight: number,
): GraphViewport {
  return {
    x: clampViewportAxis(viewport.x, viewport.width, layoutWidth),
    y: clampViewportAxis(viewport.y, viewport.height, layoutHeight),
    width: viewport.width,
    height: viewport.height,
  };
}

export function panGraphViewport(
  viewport: GraphViewport,
  layoutWidth: number,
  layoutHeight: number,
  deltaX: number,
  deltaY: number,
): GraphViewport {
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
    return viewport;
  }
  return clampGraphViewport(
    { ...viewport, x: viewport.x + deltaX, y: viewport.y + deltaY },
    layoutWidth,
    layoutHeight,
  );
}

export function zoomGraphViewport(
  viewport: GraphViewport,
  layoutWidth: number,
  layoutHeight: number,
  anchorX: number,
  anchorY: number,
  factor: number,
): GraphViewport {
  if (!Number.isFinite(factor) || factor <= 0) {
    return viewport;
  }
  const safeWidth = Math.max(1, layoutWidth);
  const minWidth = safeWidth / GRAPH_MAX_ZOOM;
  const maxWidth = safeWidth * GRAPH_MAX_ZOOM_OUT;
  const nextWidth = Math.min(Math.max(viewport.width * factor, minWidth), maxWidth);
  const ratio = nextWidth / viewport.width;
  const nextHeight = viewport.height * ratio;
  return clampGraphViewport(
    {
      x: anchorX - (anchorX - viewport.x) * ratio,
      y: anchorY - (anchorY - viewport.y) * ratio,
      width: nextWidth,
      height: nextHeight,
    },
    safeWidth,
    layoutHeight,
  );
}

export function graphZoomPercent(viewport: GraphViewport, layoutWidth: number): number {
  return Math.max(1, Math.round((Math.max(1, layoutWidth) / Math.max(1, viewport.width)) * 100));
}
