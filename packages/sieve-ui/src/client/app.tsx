import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import type {
  CapabilitiesResponse,
  RunEvent,
  RunLogEntry,
  RunResultData,
  RunSnapshot,
  RunStage,
  RunSummary,
} from "../shared/api-types.js";
import { localizeText, resolveUiLocale, translateUiText } from "../shared/i18n.js";
import type { CommandId, UiLocale } from "../shared/types.js";
import { ApiRequestError, fetchCapabilities, fetchRunResult, fetchRuns, startRun } from "./api.js";
import { BrandMark, CommandRail } from "./components/command-rail.js";
import { ConsoleDrawer } from "./components/console-drawer.js";
import { InspectorDrawer } from "./components/inspector.js";
import { ParameterBar } from "./components/parameter-bar.js";
import { ResultCanvas } from "./components/result-canvas.js";
import { DiagnosticsPanel, HistoryPanel } from "./components/side-panels.js";
import {
  collectRows,
  createParamStateMap,
  type ParamState,
  paramsFromState,
  previewCommand,
  runOptions,
  updatedStages,
} from "./lib.js";
import { createUiContextValue, type TranslateFn, UiContext } from "./ui-context.js";

type Theme = "light" | "dark";
type SidePanel = "history" | "diagnostics" | null;

const THEME_KEY = "sieve.ui.theme";
const LOCALE_KEY = "sieve.ui.locale";

function readInitialLocale(): UiLocale {
  try {
    const stored = window.localStorage.getItem(LOCALE_KEY);
    if (stored !== null) {
      return resolveUiLocale(stored);
    }
  } catch {
    /* storage unavailable */
  }
  return window.navigator.language.toLowerCase().startsWith("id") ? "id" : "en";
}

function readInitialTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") {
      return stored;
    }
  } catch {
    /* storage unavailable */
  }
  return "light";
}

function describeError(error: unknown, locale: UiLocale): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 401) {
      return translateUiText(locale, "error.unauthorized");
    }
    if (error.issues !== undefined && error.issues.length > 0) {
      const details = error.issues.map((issue) => `${issue.key}: ${issue.message}`).join("; ");
      return `${error.message} (${details})`;
    }
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return translateUiText(locale, "error.requestFailed");
}

function parseEvent<T>(event: Event): T | undefined {
  try {
    return JSON.parse((event as MessageEvent<string>).data) as T;
  } catch {
    return undefined;
  }
}

