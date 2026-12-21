import type { AdapterSelection } from "@zetilace/sieve-analyzer";
import {
  GraphInputError,
  type PackageUsageRecord,
  type ReachabilityProof,
  SCHEMA_VERSION,
  type SieveReport,
  tracePackage,
} from "@zetilace/sieve-graph";
import { analyzeImpact, ImpactInputError } from "@zetilace/sieve-impact";
import {
  getIntelStatus,
  IntelInputError,
  importOsvSnapshot,
  resolveIntelCacheDbPath,
} from "@zetilace/sieve-intel";
import type {
  CyclesPayload,
  ImpactSummary,
  IntelStatusPayload,
  IntelSyncPayload,
  RunError,
  RunLogLevel,
  RunResultData,
  TracePayload,
  UnusedPayload,
} from "../shared/api-types.js";
import type { CommandId } from "../shared/types.js";
import { CommandParamValidationError } from "../shared/validation.js";
import {
  errorMessage,
  PathSandboxError,
  RunCancelledError,
  RunInputError,
  UiInputError,
} from "./errors.js";
import { toRepoDisplayPath } from "./paths.js";
import type { NormalizedRunParams, PreparedRun } from "./prepare.js";
import type { ReportProgress } from "./report.js";
import { buildSieveReport, collectAdapters, repositoryInfo, toolInfo } from "./report.js";
import type { RunStore } from "./store.js";

export interface LaunchContext {
  readonly prepared: PreparedRun;
  readonly repoRoot: string;
  readonly toolVersion: string;
  readonly store: RunStore;
  readonly runId: string;
}

export interface RunErrorInfo {
  readonly code: string;
  readonly message: string;
}

/** Maps runner/library failures to stable API/SSE error codes. */
export function mapRunError(error: unknown): RunError {
  if (error instanceof RunCancelledError) {
    return { code: "RUN_CANCELLED", message: error.message };
  }
  if (error instanceof CommandParamValidationError) {
    const first = error.issues[0]?.message ?? error.message;
    return { code: "INVALID_PARAMS", message: `${error.message} (${first})` };
  }
  if (error instanceof PathSandboxError) {
    return { code: "PATH_OUTSIDE_REPOSITORY", message: error.message };
  }
  if (error instanceof RunInputError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof UiInputError) {
    return { code: "INPUT_ERROR", message: error.message };
  }
  if (error instanceof GraphInputError) {
    return { code: "GRAPH_INPUT_ERROR", message: error.message };
  }
  if (error instanceof ImpactInputError) {
    return { code: "IMPACT_INPUT_ERROR", message: error.message };
  }
  if (error instanceof IntelInputError) {
    return { code: "INTEL_INPUT_ERROR", message: error.message };
  }
  return { code: "INTERNAL_ERROR", message: errorMessage(error) };
}

function stringValue(params: NormalizedRunParams, key: string): string {
  const value = params[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new RunInputError(`Missing string parameter "${key}".`, "INVALID_PARAMS");
  }
  return value;
}

