# `@zetilace/sieve-ui`

Local-only interactive workbench for **Zetilace Sieve** — a deterministic, offline dashboard over the real `sieve` CLI command surface.

> **Status:** local UI phases complete (uncommitted on `feat/local-ui-dashboard`), package version `0.1.0` (unreleased; aligned at release time). Targets the TypeScript & JavaScript ecosystem only.

## What it is

- A single local HTTP server (`node:http`, no web framework) bound to `127.0.0.1`.
- A Preact + Vite browser client built into `dist/client/` and served by that server.
- A dynamic **Command Rail** (sticky rail on desktop, off-canvas drawer behind a sticky mobile nav bar on small screens), parameter bar with an **Equivalent CLI Command** preview, **Result Canvas** (KPI filters, table, interactive route graph, delta comparison), **Inspector** drawer, and **Console** drawer driven by Server-Sent Events.
- Zero telemetry, zero external requests, zero CDNs, fonts, or cloud uploads. Every asset is emitted locally.

## Usage

From the built monorepo or an installed `@zetilace/sieve` CLI:

```bash
zsieve ui [--port <n>] [--cwd <path>] [--no-open]
```

| Flag           | Default | Meaning                                                                     |
| :------------- | :------ | :-------------------------------------------------------------------------- |
| `--port <n>`   | `0`     | Loopback port (`0` picks an ephemeral free port; valid integers `0–65535`). |
| `--cwd <path>` | `.`     | Repository directory to serve. Must exist and contain a `package.json`.     |
| `--no-open`    | `false` | Do not attempt to open the session URL in the default browser.              |

The CLI prints the active repository, a one-time **Session URL** containing `?token=...`, and `Ctrl+C` shutdown guidance. Opening the URL exchanges the token for an `HttpOnly; SameSite=Strict` cookie and redirects to the clean URL. `SIGINT` / `SIGTERM` cancel in-flight runs, close open streams, and exit cleanly. Other commands (`scan`, `trace`, `unused`, `cycles`, `report`, `reach`, `impact`, `intel sync`, `intel status`) are unchanged.

> Requires Node.js `>=22.18.0`. In this workspace the UI is built before running the CLI; `pnpm build` emits `dist/index.js`, `dist/server/index.js`, and `dist/client/`.

## Workbench surface

- **Command Rail:** repository name, lockfile, workspace count, category-grouped commands from the single registry, run history count, diagnostics/config panels, adapted geometric sieve mark. At `<=900px` it becomes an off-canvas drawer opened from a sticky mobile nav bar, with a scrim, close button, Escape handling, and body scroll lock; selecting a command or utility panel closes it.
- **Parameter Bar:** registry-derived inputs for all nine commands (required/optional, enums, booleans, integers), live **Equivalent CLI Command** preview, copy feedback, Run action. CLI-only flags (`--out`, `--no-open`, `--no-color`, `--fail-on`, `--fail-on-unused`, etc.) are never exposed to run requests.
- **Result Canvas:** clickable status KPI cards, All status chip, `/` search shortcut, Table / Route Graph segmented control, interactive SVG Route Graph, deterministic export download (format list comes from `/api/capabilities`), and a Delta panel comparing the current run with the most recent earlier completed run of the **same command** in the session.
  - **Route Graph controls:** zoom in/out buttons and `+` / `-` keys, mouse-wheel zoom anchored at the cursor, pinch zoom on touch screens (with pointer capture only after drag threshold or pinch), drag to pan with `Arrow` keys, `0` / **Fit** to restore the full-overview viewport, clickable/focusable routes (click a route or press `Enter`/`Space` to highlight it and its endpoint nodes, with a status bar and Clear action), and keyboard/click node selection that highlights connected edges and opens the Inspector.
