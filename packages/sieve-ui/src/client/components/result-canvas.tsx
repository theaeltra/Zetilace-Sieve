import type { UsageStatus } from "@zetilace/sieve-graph";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type {
  CapabilitiesResponse,
  RunLogEntry,
  RunResultData,
  RunStage,
  RunSummary,
} from "../../shared/api-types.js";
import type { UiTextKey } from "../../shared/i18n.js";
import { downloadExport } from "../api.js";
import {
  collectKpis,
  collectRows,
  computeDelta,
  deltaLabelKey,
  filterRows,
  formatClock,
  formatDuration,
  graphDataOf,
  hasUsageRows,
  type KpiCard,
  STATUS_ORDER,
  statusCounts,
} from "../lib.js";
import { useUi } from "../ui-context.js";
import { RouteGraphView } from "./route-graph.js";

interface ResultCanvasProps {
  readonly capabilities: CapabilitiesResponse;
  readonly result: RunResultData | null;
  readonly runSummary: RunSummary | null;
  readonly stages: readonly RunStage[];
  readonly logs: readonly RunLogEntry[];
  readonly loading: boolean;
  readonly runError: string | null;
  readonly previousResult: RunResultData | null;
  readonly selectedRowIndex: number | null;
  readonly onSelectRow: (index: number | null) => void;
}

function statusLabelKey(status: UsageStatus): UiTextKey {
  switch (status) {
    case "USED":
      return "status.used";
    case "UNUSED":
      return "status.unused";
    case "PHANTOM":
      return "status.phantom";
    case "CONFIG_OR_PLUGIN":
      return "status.configOrPlugin";
    case "INTERNAL_WORKSPACE":
      return "status.internalWorkspace";
    case "INDETERMINATE":
      return "status.indeterminate";
  }
}

function cardStatus(card: KpiCard): UsageStatus | undefined {
  if (card.filterStatus !== undefined) {
    return card.filterStatus;
  }
  if (card.key === "status-USED") {
    return "USED";
  }
  if (card.key === "status-UNUSED") {
    return "UNUSED";
  }
  if (card.key === "status-PHANTOM") {
    return "PHANTOM";
  }
  if (card.key === "status-CONFIG_OR_PLUGIN") {
    return "CONFIG_OR_PLUGIN";
  }
  if (card.key === "status-INTERNAL_WORKSPACE") {
    return "INTERNAL_WORKSPACE";
  }
  if (card.key === "status-INDETERMINATE") {
    return "INDETERMINATE";
  }
  return undefined;
}

