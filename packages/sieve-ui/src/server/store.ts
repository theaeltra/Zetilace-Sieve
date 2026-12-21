import type {
  RunError,
  RunEvent,
  RunLogEntry,
  RunLogLevel,
  RunResultData,
  RunResultResponse,
  RunSnapshot,
  RunStage,
  RunStageStatus,
  RunSummary,
} from "../shared/api-types.js";
import type { CommandId } from "../shared/types.js";
import { RunCancelledError } from "./errors.js";

interface RunRecord {
  readonly id: string;
  readonly sequence: number;
  readonly commandId: CommandId;
  readonly command: string;
  readonly params: Readonly<Record<string, unknown>>;
  createdAt: string;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  status: RunSummary["status"];
  error?: RunError;
  stages: RunStage[];
  logs: RunLogEntry[];
  events: RunEvent[];
  listeners: Set<(event: RunEvent) => void>;
  result?: RunResultData;
  cancelled: boolean;
}

export interface CreateRunInput {
  readonly commandId: CommandId;
  readonly command: string;
  readonly params: Readonly<Record<string, unknown>>;
}

export type RunListener = (event: RunEvent) => void;

function toSummary(record: RunRecord): RunSummary {
  return {
    id: record.id,
    sequence: record.sequence,
    commandId: record.commandId,
    command: record.command,
    params: record.params,
    status: record.status,
    createdAt: record.createdAt,
    startedAt: record.startedAt,
    ...(record.endedAt !== undefined ? { endedAt: record.endedAt } : {}),
    ...(record.durationMs !== undefined ? { durationMs: record.durationMs } : {}),
    ...(record.error !== undefined ? { error: record.error } : {}),
  };
}

/**
 * In-memory run session store for a single local dashboard session. Runs and
 * events never leave process memory; nothing is written to disk here.
 */
export class RunStore {
  private readonly records = new Map<string, RunRecord>();
  private nextSequence = 1;

  createRun(input: CreateRunInput): RunSnapshot {
    const sequence = this.nextSequence;
    this.nextSequence += 1;
    const timestamp = new Date().toISOString();
    const record: RunRecord = {
      id: `run-${sequence}`,
      sequence,
      commandId: input.commandId,
      command: input.command,
      params: input.params,
      createdAt: timestamp,
      startedAt: timestamp,
      status: "running",
      stages: [],
      logs: [],
      events: [],
      listeners: new Set(),
      cancelled: false,
    };
    this.records.set(record.id, record);
    this.emit(record, { seq: record.events.length + 1, type: "run", run: toSummary(record) });
    return this.snapshot(record);
  }

  private emit(record: RunRecord, event: RunEvent): void {
    record.events.push(event);
    for (const listener of [...record.listeners]) {
      listener(event);
    }
  }

  private snapshot(record: RunRecord): RunSnapshot {
    return {
      run: toSummary(record),
      stages: record.stages.map((stage) => ({ ...stage })),
      logs: record.logs.map((entry) => ({ ...entry })),
    };
  }

  private requireRecord(runId: string): RunRecord {
    const record = this.records.get(runId);
    if (record === undefined) {
      throw new RunNotFoundError(runId);
    }
    return record;
  }

  hasRun(runId: string): boolean {
    return this.records.has(runId);
  }

  getSnapshot(runId: string): RunSnapshot | undefined {
    const record = this.records.get(runId);
    return record === undefined ? undefined : this.snapshot(record);
  }

  getResult(runId: string): RunResultResponse | undefined {
    const record = this.records.get(runId);
    if (record === undefined) {
      return undefined;
    }
    if (record.status !== "completed" || record.result === undefined) {
      return undefined;
    }
    return { run: toSummary(record), data: record.result };
  }

  getSummary(runId: string): RunSummary | undefined {
    const record = this.records.get(runId);
    return record === undefined ? undefined : toSummary(record);
  }

  listRuns(): RunSummary[] {
    return [...this.records.values()]
      .sort((left, right) => left.sequence - right.sequence)
      .map((record) => toSummary(record));
  }

  isCancelled(runId: string): boolean {
    const record = this.records.get(runId);
    return record === undefined || record.cancelled || record.status === "cancelled";
  }