- **Responsive layout:** desktop rail at wide widths, mobile nav bar + drawer at `<=900px`, compact toolbar/export/chip/console layouts at `<=620px`, and horizontal overflow containment for tables and chip rows.
- **Inspector:** usage evidence (`file:line:column`, proof, specifier, resolved path), shortest dependency paths, versions, cycle/duplicate metrics, and copy-only cleanup command suggestions for `UNUSED` declared packages (zero manifest writes).
- **Console:** collapsible bottom drawer streaming stages, logs, errors, and duration from SSE; clear control.
- **EN / ID:** complete workbench copy with a locale switch persisted in `localStorage` (`sieve.ui.locale`); theme persisted as `sieve.ui.theme`.
- **Zero inline styles/scripts:** strict CSP-safe rendering with external bundled CSS/JS and no `style=` attributes.

Route Graph is intentionally available only for commands that produce a full `SieveReport` (`scan`, `report`, `reach`, `impact`); other commands show structured evidence tables with an honest unavailable note where appropriate. The graph is a deterministic layered report-path layout: one layer per dependency depth (workspace, direct declarations, transitive levels), dependency cycles share a layer with side-curved routes, rows are ordered with barycentric sweeps to reduce crossings, and node ports separate route bundles. Selected routes and connected nodes are highlighted while unrelated routes dim. On large graphs the opening viewport fits width or height instead of shrinking labels below a readable threshold (`0.6x` fit scale); **Fit** still shows the complete overview. Zooming and panning only change the SVG viewport and never alter run data.

## Local HTTP API

All endpoints are relative to the session origin (`http://127.0.0.1:<port>`). Every `/api/*` request requires the session cookie, `X-Sieve-Token: <token>`, or `Authorization: Bearer <token>`. Mutations authenticated by cookie also require a same-origin `Origin` header.

