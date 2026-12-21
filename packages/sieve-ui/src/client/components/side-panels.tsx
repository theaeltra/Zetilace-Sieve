import { useEffect } from "preact/hooks";

import type { CapabilitiesResponse, RunResultData, RunSummary } from "../../shared/api-types.js";
import type { UiLocale } from "../../shared/types.js";
import { formatClock, formatDuration, type ResultRow } from "../lib.js";
import { useUi } from "../ui-context.js";

interface HistoryPanelProps {
  readonly runs: readonly RunSummary[];
  readonly selectedRunId: string | null;
  readonly onSelect: (run: RunSummary) => void;
  readonly onClose: () => void;
}

export function HistoryPanel({ runs, selectedRunId, onSelect, onClose }: HistoryPanelProps) {
  const { t } = useUi();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const ordered = [...runs].sort((left, right) => right.sequence - left.sequence);

  return (
    <>
      <div class="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside class="inspector-drawer side-panel" aria-label={t("history.title")}>
        <header class="drawer-head">
          <div>
            <span class="drawer-eyebrow">{t("nav.history")}</span>
            <h2 class="drawer-title">{t("history.title")}</h2>
            <p class="drawer-sub">{t("history.count", { count: runs.length })}</p>
          </div>
          <button
            type="button"
            class="icon-button"
            onClick={onClose}
            aria-label={t("inspector.close")}
          >
            ×
          </button>
        </header>
        <div class="drawer-body">
          {ordered.length === 0 ? (
            <p class="muted">{t("history.empty")}</p>
          ) : (
            <ul class="history-list">
              {ordered.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    class={`history-item${run.id === selectedRunId ? " is-active" : ""}`}
                    onClick={() => onSelect(run)}
                  >
                    <span class="history-top">
                      <strong>{t("history.sequence", { sequence: run.sequence })}</strong>
                      <span class={`status-badge status-${run.status}`}>{run.status}</span>
                    </span>
                    <code class="history-command">{run.command}</code>
                    <span class="history-meta">
                      <span>{formatClock(run.createdAt)}</span>
                      <span>{formatDuration(run.durationMs)}</span>
                    </span>
                    {run.error !== undefined ? (
                      <span class="history-error">
                        {run.error.code}: {run.error.message}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}

function diagnosticsOf(result: RunResultData | null): readonly {
  readonly code: string;
  readonly message: string;
  readonly severity?: string;
  readonly file?: string;
  readonly line?: number;
}[] {
  if (result === null) {
    return [];
  }
  switch (result.commandId) {
    case "scan":
    case "report":
    case "reach":
    case "impact":
      return result.report.diagnostics;
    default:
      return [];
  }
}

interface DiagnosticsPanelProps {
  readonly capabilities: CapabilitiesResponse;
  readonly result: RunResultData | null;
  readonly selectedRow: ResultRow | undefined;
  readonly locale: UiLocale;
  readonly onLocaleChange: (locale: UiLocale) => void;
  readonly onClose: () => void;
}

export function DiagnosticsPanel({
  capabilities,
  result,
  selectedRow,
  locale,
  onLocaleChange,
  onClose,
}: DiagnosticsPanelProps) {
  const { t } = useUi();
  const diagnostics = diagnosticsOf(result);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <div class="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside class="inspector-drawer side-panel" aria-label={t("diagnostics.title")}>
        <header class="drawer-head">
          <div>
            <span class="drawer-eyebrow">{t("nav.diagnostics")}</span>
            <h2 class="drawer-title">{t("diagnostics.title")}</h2>
          </div>
          <button
            type="button"
            class="icon-button"
            onClick={onClose}
            aria-label={t("inspector.close")}
          >
            ×
          </button>
        </header>
        <div class="drawer-body">
          <section class="inspector-section">
            <h3>{t("diagnostics.report")}</h3>
            {diagnostics.length === 0 ? (
              <p class="muted">
                {result === null ? t("diagnostics.empty") : t("diagnostics.noneForRun")}
              </p>
            ) : (
              <ul class="diagnostic-list">
                {diagnostics.map((diagnostic, index) => (
                  <li key={`${diagnostic.code}:${index}`} class="diagnostic-item">
                    <code>{diagnostic.code}</code>
                    <span>{diagnostic.message}</span>
                    {diagnostic.file !== undefined ? (
                      <span class="evidence-resolved">
                        {diagnostic.file}
                        {diagnostic.line !== undefined ? `:${diagnostic.line}` : ""}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {selectedRow?.usage !== undefined && selectedRow.usage.evidence.length > 0 ? (
              <p class="muted small-note">
                {selectedRow.title}: {selectedRow.usage.evidence.length} evidence record(s)
              </p>
            ) : null}
          </section>

          <section class="inspector-section">
            <h3>{t("diagnostics.limits")}</h3>
            <ul class="limit-list">
              {capabilities.limits.map((limit, index) => (
                <li key={index}>{locale === "id" ? limit.id : limit.en}</li>
              ))}
            </ul>
          </section>

          <section class="inspector-section">
            <h3>{t("config.title")}</h3>
            <dl class="config-list">
              <div>
                <dt>{t("config.repositoryName")}</dt>
                <dd>{capabilities.repository.rootName}</dd>
              </div>
              <div>
                <dt>{t("config.cwd")}</dt>
                <dd class="break-path">{capabilities.repository.rootDir}</dd>
              </div>
              <div>
                <dt>{t("nav.lockfile")}</dt>
                <dd>{capabilities.repository.lockfile}</dd>
              </div>
              <div>
                <dt>{t("config.appVersion")}</dt>
                <dd>{capabilities.app.version}</dd>
              </div>
              <div>
                <dt>{t("config.schemaVersion")}</dt>
                <dd>{capabilities.app.schemaVersion}</dd>
              </div>
              <div>
                <dt>{t("config.serverHost")}</dt>
                <dd>{capabilities.server.host}</dd>
              </div>
              <div>
                <dt>{t("config.serverPort")}</dt>
                <dd>{capabilities.server.port}</dd>
              </div>
              <div>
                <dt>{t("config.language")}</dt>
                <dd class="locale-switch">
                  <button
                    type="button"
                    class={`button button-quiet${locale === "en" ? " is-active" : ""}`}
                    aria-pressed={locale === "en"}
                    onClick={() => onLocaleChange("en")}
                  >
                    {t("language.en")}
                  </button>
                  <button
                    type="button"
                    class={`button button-quiet${locale === "id" ? " is-active" : ""}`}
                    aria-pressed={locale === "id"}
                    onClick={() => onLocaleChange("id")}
                  >
                    {t("language.id")}
                  </button>
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </aside>
    </>
  );
}
