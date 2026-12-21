import { describe, expect, it, vi } from "vitest";
import { RunStore } from "../src/server/store.js";
import type { RunEvent } from "../src/shared/api-types.js";

describe("in-memory RunStore", () => {
  it("tracks run lifecycle, stages, logs, and buffers events for replay", () => {
    const store = new RunStore();
    const snapshot = store.createRun({
      commandId: "scan",
      command: "zsieve scan .",
      params: { dir: "." },
    });
    expect(snapshot.run).toMatchObject({
      id: "run-1",
      sequence: 1,
      commandId: "scan",
      command: "zsieve scan .",
      status: "running",
    });
    expect(snapshot.stages).toEqual([]);
    expect(snapshot.logs).toEqual([]);

    const live: RunEvent[] = [];
    const unsubscribe = store.subscribe("run-1", (event) => live.push(event));
    expect(live.map((event) => event.type)).toEqual(["run"]);

    store.startStage("run-1", "graph");
    store.completeStage("run-1", "graph");
    store.startStage("run-1", "analyze");
    store.log("run-1", "info", "Graph built.", "graph");
    store.completeStage("run-1", "analyze");
    store.completeRun("run-1", { commandId: "report", report: { fake: true } as never });
    expect(live.map((event) => event.type)).toEqual([
      "run",
      "stage",
      "stage",
      "stage",
      "log",
      "stage",
      "complete",
    ]);

    const second = store.createRun({
      commandId: "cycles",
      command: "zsieve cycles",
      params: {},
    });
    expect(second.run.id).toBe("run-2");
    expect(second.run.sequence).toBe(2);
    expect(store.listRuns().map((run) => run.id)).toEqual(["run-1", "run-2"]);

    const result = store.getResult("run-1");
    expect(result?.run.status).toBe("completed");
    expect(result?.data).toEqual({ commandId: "report", report: { fake: true } });
    expect(store.getResult("run-2")).toBeUndefined();

    // Replay emits every buffered event synchronously and ends terminal streams.
    const replayed: RunEvent[] = [];
    const lateUnsubscribe = store.subscribe("run-1", (event) => replayed.push(event));
    expect(replayed).toEqual(live);
    lateUnsubscribe();
    unsubscribe();
  });

  it("fails and cancels runs with terminal error events and appended error logs", () => {
    const store = new RunStore();
    store.createRun({ commandId: "impact", command: "zsieve impact", params: {} });
    const failedEvents: RunEvent[] = [];
    store.subscribe("run-1", (event) => failedEvents.push(event));
    store.failRun("run-1", { code: "GRAPH_INPUT_ERROR", message: "bad graph" });

    const summary = store.getSummary("run-1");
    expect(summary?.status).toBe("failed");
    expect(summary?.error).toEqual({ code: "GRAPH_INPUT_ERROR", message: "bad graph" });
    expect(summary?.durationMs).toBeGreaterThanOrEqual(0);
    const snapshot = store.getSnapshot("run-1");
    expect(snapshot?.logs).toEqual([
      { seq: 1, level: "error", message: "GRAPH_INPUT_ERROR: bad graph", stage: "error" },
    ]);
    const terminal = failedEvents.at(-1);
    expect(terminal).toMatchObject({
      type: "error",
      runId: "run-1",
      error: { code: "GRAPH_INPUT_ERROR", message: "bad graph" },
    });
    expect(store.getResult("run-1")).toBeUndefined();
    // Terminal runs ignore further mutations.
    store.log("run-1", "info", "ignored");
    store.failRun("run-1", { code: "OTHER", message: "ignored" });
    expect(store.getSnapshot("run-1")?.logs).toHaveLength(1);
    expect(store.getSummary("run-1")?.error?.code).toBe("GRAPH_INPUT_ERROR");

    store.createRun({ commandId: "scan", command: "zsieve scan .", params: {} });
    const cancelled: RunEvent[] = [];
    store.subscribe("run-2", (event) => cancelled.push(event));
    store.cancelRun("run-2");
    expect(store.getSummary("run-2")?.status).toBe("cancelled");
    expect(store.getSummary("run-2")?.error?.code).toBe("RUN_CANCELLED");
    expect(cancelled.at(-1)?.type).toBe("error");
    expect(store.isCancelled("run-2")).toBe(true);
  });

  it("cancels every active run when the session closes", () => {
    const store = new RunStore();
    store.createRun({ commandId: "scan", command: "zsieve scan .", params: {} });
    store.createRun({ commandId: "cycles", command: "zsieve cycles", params: {} });
    store.createRun({ commandId: "unused", command: "zsieve unused", params: {} });
    store.completeRun("run-1", {
      commandId: "intel-status",
      payload: {} as never,
      cachePath: ".sieve/intel.sqlite",
    });
    store.cancelAll();
    expect(store.getSummary("run-1")?.status).toBe("completed");
    expect(store.getSummary("run-2")?.status).toBe("cancelled");
    expect(store.getSummary("run-3")?.status).toBe("cancelled");

    const listener = vi.fn();
    store.createRun({ commandId: "scan", command: "zsieve scan .", params: {} });
    const unsubscribe = store.subscribe("run-4", listener);
    store.cancelAll();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });
});
