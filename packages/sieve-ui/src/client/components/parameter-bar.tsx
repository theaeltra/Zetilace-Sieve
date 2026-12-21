import { useEffect, useRef, useState } from "preact/hooks";

import { getCommandDefinition } from "../../shared/registry.js";
import { useUi } from "../ui-context.js";

interface ParameterBarProps {
  readonly commandId: string;
  readonly options: readonly import("../../shared/types.js").CommandOption[];
  readonly state: Readonly<Record<string, string | boolean>>;
  readonly issues: readonly import("../../shared/types.js").CommandValidationIssue[];
  readonly previewCommand: string | null;
  readonly workspaceNames: readonly string[];
  readonly launching: boolean;
  readonly running: boolean;
  readonly onChange: (key: string, value: string | boolean) => void;
  readonly onRun: () => void;
}

export function ParameterBar({
  commandId,
  options,
  state,
  issues,
  previewCommand,
  workspaceNames,
  launching,
  running,
  onChange,
  onRun,
}: ParameterBarProps) {
  const { t, lt } = useUi();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyPreview = async (): Promise<void> => {
    if (previewCommand === null) {
      return;
    }
    try {
      await navigator.clipboard.writeText(previewCommand);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => setCopyState("idle"), 1600);
  };

  const issueByKey = new Map(issues.map((issue) => [issue.key, issue.message]));
  const busy = launching || running;
  const commandPath = getCommandDefinition(commandId)?.commandPath.join(" ") ?? commandId;

  return (
    <section class="parameter-bar" aria-label={t("parameters.title")}>
      <div class="parameter-head">
        <div>
          <h2 class="section-title">{t("parameters.title")}</h2>
          <p class="section-note">{t("parameters.note")}</p>
        </div>
        <code class="command-chip">zsieve {commandPath}</code>
      </div>

      <div class="parameter-grid">
        {options.map((option) => {
          const value = state[option.key] ?? (option.valueType === "boolean" ? false : "");
          const issue = issueByKey.get(option.key);
          const inputId = `param-${commandId}-${option.key}`;
          const defaultHint =
            option.defaultValue !== undefined
              ? `${t("parameters.default")}: ${String(option.defaultValue)}`
              : "";
          const fieldLabel = (
            <span class="field-label-row">
              <label for={inputId}>{lt(option.label)}</label>
              {option.required ? (
                <span class="required-badge">{t("parameters.required")}</span>
              ) : null}
            </span>
          );

          if (option.kind === "flag" && option.valueType === "boolean") {
            return (
              <div class="field field-checkbox" key={option.key}>
                <label class="checkbox-label" for={inputId} title={lt(option.description)}>
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={value === true}
                    onChange={(event) => onChange(option.key, event.currentTarget.checked)}
                  />
                  <span class="checkbox-track" aria-hidden="true" />
                  <span>{lt(option.label)}</span>
                </label>
                {issue !== undefined ? <span class="field-error">{issue}</span> : null}
              </div>
            );
          }

          if (option.kind === "flag" && option.valueType === "enum") {
            return (
              <div class="field" key={option.key}>
                {fieldLabel}
                <select
                  id={inputId}
                  value={typeof value === "string" ? value : ""}
                  aria-invalid={issue !== undefined ? "true" : undefined}
                  title={lt(option.description)}
                  onChange={(event) => onChange(option.key, event.currentTarget.value)}
                >
                  {option.choices.map((choice) => (
                    <option value={choice} key={choice}>
                      {choice}
                    </option>
                  ))}
                </select>
                {issue !== undefined ? (
                  <span class="field-error">{issue}</span>
                ) : defaultHint.length > 0 ? (
                  <span class="field-hint">{defaultHint}</span>
                ) : null}
              </div>
            );
          }

          if (option.kind === "flag" && option.valueType === "integer") {
            const min = option.min ?? 1;
            const max = option.max ?? 1000;
            return (
              <div class="field" key={option.key}>
                {fieldLabel}
                <input
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={
                    typeof value === "string" || typeof value === "number" ? String(value) : ""
                  }
                  placeholder={
                    option.defaultValue !== undefined ? String(option.defaultValue) : String(min)
                  }
                  aria-invalid={issue !== undefined ? "true" : undefined}
                  title={`${lt(option.description)} (${min}–${max})`}
                  onInput={(event) => onChange(option.key, event.currentTarget.value)}
                />
                {issue !== undefined ? (
                  <span class="field-error">{issue}</span>
                ) : (
                  <span class="field-hint">
                    {defaultHint} · {min}–{max}
                  </span>
                )}
              </div>
            );
          }

          const isWorkspace = option.key === "workspace";
          const listId = isWorkspace ? "workspace-suggestions" : undefined;
          return (
            <div class="field" key={option.key}>
              {fieldLabel}
              <input
                id={inputId}
                type="text"
                value={String(value)}
                list={listId}
                autoComplete="off"
                spellcheck={false}
                placeholder={
                  option.defaultValue !== undefined
                    ? String(option.defaultValue)
                    : option.required
                      ? t("parameters.required")
                      : t("param.none")
                }
                aria-invalid={issue !== undefined ? "true" : undefined}
                title={lt(option.description)}
                onInput={(event) => onChange(option.key, event.currentTarget.value)}
              />
              {issue !== undefined ? (
                <span class="field-error">{issue}</span>
              ) : defaultHint.length > 0 ? (
                <span class="field-hint">{defaultHint}</span>
              ) : null}
            </div>
          );
        })}
      </div>

      {workspaceNames.length > 0 ? (
        <datalist id="workspace-suggestions">
          {workspaceNames.map((name) => (
            <option value={name} key={name} />
          ))}
        </datalist>
      ) : null}

      <div class="command-preview">
        <div class="preview-body">
          <span class="preview-label">{t("preview.title")}</span>
          <code class="preview-command" aria-live="polite">
            {previewCommand ?? t("preview.empty")}
          </code>
        </div>
        <div class="preview-actions">
          <button
            type="button"
            class="button button-quiet"
            disabled={previewCommand === null}
            onClick={() => void copyPreview()}
          >
            {copyState === "copied"
              ? t("preview.copied")
              : copyState === "failed"
                ? t("preview.copyFailed")
                : t("preview.copy")}
          </button>
          <button
            type="button"
            class="button button-primary"
            disabled={previewCommand === null || busy}
            onClick={onRun}
          >
            {launching || running ? t("actions.running") : t("actions.run")}
          </button>
        </div>
      </div>
    </section>
  );
}
