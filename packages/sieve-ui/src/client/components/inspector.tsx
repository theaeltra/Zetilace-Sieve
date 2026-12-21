import { useEffect, useRef, useState } from "preact/hooks";

import type { RunResultData } from "../../shared/api-types.js";
import { cleanupCommandFor, type ResultRow } from "../lib.js";
import { useUi } from "../ui-context.js";

interface InspectorDrawerProps {
  readonly result: RunResultData;
  readonly row: ResultRow;
  readonly onClose: () => void;
}

function UsageStatusBadge({ status }: { readonly status: string }) {
  return <span class={`status-badge status-chip-${status.toLowerCase()}`}>{status}</span>;
}

export function InspectorDrawer({ result, row, onClose }: InspectorDrawerProps) {
  const { t } = useUi();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    setCopyState("idle");
  }, [row.id]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const cleanup = cleanupCommandFor(result, row);

  const copyCleanup = async (): Promise<void> => {
    if (cleanup === undefined) {
      return;
    }
    try {
      await navigator.clipboard.writeText(cleanup);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => setCopyState("idle"), 1600);
  };

  const usage = row.usage;

  return (
    <>
      <div class="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside class="inspector-drawer" aria-label={t("inspector.title")}>
        <header class="drawer-head">
          <div>
            <span class="drawer-eyebrow">{t("inspector.title")}</span>
            <h2 class="drawer-title">{row.title}</h2>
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
          <section class="inspector-summary">
            <div class="meta-row">
              <span class="meta-label">{t("inspector.workspace")}</span>
              <span>{row.workspace.length > 0 ? row.workspace : "—"}</span>
            </div>
            <div class="meta-row">
              <span class="meta-label">{t("result.table.status")}</span>
              <span>
                {row.status !== undefined ? <UsageStatusBadge status={row.status} /> : row.kind}
              </span>
            </div>
            {usage !== undefined ? (
              <>
                <div class="meta-row">
                  <span class="meta-label">{t("inspector.declared")}</span>
                  <span>
                    {usage.declaredSections.length > 0 ? usage.declaredSections.join(", ") : "—"}
                  </span>
                </div>
                <div class="meta-row">
                  <span class="meta-label">{t("inspector.versions")}</span>
                  <span>
                    {usage.resolvedVersions.length > 0 ? usage.resolvedVersions.join(", ") : "—"}
                  </span>
                </div>
                <div class="meta-row">
                  <span class="meta-label">{t("inspector.proof")}</span>
                  <span>
                    {[...new Set(usage.evidence.map((entry) => entry.proof))].join(" / ") || "—"}
                  </span>
                </div>
              </>
            ) : null}
          </section>

          {usage !== undefined ? (
            <section class="inspector-section">
              <h3>{t("inspector.evidence")}</h3>
              {usage.evidence.length === 0 ? (
                <p class="muted">{t("inspector.noEvidence")}</p>
              ) : (
                <ul class="evidence-list">
                  {usage.evidence.map((entry, index) => (
                    <li
                      key={`${entry.file}:${entry.line}:${entry.column}:${index}`}
                      class="evidence-item"
                    >
                      <code class="evidence-location">
                        {entry.file}:{entry.line}:{entry.column}
                      </code>
                      <div class="evidence-tags">
                        <span class="tag">{entry.importKind}</span>
                        <span class="tag">{entry.boundary}</span>
                        <span class="tag">{entry.proof}</span>
                        <span class="tag">{entry.adapter}</span>
                      </div>
                      <code class="evidence-specifier">{entry.specifier}</code>
                      {entry.resolvedPath !== undefined ? (
                        <span class="evidence-resolved">{entry.resolvedPath}</span>
                      ) : null}
                      {entry.note !== undefined ? (
                        <span class="evidence-note">{entry.note}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {usage !== undefined ? (
            <section class="inspector-section">
              <h3>{t("inspector.paths")}</h3>
              {usage.shortestPaths.length === 0 ? (
                <p class="muted">{t("inspector.noPaths")}</p>
              ) : (
                <ol class="path-list">
                  {usage.shortestPaths.map((path, index) => (
                    <li key={index} class="path-item">
                      {path.join(" → ")}
                    </li>
                  ))}
                </ol>
              )}
              {usage.shortestPaths.length > 0 ? (
                <p class="path-label">{t("inspector.shortestPath")}</p>
              ) : null}
            </section>
          ) : null}

          {row.path !== undefined ? (
            <section class="inspector-section">
              <h3>{t("inspector.shortestPath")}</h3>
              <p class="path-item">{row.path.join(" → ")}</p>
            </section>
          ) : null}

          {row.cycle !== undefined ? (
            <section class="inspector-section">
              <h3>{t("inspector.cycle")}</h3>
              <p class="path-item">{row.cycle.join(" → ")}</p>
            </section>
          ) : null}

          {row.metric !== undefined ? (
            <section class="inspector-section">
              <h3>{t("inspector.metadata")}</h3>
              <div class="meta-row">
                <span class="meta-label">{row.metric.key}</span>
                <code>{row.metric.value}</code>
              </div>
            </section>
          ) : null}

          {usage !== undefined ? (
            <section class="inspector-section">
              <h3>{t("inspector.cleanup")}</h3>
              {cleanup !== undefined ? (
                <div class="cleanup-box">
                  <code class="cleanup-command">{cleanup}</code>
                  <button
                    type="button"
                    class="button button-quiet"
                    onClick={() => void copyCleanup()}
                  >
                    {copyState === "copied"
                      ? t("preview.copied")
                      : copyState === "failed"
                        ? t("preview.copyFailed")
                        : t("actions.copy")}
                  </button>
                </div>
              ) : (
                <p class="muted">{t("inspector.cleanupUnavailable")}</p>
              )}
              <p class="muted small-note">{t("inspector.cleanupNote")}</p>
            </section>
          ) : null}
        </div>
      </aside>
    </>
  );
}