export function App() {
  const [locale, setLocale] = useState<UiLocale>(readInitialLocale);
  const [theme, setTheme] = useState<Theme>(readInitialTheme);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [activeCommandId, setActiveCommandId] = useState<CommandId>("scan");
  const [paramStates, setParamStates] = useState<Record<CommandId, ParamState>>(() =>
    createParamStateMap(),
  );

  const [selectedRun, setSelectedRun] = useState<RunSummary | null>(null);
  const [stages, setStages] = useState<RunStage[]>([]);
  const [logs, setLogs] = useState<RunLogEntry[]>([]);
  const [result, setResult] = useState<RunResultData | null>(null);
  const [resultLoading, setResultLoading] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [previousResult, setPreviousResult] = useState<RunResultData | null>(null);

  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
  const [sidePanel, setSidePanel] = useState<SidePanel>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [clearedLogSeq, setClearedLogSeq] = useState(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const streamGenerationRef = useRef(0);
  const resultCacheRef = useRef(new Map<string, RunResultData>());

  const uiValue = useMemo(() => createUiContextValue(locale), [locale]);
  const t: TranslateFn = uiValue.t;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset["theme"] = theme;
    try {
      window.localStorage.setItem(LOCALE_KEY, locale);
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage unavailable */
    }
  }, [locale, theme]);

  useEffect(() => {
    let alive = true;
    void Promise.all([fetchCapabilities<CapabilitiesResponse>(), fetchRuns()])
      .then(([caps, runsResponse]) => {
        if (!alive) {
          return;
        }
        setCapabilities(caps);
        setRuns(runsResponse.runs);
        setBootError(null);
      })
      .catch((error: unknown) => {
        if (!alive) {
          return;
        }
        setBootError(describeError(error, locale));
      })
      .finally(() => {
        if (alive) {
          setBootLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
      streamGenerationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }
    document.body.classList.add("nav-open");
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.classList.remove("nav-open");
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileNavOpen]);

  const upsertRun = (summary: RunSummary): void => {
    setRuns((previous) => {
      const index = previous.findIndex((run) => run.id === summary.id);
      if (index === -1) {
        return [...previous, summary].sort((left, right) => left.sequence - right.sequence);
      }
      return previous.map((run, runIndex) => (runIndex === index ? summary : run));
    });
  };

  async function loadResult(runId: string, generation: number): Promise<void> {
    try {
      const response = await fetchRunResult(runId);
      if (streamGenerationRef.current !== generation) {
        return;
      }
      resultCacheRef.current.set(runId, response.data);
      setResult(response.data);
      setSelectedRun(response.run);
      upsertRun(response.run);
      setResultLoading(false);
      setRunError(null);
    } catch (error) {
      if (streamGenerationRef.current !== generation) {
        return;
      }
      setResultLoading(false);
      setRunError(describeError(error, locale));
    }
  }

  const attachRun = (summary: RunSummary, initialSnapshot?: RunSnapshot): void => {
    streamGenerationRef.current += 1;
    const generation = streamGenerationRef.current;
    eventSourceRef.current?.close();
    eventSourceRef.current = null;

    setActiveCommandId(summary.commandId);
    setSelectedRun(summary);
    setStages([...(initialSnapshot?.stages ?? [])]);
    setLogs([...(initialSnapshot?.logs ?? [])]);
    setResult(null);
    setResultLoading(true);
    setRunError(null);
    setLaunchError(null);
    setSelectedRowIndex(null);
    setClearedLogSeq(0);
    setPreviousResult(null);

    const source = new EventSource(`/api/runs/${encodeURIComponent(summary.id)}/stream`, {
      withCredentials: true,
    });
    eventSourceRef.current = source;
    let terminal = false;

    const finish = (): void => {
      if (eventSourceRef.current === source) {
        source.close();
        eventSourceRef.current = null;
      }
    };

    const applyRun = (run: RunSummary): void => {
      if (streamGenerationRef.current !== generation) {
        return;
      }
      setSelectedRun(run);
      setResultLoading(run.status === "running");
      upsertRun(run);
      if (run.error !== undefined) {
        setRunError(`${run.error.code}: ${run.error.message}`);
      }
    };

    source.addEventListener("run", (event) => {
      const data = parseEvent<Extract<RunEvent, { type: "run" }>>(event);
      if (data !== undefined) {
        applyRun(data.run);
      }
    });

    source.addEventListener("stage", (event) => {
      const data = parseEvent<Extract<RunEvent, { type: "stage" }>>(event);
      if (data === undefined || streamGenerationRef.current !== generation) {
        return;
      }
      setStages((previous) => updatedStages(previous, data.stage));
    });

    source.addEventListener("log", (event) => {
      const data = parseEvent<Extract<RunEvent, { type: "log" }>>(event);
      if (data === undefined || streamGenerationRef.current !== generation) {
        return;
      }
      setLogs((previous) =>
        previous.some((entry) => entry.seq === data.entry.seq)
          ? previous
          : [...previous, data.entry],
      );
    });

    source.addEventListener("complete", (event) => {
      const data = parseEvent<Extract<RunEvent, { type: "complete" }>>(event);
      terminal = true;
      finish();
      if (data === undefined || streamGenerationRef.current !== generation) {
        return;
      }
      applyRun(data.run);
      void loadResult(data.run.id, generation);
    });

    source.addEventListener("error", (event) => {
      if (event instanceof Event && "data" in event) {
        const data = parseEvent<Extract<RunEvent, { type: "error" }>>(event);
        terminal = true;
        finish();
        if (data === undefined || streamGenerationRef.current !== generation) {
          return;
        }
        applyRun(data.run);
        setResultLoading(false);
        setRunError(`${data.error.code}: ${data.error.message}`);
        return;
      }
      if (
        !terminal &&
        streamGenerationRef.current === generation &&
        source.readyState === EventSource.CLOSED
      ) {
        setResultLoading(false);
        setRunError(t("error.network"));
      }
    });
  };

  const handleSelectCommand = (commandId: CommandId): void => {
    setActiveCommandId(commandId);
    setLaunchError(null);
    setSidePanel(null);
    setMobileNavOpen(false);
    setSelectedRowIndex(null);
    const definition = capabilities?.commands.find((command) => command.id === commandId);
    if (definition !== undefined) {
      document.title = `${localizeText(definition.label, locale)} · ${t("app.title")}`;
    }
  };

  const handleParamChange = (key: string, value: string | boolean): void => {
    setParamStates((previous) => ({
      ...previous,
      [activeCommandId]: {
        ...previous[activeCommandId],
        [key]: value,
      },
    }));
    setLaunchError(null);
  };

  const currentState = paramStates[activeCommandId];
  const currentOptions = useMemo(() => runOptions(activeCommandId), [activeCommandId]);
  const preview = useMemo(
    () => previewCommand(activeCommandId, currentState),
    [activeCommandId, currentState],
  );
  const selectedRow = useMemo(() => {
    if (result === null || selectedRowIndex === null) {
      return undefined;
    }
    return collectRows(result)[selectedRowIndex];
  }, [result, selectedRowIndex]);

  useEffect(() => {
    if (result === null || selectedRun === null) {
      setPreviousResult(null);
      return;
    }
    const candidates = runs
      .filter(
        (run) =>
          run.commandId === result.commandId &&
          run.sequence < selectedRun.sequence &&
          run.status === "completed",
      )
      .sort((left, right) => right.sequence - left.sequence);
    const previousRun = candidates[0];
    if (previousRun === undefined) {
      setPreviousResult(null);
      return;
    }
    const cached = resultCacheRef.current.get(previousRun.id);
    if (cached !== undefined) {
      setPreviousResult(cached);
      return;
    }
    let alive = true;
    void fetchRunResult(previousRun.id)
      .then((response) => {
        resultCacheRef.current.set(previousRun.id, response.data);
        if (alive) {
          setPreviousResult(response.data);
        }
      })
      .catch(() => {
        if (alive) {
          setPreviousResult(null);
        }
      });
    return () => {
      alive = false;
    };
  }, [result, selectedRun, runs]);

  const handleRun = async (): Promise<void> => {
    if (preview.command === null || launching || selectedRun?.status === "running") {
      return;
    }
    setLaunching(true);
    setLaunchError(null);
    try {
      const snapshot = await startRun(
        activeCommandId,
        paramsFromState(activeCommandId, currentState),
      );
      upsertRun(snapshot.run);
      setConsoleOpen(true);
      attachRun(snapshot.run, snapshot);
    } catch (error) {
      setLaunchError(describeError(error, locale));
    } finally {
      setLaunching(false);
    }
  };

  const handleSelectRow = (index: number | null): void => {
    setSelectedRowIndex(index);
    if (index !== null) {
      setSidePanel(null);
    }
  };

  const handleOpenHistory = (): void => {
    setSelectedRowIndex(null);
    setMobileNavOpen(false);
    setSidePanel("history");
  };

  const handleOpenDiagnostics = (): void => {
    setSelectedRowIndex(null);
    setMobileNavOpen(false);
    setSidePanel("diagnostics");
  };

  const handleHistorySelect = (run: RunSummary): void => {
    setSidePanel(null);
    setMobileNavOpen(false);
    attachRun(run);
  };

  const handleClearLogs = (): void => {
    const maxSeq = logs.reduce((highest, entry) => Math.max(highest, entry.seq), 0);
    setClearedLogSeq(maxSeq);
  };

  const activeDefinition = capabilities?.commands.find((command) => command.id === activeCommandId);
  const running = selectedRun?.status === "running";

  return (
    <UiContext.Provider value={uiValue}>
      {capabilities === null ? (
        <div class="boot-screen">
          <div class="boot-card">
            <div class="boot-mark">
              <svg
                width="38"
                height="38"
                viewBox="0 0 38 38"
                role="img"
                aria-label="Zetilace Sieve"
                focusable="false"
              >
                <rect
                  x="1"
                  y="1"
                  width="36"
                  height="36"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1"
                />
                <path
                  d="M10 8V30M19 8V30M28 8V30M8 10H30M8 19H30M8 28H30"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1"
                  opacity="0.5"
                />
                <path d="M5 24H33" fill="none" stroke="#D97757" stroke-width="2" />
              </svg>
            </div>
            <h1>{t("app.title")}</h1>
            {bootLoading ? (
              <p class="boot-status">
                <span class="spinner" aria-hidden="true" />
                {t("error.loadingCapabilities")}
              </p>
            ) : (
              <div class="state-panel state-error" role="alert">
                <p class="error-code">{bootError ?? t("error.requestFailed")}</p>
                <p class="muted">{t("error.unauthorized")}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div class={`app-shell${consoleOpen ? " console-open" : ""}`}>
          <a class="skip-link" href="#result-canvas">
            {t("a11y.skipToCanvas")}
          </a>
          <CommandRail
            capabilities={capabilities}
            activeCommandId={activeCommandId}
            historyCount={runs.length}
            open={mobileNavOpen}
            onClose={() => setMobileNavOpen(false)}
            onSelectCommand={handleSelectCommand}
            onOpenHistory={handleOpenHistory}
            onOpenDiagnostics={handleOpenDiagnostics}
          />
          {mobileNavOpen ? (
            <button
              type="button"
              class="rail-scrim"
              aria-label={t("nav.closeMenu")}
              onClick={() => setMobileNavOpen(false)}
            />
          ) : null}
          <div class="workbench">
            <div class="mobile-nav-bar">
              <button
                type="button"
                class="mobile-nav-toggle"
                aria-controls="command-rail"
                aria-expanded={mobileNavOpen}
                aria-label={t("nav.openMenu")}
                onClick={() => setMobileNavOpen(true)}
              >
                <span class="mobile-nav-icon" aria-hidden="true">
                  ☰
                </span>
                <span>{t("nav.menu")}</span>
              </button>
              <div class="mobile-brand">
                <BrandMark />
                <span class="mobile-brand-name">{t("app.title")}</span>
              </div>
              <span class="mobile-local" title={t("nav.offline")}>
                <span class="offline-dot" aria-hidden="true" />
                <span class="sr-only">{t("nav.offline")}</span>
              </span>
            </div>
            <header class="topbar">
              <div class="topbar-command">
                <span class="topbar-eyebrow">
                  {t("app.workbench")} · {capabilities.app.version}
                </span>
                <strong>
                  {activeDefinition !== undefined
                    ? localizeText(activeDefinition.label, locale)
                    : activeCommandId}
                </strong>
                <span class="topbar-desc">
                  {activeDefinition !== undefined
                    ? localizeText(activeDefinition.description, locale)
                    : t("app.tagline")}
                </span>
              </div>
              <div class="topbar-actions">
                <label class="sr-only" for="language-switch">
                  {t("config.language")}
                </label>
                <select
                  id="language-switch"
                  class="language-switch"
                  value={locale}
                  onChange={(event) => setLocale(resolveUiLocale(event.currentTarget.value))}
                >
                  <option value="en">{t("language.en")}</option>
                  <option value="id">{t("language.id")}</option>
                </select>
                <button
                  type="button"
                  class="button button-quiet"
                  aria-label={t("theme.toggleA11y")}
                  onClick={() => setTheme((current) => (current === "light" ? "dark" : "light"))}
                >
                  {theme === "light" ? t("theme.dark") : t("theme.light")}
                </button>
              </div>
            </header>

            <ParameterBar
              commandId={activeCommandId}
              options={currentOptions}
              state={currentState}
              issues={preview.issues}
              previewCommand={preview.command}
              workspaceNames={capabilities.repository.workspaceNames}
              launching={launching}
              running={running}
              onChange={handleParamChange}
              onRun={() => void handleRun()}
            />

            {launchError !== null ? (
              <p class="inline-error launch-error" role="alert">
                {launchError}
              </p>
            ) : null}

            <ResultCanvas
              capabilities={capabilities}
              result={result}
              runSummary={selectedRun}
              stages={stages}
              logs={logs}
              loading={resultLoading || launching}
              runError={runError}
              previousResult={previousResult}
              selectedRowIndex={selectedRowIndex}
              onSelectRow={handleSelectRow}
            />
          </div>

          <ConsoleDrawer
            open={consoleOpen}
            onToggle={() => setConsoleOpen((open) => !open)}
            run={selectedRun}
            stages={stages}
            logs={logs}
            clearedLogSeq={clearedLogSeq}
            onClear={handleClearLogs}
          />

          {sidePanel === null && result !== null && selectedRow !== undefined ? (
            <InspectorDrawer
              result={result}
              row={selectedRow}
              onClose={() => setSelectedRowIndex(null)}
            />
          ) : null}

          {sidePanel === "history" ? (
            <HistoryPanel
              runs={runs}
              selectedRunId={selectedRun?.id ?? null}
              onSelect={handleHistorySelect}
              onClose={() => setSidePanel(null)}
            />
          ) : null}

          {sidePanel === "diagnostics" ? (
            <DiagnosticsPanel
              capabilities={capabilities}
              result={result}
              selectedRow={selectedRow}
              locale={locale}
              onLocaleChange={setLocale}
              onClose={() => setSidePanel(null)}
            />
          ) : null}
        </div>
      )}
    </UiContext.Provider>
  );
}
