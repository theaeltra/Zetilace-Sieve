import type {
  AdapterId,
  DependencyGraph,
  LockfileKind,
  PackageUsageRecord,
  SieveReport,
} from "@zetilace/sieve-graph";
import type { IntelImportResult, IntelStatus } from "@zetilace/sieve-intel";

import type {
  CommandCategory,
  CommandDefinition,
  CommandId,
  LocalizedText,
  UiLocale,
} from "./types.js";

/** Serializable API contracts shared by the local server and browser client. */

export type RunStatus = "running" | "completed" | "failed" | "cancelled";

export type RunStageStatus = "started" | "completed" | "failed";

export type RunLogLevel = "info" | "warn" | "error";

export interface RunStage {
  readonly id: string;
  readonly status: RunStageStatus;
}

export interface RunLogEntry {
  readonly seq: number;
  readonly level: RunLogLevel;
  readonly message: string;
  readonly stage?: string;
}

export interface RunError {
  readonly code: string;
  readonly message: string;
}

export interface RunSummary {
  readonly id: string;
  readonly sequence: number;
  readonly commandId: CommandId;
  readonly command: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly status: RunStatus;
  readonly createdAt: string;
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly durationMs?: number;
  readonly error?: RunError;
}

export interface ToolInfo {
  readonly name: "Zetilace Sieve";
  readonly version: string;
}

export interface RepositoryInfo {
  readonly rootName: string;
  readonly lockfile: LockfileKind;
  readonly adapters: readonly AdapterId[];
  readonly offline: boolean;
}

export interface TracePayload {
  readonly schemaVersion: "1.0.0";
  readonly tool: ToolInfo;
  readonly repository: RepositoryInfo;
  readonly packageName: string;
  readonly workspace?: string;
  readonly versions: readonly string[];
  readonly paths: readonly (readonly string[])[];
  readonly usages: readonly PackageUsageRecord[];
}

export interface UnusedPayload {
  readonly schemaVersion: "1.0.0";
  readonly tool: ToolInfo;
  readonly repository: RepositoryInfo;
  readonly includeDev: boolean;
  readonly findings: readonly PackageUsageRecord[];
}

export interface CyclesPayload {
  readonly schemaVersion: "1.0.0";
  readonly tool: ToolInfo;
  readonly repository: RepositoryInfo;
  readonly cycleCount: number;
  readonly cycles: readonly (readonly string[])[];
}

export interface IntelSyncPayload {
  readonly schemaVersion: "1.0.0";
  readonly tool: ToolInfo;
  readonly command: "intel sync";
  readonly result: IntelImportResult;
  readonly status: IntelStatus;
}

export interface IntelStatusPayload {
  readonly schemaVersion: "1.0.0";
  readonly tool: ToolInfo;
  readonly command: "intel status";
  readonly status: IntelStatus;
}

export interface ImpactSummary {
  readonly packageName: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly fromSymbolCount: number;
  readonly toSymbolCount: number;
  readonly changeCount: number;
  readonly impactedCallSiteCount: number;
  readonly impactedFiles: readonly string[];
  readonly scannedSourceFiles: number;
}

export type RunResultData =
  | { readonly commandId: "scan"; readonly report: SieveReport }
  | { readonly commandId: "trace"; readonly payload: TracePayload }
  | { readonly commandId: "unused"; readonly payload: UnusedPayload }
  | { readonly commandId: "cycles"; readonly payload: CyclesPayload }
  | { readonly commandId: "report"; readonly report: SieveReport }
  | { readonly commandId: "reach"; readonly report: SieveReport; readonly advisory?: string }
  | {
      readonly commandId: "impact";
      readonly report: SieveReport;
      readonly analysis: ImpactSummary;
    }
  | {
      readonly commandId: "intel-sync";
      readonly payload: IntelSyncPayload;
      readonly cachePath: string;
    }
  | {
      readonly commandId: "intel-status";
      readonly payload: IntelStatusPayload;
      readonly cachePath: string;
    };

export interface RunSnapshot {
  readonly run: RunSummary;
  readonly stages: readonly RunStage[];
  readonly logs: readonly RunLogEntry[];
}

export interface RunResultResponse {
  readonly run: RunSummary;
  readonly data: RunResultData;
}

export type RunEvent =
  | { readonly seq: number; readonly type: "run"; readonly run: RunSummary }
  | {
      readonly seq: number;
      readonly type: "stage";
      readonly runId: string;
      readonly stage: RunStage;
    }
  | {
      readonly seq: number;
      readonly type: "log";
      readonly runId: string;
      readonly entry: RunLogEntry;
    }
  | {
      readonly seq: number;
      readonly type: "complete";
      readonly runId: string;
      readonly run: RunSummary;
    }
  | {
      readonly seq: number;
      readonly type: "error";
      readonly runId: string;
      readonly run: RunSummary;
      readonly error: RunError;
    };

export interface ExportFormatInfo {
  readonly formats: readonly string[];
  readonly defaultFormat: string;
}

export interface CapabilitiesResponse {
  readonly app: {
    readonly name: "Zetilace Sieve";
    readonly version: string;
    readonly schemaVersion: "1.0.0";
    readonly tagline: string;
  };
  readonly repository: {
    readonly rootName: string;
    readonly rootDir: string;
    readonly lockfile: LockfileKind;
    readonly workspaceCount: number;
    readonly workspaceNames: readonly string[];
  };
  readonly server: {
    readonly host: "127.0.0.1";
    readonly port: number;
    readonly localOnly: true;
  };
  readonly locales: readonly UiLocale[];
  readonly categories: readonly CommandCategory[];
  readonly commands: readonly CommandDefinition[];
  readonly graphCommands: readonly CommandId[];
  readonly exportFormats: Readonly<Record<CommandId, ExportFormatInfo>>;
  readonly limits: readonly LocalizedText[];
}

export interface ApiErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly issues?: readonly { readonly key: string; readonly message: string }[];
  };
}

export interface RepositorySummary {
  readonly rootName: string;
  readonly lockfile: LockfileKind;
  readonly workspaceCount: number;
  readonly workspaceNames: readonly string[];
  readonly graph: DependencyGraph;
}