  startStage(runId: string, stageId: string): void {
    this.updateStage(runId, stageId, "started");
  }

  completeStage(runId: string, stageId: string): void {
    this.updateStage(runId, stageId, "completed");
  }

  failStage(runId: string, stageId: string): void {
    this.updateStage(runId, stageId, "failed");
  }

  private updateStage(runId: string, stageId: string, status: RunStageStatus): void {
    const record = this.requireRecord(runId);
    if (record.status !== "running") {
      return;
    }
    const existingIndex = record.stages.findIndex((stage) => stage.id === stageId);
    if (existingIndex === -1) {
      record.stages.push({ id: stageId, status });
    } else {
      record.stages[existingIndex] = { id: stageId, status };
    }
    const stage: RunStage = { id: stageId, status };
    this.emit(record, {
      seq: record.events.length + 1,
      type: "stage",
      runId,
      stage,
    });
  }

  log(runId: string, level: RunLogLevel, message: string, stage?: string): void {
    const record = this.requireRecord(runId);
    if (record.status !== "running") {
      return;
    }
    const entry: RunLogEntry = {
      seq: record.logs.length + 1,
      level,
      message,
      ...(stage !== undefined ? { stage } : {}),
    };
    record.logs.push(entry);
    this.emit(record, {
      seq: record.events.length + 1,
      type: "log",
      runId,
      entry,
    });
  }

  private finish(
    record: RunRecord,
    status: "completed" | "failed" | "cancelled",
    error?: RunError,
  ): void {
    if (record.status !== "running") {
      return;
    }
    const ended = Date.now();
    const started = Date.parse(record.startedAt);
    record.status = status;
    record.endedAt = new Date(ended).toISOString();
    record.durationMs = Math.max(0, ended - (Number.isNaN(started) ? ended : started));
    if (error !== undefined) {
      record.error = error;
    }
    const summary = toSummary(record);
    if (status === "completed") {
      this.emit(record, {
        seq: record.events.length + 1,
        type: "complete",
        runId: record.id,
        run: summary,
      });
    } else {
      this.emit(record, {
        seq: record.events.length + 1,
        type: "error",
        runId: record.id,
        run: summary,
        error: error ?? { code: "RUN_FAILED", message: "Run failed." },
      });
    }
    record.listeners.clear();
  }

  completeRun(runId: string, result: RunResultData): void {
    const record = this.requireRecord(runId);
    if (record.status !== "running" || record.cancelled) {
      return;
    }
    record.result = result;
    this.finish(record, "completed");
  }

  failRun(runId: string, error: RunError): void {
    const record = this.requireRecord(runId);
    if (record.status !== "running" || record.cancelled) {
      return;
    }
    this.log(runId, "error", `${error.code}: ${error.message}`, "error");
    this.finish(record, "failed", error);
  }

  cancelRun(runId: string): void {
    const record = this.records.get(runId);
    if (record === undefined || record.status !== "running") {
      return;
    }
    record.cancelled = true;
    this.finish(record, "cancelled", {
      code: "RUN_CANCELLED",
      message: "Run cancelled because the local UI session closed.",
    });
  }

  cancelAll(): void {
    for (const record of this.records.values()) {
      this.cancelRun(record.id);
    }
  }

  /**
   * Replays buffered events synchronously, then attaches the listener for live
   * events. Terminal runs return a no-op unsubscribe because the stream ends.
   */
  subscribe(runId: string, listener: RunListener): () => void {
    const record = this.requireRecord(runId);
    for (const event of record.events) {
      listener(event);
    }
    if (record.status !== "running") {
      return () => {};
    }
    record.listeners.add(listener);
    return () => {
      record.listeners.delete(listener);
    };
  }
}

export class RunNotFoundError extends Error {
  readonly runId: string;

  constructor(runId: string) {
    super(`Run not found: ${runId}`);
    this.name = "RunNotFoundError";
    this.runId = runId;
  }
}

export function isRunCancelledError(error: unknown): boolean {
  return (
    error instanceof RunCancelledError ||
    (error instanceof Error && error.name === "RunCancelledError")
  );
}
