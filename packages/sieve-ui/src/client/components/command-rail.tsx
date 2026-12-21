import type { CapabilitiesResponse } from "../../shared/api-types.js";
import type { CommandId } from "../../shared/types.js";
import { useUi } from "../ui-context.js";

interface CommandRailProps {
  readonly capabilities: CapabilitiesResponse;
  readonly activeCommandId: CommandId;
  readonly historyCount: number;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSelectCommand: (commandId: CommandId) => void;
  readonly onOpenHistory: () => void;
  readonly onOpenDiagnostics: () => void;
}

export function BrandMark() {
  return (
    <svg
      class="brand-mark"
      width="38"
      height="38"
      viewBox="0 0 38 38"
      role="img"
      aria-label="Zetilace Sieve geometric mark"
      focusable="false"
    >
      <rect x="1" y="1" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1" />
      <path
        d="M10 8V30M19 8V30M28 8V30M8 10H30M8 19H30M8 28H30"
        fill="none"
        stroke="currentColor"
        stroke-width="1"
        opacity="0.5"
      />
      <path d="M5 24H33" fill="none" stroke="#D97757" stroke-width="2" />
    </svg>
  );
}

export function CommandRail({
  capabilities,
  activeCommandId,
  historyCount,
  open,
  onClose,
  onSelectCommand,
  onOpenHistory,
  onOpenDiagnostics,
}: CommandRailProps) {
  const { t, lt } = useUi();
  const commandById = new Map(capabilities.commands.map((command) => [command.id, command]));
  const activeCommand = commandById.get(activeCommandId);

  return (
    <aside
      class={`command-rail${open ? " is-open" : ""}`}
      id="command-rail"
      aria-label={t("nav.label")}
    >
      <div class="rail-brand">
        <BrandMark />
        <div class="rail-brand-text">
          <span class="rail-brand-name">{t("app.title")}</span>
          <span class="rail-brand-sub">{t("app.workbench")}</span>
        </div>
        <button
          type="button"
          class="icon-button rail-close"
          aria-label={t("nav.closeMenu")}
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <section class="rail-repo" aria-label={t("nav.repository")}>
        <span class="rail-eyebrow">{t("nav.repository")}</span>
        <strong class="rail-repo-name" title={capabilities.repository.rootDir}>
          {capabilities.repository.rootName}
        </strong>
        <dl class="rail-repo-meta">
          <div>
            <dt>{t("nav.lockfile")}</dt>
            <dd>
              <span class="tag tag-mono">{capabilities.repository.lockfile}</span>
            </dd>
          </div>
          <div>
            <dt>{t("nav.workspaces")}</dt>
            <dd>
              <span class="tag tag-mono">{capabilities.repository.workspaceCount}</span>
            </dd>
          </div>
        </dl>
      </section>

      <nav class="rail-nav" aria-label={t("nav.commands")}>
        <span class="rail-eyebrow">{t("nav.commands")}</span>
        {capabilities.categories.map((category) => {
          const commands = capabilities.commands.filter(
            (command) => command.category === category.id,
          );
          if (commands.length === 0) {
            return null;
          }
          return (
            <div class="rail-group" key={category.id}>
              <h2 class="rail-group-title" title={lt(category.description)}>
                {lt(category.label)}
              </h2>
              <ul class="rail-command-list">
                {commands.map((command) => {
                  const active = command.id === activeCommandId;
                  return (
                    <li key={command.id}>
                      <button
                        type="button"
                        class={`rail-command${active ? " is-active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        title={lt(command.description)}
                        onClick={() => onSelectCommand(command.id)}
                      >
                        <span class="rail-command-label">{lt(command.label)}</span>
                        <code class="rail-command-path">
                          zsieve {command.commandPath.join(" ")}
                        </code>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div class="rail-utility">
        <button type="button" class="rail-utility-button" onClick={onOpenHistory}>
          <span>{t("nav.history")}</span>
          <span class="count-pill">{historyCount}</span>
        </button>
        <button type="button" class="rail-utility-button" onClick={onOpenDiagnostics}>
          <span>{t("nav.diagnostics")}</span>
        </button>
      </div>

      <div class="rail-footer">
        <span class="offline-dot" aria-hidden="true" />
        <span>{t("nav.offline")}</span>
        {activeCommand !== undefined ? (
          <span class="rail-footer-command">zsieve {activeCommand.commandPath.join(" ")}</span>
        ) : null}
      </div>
    </aside>
  );
}