function optionalString(params: NormalizedRunParams, key: string): string | undefined {
  const value = params[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function booleanValue(params: NormalizedRunParams, key: string): boolean {
  const value = params[key];
  if (typeof value !== "boolean") {
    throw new RunInputError(`Missing boolean parameter "${key}".`, "INVALID_PARAMS");
  }
  return value;
}

function numberValue(params: NormalizedRunParams, key: string): number {
  const value = params[key];
  if (typeof value !== "number") {
    throw new RunInputError(`Missing numeric parameter "${key}".`, "INVALID_PARAMS");
  }
  return value;
}

function adapterValue(params: NormalizedRunParams): AdapterSelection {
  const value = optionalString(params, "adapter") ?? "auto";
  return value as AdapterSelection;
}

function withFilteredReachability(report: SieveReport, advisoryId: string): SieveReport {
  const proofs: ReachabilityProof[] = (report.reachability ?? []).filter(
    (proof) => proof.advisoryId === advisoryId,
  );
  const reachableCount = proofs.filter((proof) => proof.status === "REACHABLE").length;
  const unreachableCount = proofs.filter((proof) => proof.status === "UNREACHABLE").length;
  return {
    ...report,
    summary: {
      ...report.summary,
      reachableCount,
      unreachableCount,
    },
    reachability: proofs,
  };
}

function isDevOnlyUnused(record: PackageUsageRecord): boolean {
  return (
    record.status === "UNUSED" &&
    record.declaredSections.length > 0 &&
    record.declaredSections.every((section) => section === "devDependencies")
  );
}

function unusedFindingSelected(record: PackageUsageRecord, includeDev: boolean): boolean {
  if (
    record.status === "UNUSED" ||
    record.status === "PHANTOM" ||
    record.status === "INDETERMINATE"
  ) {
    if (!includeDev && isDevOnlyUnused(record)) {
      return false;
    }
    return true;
  }
  return false;
}

function createProgress(context: LaunchContext): {
  progress: ReportProgress;
  tracker: {
    start(stageId: string): void;
    complete(stageId: string): void;
    fail(stageId: string): void;
    log(level: RunLogLevel, message: string, stage?: string): void;
    ensureActive(): void;
  };
} {
  const { store, runId } = context;
  const ensureActive = (): void => {
    if (store.isCancelled(runId)) {
      throw new RunCancelledError();
    }
  };
  const tracker = {
    start(stageId: string): void {
      ensureActive();
      store.startStage(runId, stageId);
    },
    complete(stageId: string): void {
      ensureActive();
      store.completeStage(runId, stageId);
    },
    fail(stageId: string): void {
      store.failStage(runId, stageId);
    },
    log(level: RunLogLevel, message: string, stage?: string): void {
      store.log(runId, level, message, stage);
    },
    ensureActive,
  };
  const progress: ReportProgress = {
    onStageStart(stageId) {
      try {
        tracker.start(stageId);
      } catch {
        // Cancellation is surfaced at the next explicit ensureActive() check.
      }
    },
    onStageComplete(stageId) {
      if (!store.isCancelled(runId)) {
        store.completeStage(runId, stageId);
      }
    },
    onStageFail(stageId) {
      store.failStage(runId, stageId);
    },
    onLog(level, message, stage) {
      store.log(runId, level, message, stage);
    },
  };
  return { progress, tracker };
}

async function runStage<T>(
  tracker: ReturnType<typeof createProgress>["tracker"],
  stageId: string,
  task: () => T | Promise<T>,
): Promise<T> {
  tracker.start(stageId);
  try {
    const value = await task();
    tracker.ensureActive();
    tracker.complete(stageId);
    return value;
  } catch (error) {
    tracker.fail(stageId);
    throw error;
  }
}

async function executePrepared(context: LaunchContext): Promise<RunResultData> {
  const { prepared, repoRoot, toolVersion } = context;
  const { progress, tracker } = createProgress(context);
  const params = prepared.params;
  const paths = prepared.paths;

  switch (prepared.commandId) {
    case "scan": {
      const built = await buildSieveReport(paths.dir, {
        adapter: adapterValue(params),
        offline: booleanValue(params, "offline"),
        ...(paths.cacheDir !== undefined ? { cacheDir: paths.cacheDir } : {}),
        toolVersion,
        progress,
      });
      tracker.ensureActive();
      const summary = built.report.summary;
      tracker.log(
        "info",
        `Scan complete: ${summary.usedCount} used · ${summary.unusedCount} unused · ${summary.phantomCount} phantom · ${summary.indeterminateCount} indeterminate · ${summary.configOrPluginCount} config/plugin.`,
        "analyze",
      );
      if (built.report.diagnostics.length > 0) {
        tracker.log(
          "warn",
          `${built.report.diagnostics.length} diagnostic(s) recorded; inspect the report diagnostics panel.`,
          "analyze",
        );
      }
      return { commandId: "scan", report: built.report };
    }

    case "trace": {
      const built = await buildSieveReport(paths.dir, { toolVersion, progress });
      const pkg = stringValue(params, "pkg");
      const workspace = optionalString(params, "workspace");
      const traced = await runStage(tracker, "trace", () => {
        const traceOptions: Parameters<typeof tracePackage>[2] = {
          maxPaths: numberValue(params, "maxPaths"),
        };
        if (workspace !== undefined) {
          traceOptions.workspace = workspace;
        }
        return tracePackage(built.graph, pkg, traceOptions);
      });

      let workspaceName: string | undefined;
      if (workspace !== undefined) {
        const match = built.graph.workspaces.find(
          (candidate) => candidate.name === workspace || candidate.path === workspace,
        );
        if (match === undefined) {
          throw new RunInputError(`Unknown workspace: ${workspace}`, "UNKNOWN_WORKSPACE");
        }
        workspaceName = match.name;
      }

      const usages = built.analysis.usage.filter((record) => {
        if (record.packageName !== pkg) {
          return false;
        }
        if (workspaceName !== undefined && record.workspace !== workspaceName) {
          return false;
        }
        return true;
      });
      tracker.ensureActive();

      const payload: TracePayload = {
        schemaVersion: SCHEMA_VERSION,
        tool: toolInfo(toolVersion),
        repository: repositoryInfo(built.rootName, built.graph, collectAdapters(built.analysis)),
        packageName: pkg,
        ...(workspace !== undefined ? { workspace } : {}),
        versions: traced.versions,
        paths: traced.paths,
        usages,
      };
      tracker.log(
        "info",
        `Trace ${pkg}: ${traced.versions.length} version(s) · ${traced.paths.length} shortest path(s) · ${usages.length} direct usage record(s).`,
        "trace",
      );
      return { commandId: "trace", payload };
    }

    case "unused": {
      const built = await buildSieveReport(paths.dir, { toolVersion, progress });
      const includeDev = booleanValue(params, "includeDev");
      const findings = await runStage(tracker, "filter", () =>
        built.analysis.usage.filter((record) => unusedFindingSelected(record, includeDev)),
      );
      tracker.ensureActive();
      const payload: UnusedPayload = {
        schemaVersion: SCHEMA_VERSION,
        tool: toolInfo(toolVersion),
        repository: repositoryInfo(built.rootName, built.graph, collectAdapters(built.analysis)),
        includeDev,
        findings,
      };
      tracker.log(
        "info",
        `Findings: ${findings.length} (${findings.filter((record) => record.status === "UNUSED").length} unused · ${findings.filter((record) => record.status === "PHANTOM").length} phantom · ${findings.filter((record) => record.status === "INDETERMINATE").length} indeterminate) · dev-only ${includeDev ? "included" : "excluded"}.`,
        "filter",
      );
      return { commandId: "unused", payload };
    }

    case "cycles": {
      const built = await buildSieveReport(paths.dir, {
        adapter: adapterValue(params),
        offline: booleanValue(params, "offline"),
        toolVersion,
        progress,
      });
      const cycles = await runStage(tracker, "cycles", () => built.report.graph.cycles);
      tracker.ensureActive();
      const payload: CyclesPayload = {
        schemaVersion: SCHEMA_VERSION,
        tool: toolInfo(toolVersion),
        repository: built.report.repository,
        cycleCount: cycles.length,
        cycles,
      };
      tracker.log("info", `Cycle detection: ${cycles.length} cycle(s) found.`, "cycles");
      return { commandId: "cycles", payload };
    }

    case "report": {
      const built = await buildSieveReport(paths.dir, {
        adapter: adapterValue(params),
        offline: booleanValue(params, "offline"),
        ...(paths.cacheDir !== undefined ? { cacheDir: paths.cacheDir } : {}),
        toolVersion,
        progress,
      });
      tracker.ensureActive();
      const format = stringValue(params, "format");
      tracker.log("info", `Editorial report envelope ready for format "${format}".`, "analyze");
      return { commandId: "report", report: built.report };
    }

    case "reach": {
      if (paths.cacheDir === undefined) {
        throw new RunInputError("Missing cache directory for reach.", "INVALID_PARAMS");
      }
      const built = await buildSieveReport(paths.dir, {
        adapter: adapterValue(params),
        offline: booleanValue(params, "offline"),
        cacheDir: paths.cacheDir,
        toolVersion,
        progress,
      });
      const advisory = optionalString(params, "advisory");
      let report = built.report;
      if (advisory !== undefined) {
        report = await runStage(tracker, "filter", () =>
          withFilteredReachability(built.report, advisory),
        );
        tracker.log("info", `Advisory filter: ${advisory}.`, "filter");
      }
      tracker.ensureActive();
      tracker.log(
        "info",
        `Reachability: ${report.summary.reachableCount ?? 0} reachable · ${report.summary.unreachableCount ?? 0} unreachable · ${(report.reachability ?? []).length} proof(s).`,
      );
      return {
        commandId: "reach",
        report,
        ...(advisory !== undefined ? { advisory } : {}),
      };
    }

    case "impact": {
      const pkg = stringValue(params, "pkg");
      if (paths.impactFrom === undefined || paths.impactTo === undefined) {
        throw new RunInputError("Missing impact comparison paths.", "INVALID_PARAMS");
      }
      const result = await runStage(tracker, "impact", () =>
        analyzeImpact({
          packageName: pkg,
          from: paths.impactFrom ?? "",
          to: paths.impactTo ?? "",
          repoDir: paths.dir,
        }),
      );
      const built = await buildSieveReport(paths.dir, {
        adapter: adapterValue(params),
        offline: booleanValue(params, "offline"),
        toolVersion,
        progress,
      });
      tracker.ensureActive();
      const report: SieveReport = {
        ...built.report,
        summary: {
          ...built.report.summary,
          impactedCallSiteCount: result.impactedCallSiteCount,
        },
        impact: result.records,
      };
      const analysis: ImpactSummary = {
        packageName: result.packageName,
        fromVersion: result.fromVersion,
        toVersion: result.toVersion,
        fromSymbolCount: result.fromSymbolCount,
        toSymbolCount: result.toSymbolCount,
        changeCount: result.changes.length,
        impactedCallSiteCount: result.impactedCallSiteCount,
        impactedFiles: result.impactedFiles,
        scannedSourceFiles: result.scannedSourceFiles,
      };
      tracker.log(
        "info",
        `Impact ${result.packageName}: ${result.fromVersion} → ${result.toVersion} · ${result.changes.length} API change(s) · ${result.impactedCallSiteCount} impacted call site(s) across ${result.impactedFiles.length} file(s).`,
        "impact",
      );
      return { commandId: "impact", report, analysis };
    }

    case "intel-sync": {
      if (paths.snapshotFrom === undefined || paths.cacheDir === undefined) {
        throw new RunInputError("Missing intel sync paths.", "INVALID_PARAMS");
      }
      const cacheDbPath = resolveIntelCacheDbPath(paths.cacheDir);
      const cacheDisplay = toRepoDisplayPath(repoRoot, cacheDbPath);
      const result = await runStage(tracker, "import", () =>
        importOsvSnapshot(paths.snapshotFrom ?? "", cacheDbPath),
      );
      const status = await runStage(tracker, "status", () => getIntelStatus(cacheDbPath));
      tracker.ensureActive();
      const payload: IntelSyncPayload = {
        schemaVersion: SCHEMA_VERSION,
        tool: toolInfo(toolVersion),
        command: "intel sync",
        result,
        status,
      };
      tracker.log(
        "info",
        `Intel sync: ${result.filesScanned} file(s) scanned · ${result.advisoriesImported} advisor${result.advisoriesImported === 1 ? "y" : "ies"} imported · ${result.packageMetadataImported} metadata record(s).`,
        "import",
      );
      tracker.log(
        "info",
        `Cache ${cacheDisplay}: ${status.advisoryCount} advisories · ${status.affectedEntryCount} affected entries · ${status.packageMetadataCount} package metadata.`,
        "status",
      );
      return { commandId: "intel-sync", payload, cachePath: cacheDisplay };
    }

    case "intel-status": {
      if (paths.cacheDir === undefined) {
        throw new RunInputError("Missing intel cache directory.", "INVALID_PARAMS");
      }
      const cacheDbPath = resolveIntelCacheDbPath(paths.cacheDir);
      const cacheDisplay = toRepoDisplayPath(repoRoot, cacheDbPath);
      const status = await runStage(tracker, "status", () => getIntelStatus(cacheDbPath));
      tracker.ensureActive();
      const payload: IntelStatusPayload = {
        schemaVersion: SCHEMA_VERSION,
        tool: toolInfo(toolVersion),
        command: "intel status",
        status,
      };
      tracker.log(
        "info",
        status.initialized
          ? `Cache ${cacheDisplay} initialized (schema ${status.schemaVersion}) · ${status.advisoryCount} advisories · ${status.affectedEntryCount} affected entries · ${status.packageMetadataCount} package metadata.`
          : `Cache ${cacheDisplay} is not initialized.`,
        "status",
      );
      return { commandId: "intel-status", payload, cachePath: cacheDisplay };
    }
  }
}

/** Executes a prepared run, emitting real stage/log events and storing the result. */
export async function executeRun(context: LaunchContext): Promise<void> {
  const { store, runId } = context;
  try {
    const data = await executePrepared(context);
    if (store.isCancelled(runId)) {
      return;
    }
    store.completeRun(runId, data);
  } catch (error) {
    if (store.isCancelled(runId)) {
      return;
    }
    store.failRun(runId, mapRunError(error));
  }
}

/** Command ids whose completed result carries a full Route Graph report. */
export const GRAPH_COMMANDS: readonly CommandId[] = ["scan", "report", "reach", "impact"];
