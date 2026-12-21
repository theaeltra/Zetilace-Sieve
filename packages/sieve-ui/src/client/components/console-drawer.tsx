import { useMemo } from "preact/hooks";

import type { RunLogEntry, RunStage, RunSummary } from "../../shared/api-types.js";
import { formatDuration } from "../lib.js";
import { useUi } from "../ui-context.js";

interface ConsoleDrawerProps {
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly run: RunSummary | null;
  readonly stages: readonly RunStage[];
  readonly logs: readonly RunLogEntry[];
  readonly clearedLogSeq: number;
  readonly onClear: () => void;
}

export function ConsoleDrawer({
  open,
  onToggle,
  run,
  stages,
  logs,
  clearedLogSeq,
  onClear,
}: ConsoleDrawerProps) {
  const { t } = useUi();
  const visibleLogs = useMemo(
    () => logs.filter((entry) => entry.seq > clearedLogSeq),
    [logs, clearedLogSeq],
  );

  const status = run?.status ?? "idle";
  const statusKey =
    status === "running"
      ? "console.status.running"
      : status === "completed"
        ? "console.status.completed"
        : status === "failed" || status === "cancelled"
          ? "console.status.failed"
          : "console.status.idle";

  return (
    <section class={`console-drawer${open ? " is-open" : ""}`} aria-label={t("console.title")}>
      <header class="console-bar">
        <button
          type="button"
          class="console-toggle"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={open ? t("console.collapse") : t("console.expand")}
        >
          <span class="console-chevron" aria-hidden="true">
            {open ? "▾" : "▸"}
          </span>
          <span class="console-title">{t("console.title")}</span>
        </button>
        <div class="console-meta">
          <span class={`status-badge status-${status}`}>{t(statusKey)}</span>
          {run !== null ? <code class="console-run">{run.id}</code> : null}
          <span>
            {t("console.duration")}: {formatDuration(run?.durationMs)}
          </span>
        </div>
        <button type="button" class="button button-quiet console-clear" onClick={onClear}>
          {t("console.clear")}
        </button>
      </header>

      {open ? (
        <div class="console-body">
          <div class="console-columns">
            <div class="console-pane">
              <h3>{t("console.stages")}</h3>
              {stages.length === 0 ? (
                <p class="muted">{t("console.empty")}</p>
              ) : (
                <ol class="stage-list">
                  {stages.map((stage) => (
                    <li key={stage.id} class={`stage-item stage-${stage.status}`}>
                      <span class="stage-dot" aria-hidden="true" />
                      <span class="stage-id">{stage.id}</span>
                      <span class="stage-status">{stage.status}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div class="console-pane console-log-pane">
              <h3>{t("console.log")}</h3>
              {run?.error !== undefined ? (
                <div class="console-error" role="alert">
                  <strong>{t("console.error")}</strong>
                  <span>
                    {run.error.code}: {run.error.message}
                  </span>
                </div>
              ) : null}
              {visibleLogs.length === 0 ? (
                <p class="muted">{t("console.empty")}</p>
              ) : (
                <ul class="log-list">
                  {visibleLogs.map((entry) => (
                    <li key={entry.seq} class={`log-line log-${entry.level}`}>
                      <span class="log-seq">{String(entry.seq).padStart(2, "0")}</span>
                      <span class="log-level">{entry.level}</span>
                      {entry.stage !== undefined ? (
                        <span class="log-stage">{entry.stage}</span>
                      ) : null}
                      <span class="log-message">{entry.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