export function ResultCanvas({
  capabilities,
  result,
  runSummary,
  stages,
  logs,
  loading,
  runError,
  previousResult,
  selectedRowIndex,
  onSelectRow,
}: ResultCanvasProps) {
  const { t } = useUi();
  const [statusFilter, setStatusFilter] = useState<UsageStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"table" | "graph">("table");
  const [exportFormat, setExportFormat] = useState("html");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const resultKey = `${runSummary?.id ?? "none"}:${result?.commandId ?? "none"}`;

  useEffect(() => {
    setStatusFilter("all");
    setSearch("");
    setViewMode("table");
    setExportError(null);
    onSelectRow(null);
  }, [resultKey]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target !== null) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          return;
        }
      }
      if (searchRef.current !== null) {
        event.preventDefault();
        searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const rows = useMemo(() => (result === null ? [] : collectRows(result)), [result]);
  const filteredRows = useMemo(
    () => filterRows(rows, statusFilter, search),
    [rows, statusFilter, search],
  );
  const kpis = useMemo(() => (result === null ? [] : collectKpis(result, rows)), [result, rows]);
  const counts = useMemo(() => statusCounts(rows), [rows]);
  const usageRows = hasUsageRows(rows);
  const graphData = useMemo(() => graphDataOf(result), [result]);
  const graphAvailable = graphData !== undefined;
  const activeView = graphAvailable && viewMode === "graph" ? "graph" : "table";
  const visibleRecordIndexes = useMemo(() => {
    const set = new Set<number>();
    for (const row of filteredRows) {
      if (row.recordIndex !== undefined) {
        set.add(row.recordIndex);
      }
    }
    return set;
  }, [filteredRows]);
  const selectedRow = selectedRowIndex === null ? undefined : rows[selectedRowIndex];
  const selectedFilter: UsageStatus | "all" | undefined =
    statusFilter !== "all" ? statusFilter : undefined;
  const selectedRecordIndex = selectedRow?.recordIndex ?? null;

  const delta = useMemo(() => {
    if (
      result === null ||
      previousResult === null ||
      result.commandId !== previousResult.commandId
    ) {
      return [];
    }
    return computeDelta(result, previousResult);
  }, [result, previousResult]);

  useEffect(() => {
    if (result === null) {
      return;
    }
    const info = capabilities.exportFormats[result.commandId];
    setExportFormat(info?.defaultFormat ?? "html");
    setExportError(null);
  }, [result, capabilities]);

  const exportInfo = result === null ? undefined : capabilities.exportFormats[result.commandId];

  const handleExport = async (): Promise<void> => {
    if (runSummary === null || result === null) {
      return;
    }
    setExporting(true);
    setExportError(null);
    try {
      await downloadExport(runSummary.id, exportFormat);
    } catch {
      setExportError(t("error.exportFailed"));
    } finally {
      setExporting(false);
    }
  };

  const selectStatus = (status: UsageStatus | "all"): void => {
    setStatusFilter(status);
  };

  const selectRecord = (recordIndex: number): void => {
    const rowIndex = rows.findIndex((row) => row.recordIndex === recordIndex);
    if (rowIndex !== -1) {
      onSelectRow(rowIndex);
    }
  };

  const running = runSummary?.status === "running";

  return (
    <main class="result-canvas" id="result-canvas" tabIndex={-1}>
      <div class="canvas-head">
        <div class="canvas-title-wrap">
          <h1 class="canvas-title">{t("result.title")}</h1>
          {runSummary !== null ? (
            <div class="run-meta">
              <span class={`status-badge status-${runSummary.status}`}>{runSummary.status}</span>
              <code class="run-command">{runSummary.command}</code>
              <span class="run-meta-item">#{runSummary.sequence}</span>
              <span class="run-meta-item">{formatClock(runSummary.createdAt)}</span>
              <span class="run-meta-item">
                {t("console.duration")}: {formatDuration(runSummary.durationMs)}
              </span>
            </div>
          ) : null}
        </div>
        {result !== null && exportInfo !== undefined && runSummary !== null ? (
          <div class="export-controls">
            <label class="export-label" for="export-format">
              {t("result.exportFormat")}
            </label>
            <select
              id="export-format"
              value={exportFormat}
              onChange={(event) => setExportFormat(event.currentTarget.value)}
            >
              {exportInfo.formats.map((format) => (
                <option value={format} key={format}>
                  {format.toUpperCase()}
                </option>
              ))}
            </select>
            <button
              type="button"
              class="button button-quiet"
              disabled={exporting}
              onClick={() => void handleExport()}
            >
              {exporting ? t("result.exporting") : t("result.export")}
            </button>
          </div>
        ) : null}
      </div>

      {exportError !== null ? <p class="inline-error">{exportError}</p> : null}

      {runError !== null && result === null ? (
        <div class="state-panel state-error" role="alert">
          <h2>{t("result.error")}</h2>
          <p class="error-code">{runError}</p>
          {logs.filter((entry) => entry.level === "error").length > 0 ? (
            <pre class="error-log">
              {logs
                .filter((entry) => entry.level === "error")
                .map((entry) => entry.message)
                .join("\n")}
            </pre>
          ) : null}
        </div>
      ) : null}

      {result === null && runError === null && (loading || running) ? (
        <div class="state-panel state-loading" aria-live="polite">
          <span class="spinner" aria-hidden="true" />
          <h2>{t("result.loading")}</h2>
          {stages.length > 0 ? (
            <ul class="stage-inline-list">
              {stages.map((stage) => (
                <li key={stage.id} class={`stage-inline stage-${stage.status}`}>
                  <span>{stage.id}</span>
                  <span>{stage.status}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {result === null && runError === null && !loading && !running ? (
        <div class="state-panel state-empty">
          <h2>{t("result.empty")}</h2>
          <p>{t("parameters.note")}</p>
        </div>
      ) : null}

      {result !== null ? (
        <div class="result-content">
          {delta.length > 0 ? (
            <section class="delta-panel" aria-label={t("result.delta.title")}>
              <h2 class="section-title">{t("result.delta.title")}</h2>
              <div class="delta-grid">
                {delta.map((item) => {
                  const key = deltaLabelKey(item);
                  const arrow = item.delta > 0 ? "▲" : item.delta < 0 ? "▼" : "■";
                  const trend =
                    item.delta > 0
                      ? "delta-increase"
                      : item.delta < 0
                        ? "delta-decrease"
                        : "delta-flat";
                  return (
                    <div class={`delta-item ${trend}`} key={item.key}>
                      <span class="delta-label">{t(key)}</span>
                      <span class="delta-value">
                        {item.previous} → {item.current}
                      </span>
                      <span class="delta-change">
                        {arrow} {item.delta > 0 ? `+${item.delta}` : String(item.delta)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {kpis.length > 0 ? (
            <section class="kpi-grid" aria-label="Key indicators">
              {kpis.map((card) => {
                const status = cardStatus(card);
                const isAllCard = card.key === "status-all";
                const clickable = status !== undefined || isAllCard;
                const active = isAllCard
                  ? selectedFilter === undefined
                  : status !== undefined && statusFilter === status;
                const label =
                  card.labelKey !== undefined
                    ? t(card.labelKey)
                    : status !== undefined
                      ? t(statusLabelKey(status))
                      : (card.label ?? card.key);
                const content = (
                  <>
                    <span class="kpi-label">{label}</span>
                    <span class="kpi-value">{card.value}</span>
                  </>
                );
                return clickable ? (
                  <button
                    type="button"
                    key={card.key}
                    class={`kpi-card kpi-clickable${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => {
                      if (isAllCard) {
                        selectStatus("all");
                      } else if (status !== undefined) {
                        selectStatus(active ? "all" : status);
                      }
                    }}
                  >
                    {content}
                  </button>
                ) : (
                  <div class="kpi-card" key={card.key}>
                    {content}
                  </div>
                );
              })}
            </section>
          ) : null}

          <section class="result-toolbar" aria-label={t("result.filter.label")}>
            <fieldset class="segmented" aria-label={t("result.view.a11y")}>
              <button
                type="button"
                class={`segment${activeView === "table" ? " is-active" : ""}`}
                aria-pressed={activeView === "table"}
                onClick={() => setViewMode("table")}
              >
                {t("result.view.table")}
              </button>
              <button
                type="button"
                class={`segment${activeView === "graph" ? " is-active" : ""}`}
                aria-pressed={activeView === "graph"}
                disabled={!graphAvailable}
                title={graphAvailable ? t("result.view.graph") : t("result.graph.unavailable")}
                onClick={() => setViewMode("graph")}
              >
                {t("result.view.graph")}
              </button>
            </fieldset>

            <div class="search-field">
              <label class="sr-only" for="result-search">
                {t("result.search.label")}
              </label>
              <input
                id="result-search"
                ref={searchRef}
                type="search"
                value={search}
                placeholder={t("result.search.placeholder")}
                autoComplete="off"
                spellcheck={false}
                onInput={(event) => setSearch(event.currentTarget.value)}
              />
              <kbd class="search-kbd">/</kbd>
            </div>

            <span class="result-count" aria-live="polite">
              {t("result.count", { shown: filteredRows.length, total: rows.length })}
            </span>
          </section>

          {!graphAvailable ? (
            <p class="graph-unavailable-note">{t("result.graph.unavailable")}</p>
          ) : null}

          {usageRows ? (
            <fieldset class="chip-row" aria-label={t("result.filter.label")}>
              <button
                type="button"
                class={`filter-chip${statusFilter === "all" ? " is-active" : ""}`}
                aria-pressed={statusFilter === "all"}
                onClick={() => selectStatus("all")}
              >
                {t("result.status.all")}
                <span class="chip-count">{counts.all}</span>
              </button>
              {STATUS_ORDER.map((status) => (
                <button
                  type="button"
                  key={status}
                  class={`filter-chip status-chip-${status.toLowerCase()}${
                    statusFilter === status ? " is-active" : ""
                  }`}
                  aria-pressed={statusFilter === status}
                  onClick={() => selectStatus(status)}
                >
                  <span>{t(statusLabelKey(status))}</span>
                  <span class="chip-enum">{status}</span>
                  <span class="chip-count">{counts.counts[status]}</span>
                </button>
              ))}
            </fieldset>
          ) : null}

          {filteredRows.length === 0 ? (
            <div class="state-panel state-empty">
              <h2>{t("result.empty.noMatch")}</h2>
            </div>
          ) : activeView === "graph" && graphData !== undefined ? (
            <RouteGraphView
              data={graphData}
              visibleRecordIndexes={visibleRecordIndexes}
              selectedRecordIndex={selectedRecordIndex}
              onSelectRecord={selectRecord}
            />
          ) : (
            <div class="table-wrap">
              <table class="result-table">
                <thead>
                  <tr>
                    <th scope="col">{t("result.table.name")}</th>
                    <th scope="col">{t("result.table.workspace")}</th>
                    <th scope="col">{t("result.table.status")}</th>
                    <th scope="col">{t("result.table.details")}</th>
                    <th scope="col">{t("result.table.location")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => {
                    const index = rows.indexOf(row);
                    const selected = selectedRowIndex === index;
                    return (
                      <tr
                        key={row.id}
                        class={`result-row${selected ? " is-selected" : ""}`}
                        tabIndex={0}
                        aria-selected={selected}
                        onClick={() => onSelectRow(index)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            onSelectRow(index);
                          }
                        }}
                      >
                        <td>
                          <span class="row-title">{row.title}</span>
                          <span class="row-kind">{row.kind}</span>
                        </td>
                        <td>{row.workspace.length > 0 ? row.workspace : "—"}</td>
                        <td>
                          {row.status !== undefined ? (
                            <span class={`status-badge status-chip-${row.status.toLowerCase()}`}>
                              {row.status}
                            </span>
                          ) : (
                            <span class="muted">—</span>
                          )}
                        </td>
                        <td>{row.details}</td>
                        <td class="mono-cell">{row.location}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </main>
  );
}