| Method | Path                   | Purpose                                                                                                                                                               |
| :----- | :--------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/capabilities`    | App/repository metadata, commands/options/exports, static limits, locales.                                                                                            |
| `GET`  | `/api/runs`            | Run summaries in sequence order.                                                                                                                                      |
| `POST` | `/api/runs`            | Validate `{ commandId, params }`, start a run, return `202` snapshot. Unknown commands/fields, CLI-only params, invalid types, and escaping paths return `400` JSON.  |
| `GET`  | `/api/runs/:id/stream` | Server-Sent Events: `run`, `stage`, `log`, `complete`, `error`. Buffered events replay for terminal runs.                                                             |
| `GET`  | `/api/runs/:id/result` | Completed result envelope; `409` if not completed, `404` if unknown.                                                                                                  |
| `POST` | `/api/export`          | Render `{ runId, format }` in memory and respond as a download attachment. Per-command formats come from the registry/capabilities; unsupported formats return `400`. |

Errors are JSON (`{ error: { code, message, issues? } }`). Unknown `/api/*` routes return `404` JSON; wrong methods return `405` with `Allow`; malformed JSON is `400`; non-JSON mutation bodies are `415`.

## Security model

- **Loopback only:** binds `127.0.0.1`; never `0.0.0.0`.
- **Per-start token:** cryptographically random high-entropy token; timing-safe comparisons. The `?token=` query is accepted only on non-API `GET`/`HEAD`, sets the session cookie, and redirects with the token stripped.
- **Cookie/headers:** `sieve_ui_session` is `HttpOnly; SameSite=Strict; Path=/`. `Host` is restricted to `127.0.0.1:<port>` / `localhost:<port>`; `Origin` must exactly match the active loopback origin for mutations. No CORS headers are emitted.
- **CSP/headers:** strict self-only Content-Security-Policy (`default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `connect-src 'self'`, etc.; no `unsafe-inline`/`unsafe-eval`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`.
- **Static serving:** strict MIME map, immutable caching for `/assets/*`, SPA fallback only for non-API routes without a file extension, path traversal/backslash/NUL/symlink escapes rejected, API paths never fall back to HTML.
- **Repository sandbox:** the repository root is canonicalized (`realpath`). Every path parameter (`dir`, `cacheDir`, `from`, `to`) must resolve inside it; `..`, absolute paths, backslashes, NUL bytes, and symlink escapes are rejected. Absolute paths are never returned by capabilities/results/errors.
- **Read-only repository sources:** scans, reports, exports, and cleanup suggestions never modify `package.json`, lockfiles, or source files. Exports render in memory only. `intel sync` is the sole writer, and only creates its SQLite cache at the resolved sandboxed cache directory.
- **No external requests:** the browser client, CSS, and built assets make zero network calls other than same-origin `/api/*` and static asset requests; tests scan source and built output for external URLs/hosts and inline styles/scripts.

## Honest limits

- Dynamic imports, dynamic `require`, `eval()`, and `new Function()` are classified as `INDETERMINATE`, never guessed as used/unused.
- Session state (runs, logs, results) is in memory only; stopping `sieve ui` discards it. There is no persistence or hosted backend.
- Route Graph is a flat dependency/route visualization driven by the report graph; it is not a control-flow or call-graph proof. Zoom/pan limits are clamped deterministically (`4x` in, `1.75x` out, 12% edge slack); Fit/`0` restores the full layout, while the initial viewport fits the width or height when a full overview would make labels too small.
- Delta comparison applies only when a previous completed run of the same command exists in the current session.
- The CLI `ui` command reads/browses only the TypeScript & JavaScript ecosystem; no Kotlin/Gradle, Python, Go, or Rust adapters are planned here.
- Viewport-specific visual QA at 1440 / 768 / 375 px in light/dark and EN/ID is left for manual browser verification; automated tests cover structural CSS tokens, responsive media queries, reduced-motion rules, API behavior, security, and zero-external-request guarantees.

## Public API (Node)

```ts
import {
  startUiServer,
  openUrlBestEffort,
  RunStore,
  UiInputError,
  PathSandboxError,
  COMMAND_REGISTRY,
  parseRunParams,
  validateRunParams,
  parseCommandParams,
  validateCommandParams,
  buildCliCommand,
  UI_DICT,
  translateUiText,
} from "@zetilace/sieve-ui";

const session = await startUiServer({
  cwd: "/path/to/repo", // default process.cwd()
  port: 0, // default 0 (ephemeral)
  toolVersion: "1.0.2", // optional; defaults to package.json version
});
console.log(session.url); // http://127.0.0.1:<port>/?token=...
await session.close();
```

- `startUiServer(options)` → `UiSession { url, port, host, token, repoRoot, repoName, origin, close() }`. `clientDir` can override the default built-assets lookup (`dist/client`, resolved across source, bundled, and installed package layouts).
- `openUrlBestEffort(url)` attempts detached browser launch (`xdg-open`/`open`/`cmd start`) and is a no-op under `VITEST`, `CI`, `SIEVE_NO_OPEN`, or missing opener.
- Registry helpers are shared between the server, browser client, and tests: `COMMAND_REGISTRY`, `COMMAND_CATEGORIES`, `getCommandDefinition`, `parseRunParams`, `validateRunParams`, `parseCommandParams`, `validateCommandParams`, `buildCliCommand`, `UI_DICT`, `translateUiText`, plus API contract types exported from the package root.

## Package layout

```text
packages/sieve-ui/
  src/shared/     # registry, validation, command builder, i18n, API types, route graph
  src/server/     # HTTP API, security, static resolver, path sandbox, runners, store, export
  src/client/     # Preact app, components, api, styles.css, index.html
  src/index.ts    # package root exports
  test/           # Vitest suites (registry, validation, server, paths, runners, client, structure)
  dist/           # build output (ESM + d.ts + dist/client assets); included in npm tarball
```

Build/test commands in this workspace:

```bash
pnpm --filter @zetilace/sieve-ui typecheck
pnpm --filter @zetilace/sieve-ui build
pnpm exec vitest run packages/sieve-ui/test
pnpm --filter @zetilace/sieve-ui pack   # verifies tarball includes dist/client
```

The client bundle is emitted with Vite (`preact@11.3.0`, `vite@8.4.4`); server code is bundled with `tsup@9.0.0`; runtime validation uses `valibot@1.6.0`. All versions are exact-pinned per the workspace `.npmrc`.
