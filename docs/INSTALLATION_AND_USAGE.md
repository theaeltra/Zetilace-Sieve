# Installation and Usage Guide

This guide covers installation and command usage for the published npm packages and the **v1.1.0 GitHub source release**. The latest npm release is `1.1.0`; its `latest` dist-tag points to `1.1.0`, while the `lts` dist-tag remains at `1.0.2`. Examples below use the latest npm version.

- CLI package: [`@zetilace/sieve`](https://www.npmjs.com/package/@zetilace/sieve)
- MCP package: [`@zetilace/sieve-mcp`](https://www.npmjs.com/package/@zetilace/sieve-mcp)
- Source and releases: <https://github.com/theaeltra/Zetilace-Sieve>

## 1. Requirements and runtime notes

- **Node.js `>=22.18.0`** is required to run Sieve. Use Node.js as the execution runtime, including when Bun is used to install packages.
- Supported package managers for installation: npm, pnpm, Yarn, and Bun.
- The latest GitHub source and npm release is `v1.1.0`, for macOS, Linux, Windows, and Android/Termux ARM64. npm's `latest` dist-tag is `1.1.0`; its `lts` dist-tag remains `1.0.2`. Install commands below use `1.1.0`.
- Sieve is local-first. It does not upload project files or make network requests during analysis. Package managers need registry access to install the published packages; OSV data is imported separately from a local snapshot.
- Android/Termux ARM64 is supported starting with v1.0.1. The analyzer uses an optional Android-only WASI resolver fallback when the native resolver cannot load.
- The JSON report contract remains `schemaVersion: "1.0.0"` in both the npm and GitHub source v1.1.0 releases.

Check the active runtime before installing:

```bash
node --version
```

## 2. Install the CLI

Install Sieve locally in the repository you want to analyze. Pinning `1.1.0` makes the setup reproducible; omit `@1.1.0` to follow the current `latest` release line. Use `@1.0.2` only if you specifically need the LTS line.

### npm

```bash
npm install --save-dev @zetilace/sieve@1.1.0
npm exec -- sieve --version
```

### pnpm

```bash
pnpm add --save-dev @zetilace/sieve@1.1.0
pnpm exec sieve --version
```

### Yarn

```bash
yarn add --dev @zetilace/sieve@1.1.0
yarn run sieve --version
```

### Bun package manager

Bun can install the package, while Node.js remains the supported runtime for execution:

```bash
bun add --dev @zetilace/sieve@1.1.0
node ./node_modules/@zetilace/sieve/dist/index.js --version
```

### Run once without saving a dependency

These commands download the CLI into the package manager's temporary execution cache:

```bash
# npm
npm exec --yes --package=@zetilace/sieve@1.1.0 -- sieve --version

# pnpm
pnpm dlx @zetilace/sieve@1.1.0 --version

# Yarn
yarn dlx @zetilace/sieve@1.1.0 --version
```

For Bun, use the Bun install steps above and invoke the installed CLI through Node.js. Do not force the CLI to run under Bun; Node.js is the documented runtime.

### Invoke a locally installed binary

After installing the CLI as a project dependency, use the matching package-manager runner:

```bash
# npm
npm exec -- sieve --version

# pnpm
pnpm exec sieve --version

# Yarn
yarn run sieve --version

# Bun installation, Node.js runtime
node ./node_modules/@zetilace/sieve/dist/index.js --version
```

The CLI exposes three equivalent binaries: `sieve`, `zsieve`, and `zs`. Use `zsieve` or `zs` if another installed tool already uses the name `sieve`. The command examples below use `sieve` as shorthand; prefix it with the package-manager runner above when it is installed locally.

## 3. Quick commands

All existing long-form commands and flags remain valid. The compact forms below are the recommended starting point:

```bash
# Scan the current project (text)
sieve

# Scan the current project as JSON
sieve -j

# Scan a specific directory and write .sieve/report.html
sieve scan ../another-project -f html -o

# Generate a standalone offline HTML report (bare -o uses .sieve/report.html)
sieve report . -o

# Same as report, with the alias command, and open the file locally
sieve html . -O

# Trace dependency paths and usages (alias: why)
sieve why react --dir . -f json -n 2

# Focused findings, cycles, reachability, API impact
sieve unused .
sieve cycles .
sieve reach . --cache-dir .sieve -l id -H -o
sieve impact report-kit ./before.tgz ./after.tgz --dir . -H -o

# Local-only offline dashboard workbench (v1.1.0 source build only; Ctrl+C stops)
sieve ui --cwd . --no-open
```

| Shortcut | Meaning |
| :--- | :--- |
| `sieve` or `sieve -j` | Scan the current directory with smart defaults |
| `sieve <dir>` | Implicit `scan <dir>` when `<dir>` is an existing directory or path |
| `sieve [dir]` | Optional directory argument; defaults to `.` |
| `-f`, `--format <format>` | Output format supported by that command (Section 5); `table` aliases `text` |
| `-j`, `--json` | JSON output (maps to `--format json`) |
| `-H`, `--html` | HTML output (maps to `--format html`) |
| `-l`, `--lang <en\|id>` | Initial HTML report language; default `en` |
| `-o`, `--out [path]` | Explicit path, or bare flag for `.sieve/report.<ext>` |
| `-O`, `--open` | Open the written file locally (best effort) |
| `-w`, `--ws`, `--workspace <name>` | Restrict `trace` to one workspace |
| `-n`, `--limit`, `--max-paths <n>` | Maximum shortest paths for `trace` |
| `--no-color` | Disable ANSI terminal colors |

Bare `-o` writes `.sieve/report.html` (HTML), `.sieve/report.json` (JSON), `.sieve/report.sarif` (SARIF), or `.sieve/report.txt` (text) relative to the current working directory. `-O` without an output path also writes to that smart default path first. An explicit path can follow `-o` (for example `-o report.html`); because the value is optional, that next token is treated as the output path. If a command has a positional directory, place it before `-o`.

## 4. First scan

Run commands from the repository root, or pass its path as a positional argument:

```bash
# Human-readable summary
npm exec -- sieve scan .

# Explicitly mark the run offline and write deterministic JSON
npm exec -- sieve scan . --offline --format json --out .sieve/report.json

# Run against another repository
npm exec -- sieve scan ../another-project --offline
```

The scan reads the manifest, supported lockfile, workspace layout, source files, and framework configuration. Output paths are repository-relative POSIX paths.

## 5. CLI commands

Use `sieve <command> --help` (or `zsieve <command> --help`) for the installed version's exact option list. Shared shorthands from Section 3 work on every command that supports the corresponding option.

### `scan` — dependency graph and source usage

```bash
sieve scan [dir]
sieve [dir]          # implicit scan
```

| Option | Description |
| :--- | :--- |
| `-f`, `--format text\|json\|sarif\|html` | Output format; default `text` (`table` aliases `text`) |
| `-j`, `--json` / `-H`, `--html` | Shorthand for `--format json` / `--format html` |
| `-o`, `--out [path]` | Write output to an explicit file or smart default path instead of stdout |
| `-l`, `--lang en\|id` | Initial language for HTML output; default `en` |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter; default `auto` |
| `--cache-dir <path>` | Enrich the report from an existing local intel cache |
| `--offline` | Mark the report as explicitly offline; no source is uploaded in any mode |
| `--fail-on none\|phantom\|unused\|reachable` | Exit with code `1` when the selected finding is present |
| `--no-color` | Disable ANSI terminal colors |

Examples:

```bash
sieve scan . --offline
sieve scan . -j -o
sieve scan . --format json --out sieve-report.json
sieve scan . --format sarif --out sieve-report.sarif --fail-on phantom
sieve scan . -f html -l id -o report-id.html
sieve scan . --adapter next --no-color
```

`--cache-dir` is optional. When provided, scan enriches its report with reachability results from the local cache; it does not fetch advisory data.

### `trace` / `why` — shortest dependency paths and direct usages

```bash
sieve trace <package-name> [options]
sieve why <package-name> [options]
```

| Option | Description |
| :--- | :--- |
| `--dir <path>` | Repository directory; default `.` |
| `-w`, `--workspace <name-or-path>` (alias `--ws`) | Restrict output to a workspace |
| `-n`, `--max-paths <1..1000>` (alias `--limit`) | Maximum shortest paths; default `5` |
| `-f`, `--format text\|json` | Output format; default `text` |
| `-j`, `--json` | Shorthand for `--format json` |
| `-o`, `--out [path]` | Write output to a file |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve trace react
sieve why react --dir . -f json -n 2 -w apps/web
sieve trace lodash --workspace apps/web --max-paths 10 --format json
```

### `unused` — focused dependency findings

```bash
sieve unused [dir]
```

| Option | Description |
| :--- | :--- |
| `--include-dev` | Include devDependencies-only findings |
| `-f`, `--format text\|json` | Output format; default `text` |
| `-j`, `--json` | Shorthand for `--format json` |
| `-o`, `--out [path]` | Write output to a file |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--fail-on-unused` | Exit with code `1` if displayed `UNUSED` findings exist |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve unused .
sieve unused . --include-dev --format json
sieve unused . --fail-on-unused
sieve unused . -j -o
```

### `cycles` — dependency cycles

```bash
sieve cycles [dir]
```

| Option | Description |
| :--- | :--- |
| `-f`, `--format text\|json` | Output format; default `text` |
| `-j`, `--json` | Shorthand for `--format json` |
| `-o`, `--out [path]` | Write output to a file |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter |
| `--offline` | Mark the run as explicitly offline |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve cycles .
sieve cycles . -j
```

### `report` / `html` — editorial HTML, JSON, or SARIF

```bash
sieve report [dir]
sieve html [dir]     # alias of report
```

| Option | Description |
| :--- | :--- |
| `-o`, `--out [path]` | Write the report to an explicit or smart default file |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--theme light\|dark` | Initial HTML theme; default `light` |
| `--title <text>` | Custom HTML report title |
| `-f`, `--format html\|json\|sarif` | Output format; default `html` |
| `-j`, `--json` | Shorthand for `--format json` |
| `-H`, `--html` | Shorthand for `--format html` |
| `-l`, `--lang en\|id` | Initial HTML report language; default `en` |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter |
| `--cache-dir <path>` | Enrich from a local intel cache |
| `--offline` | Mark the report as explicitly offline |

```bash
sieve report . -o
sieve html . -l id -O
sieve report . --out sieve-report.html
sieve report . --out sieve-report-dark.html --theme dark --title "Release Audit"
sieve report . --format sarif --out sieve-report.sarif
sieve report . -j -o
```

HTML reports are self-contained and can be opened or printed to PDF without a network connection. The Findings Ledger includes a `Table View` / `Route Graph` switcher:

- The **Route Graph** lays out `WORKSPACE`, `DIRECT DEPENDENCIES`, `EVIDENCE / ADAPTER`, and `TRANSITIVE / CYCLES` columns as inline SVG with deterministic pagination. It supports status filters (`All`, `USED`, `CONFIG_OR_PLUGIN`, `UNUSED`, `PHANTOM`, `INDETERMINATE`, `Cycles`, `Duplicates`), node/path search, fit/zoom/pan controls, and a Node Inspector showing status, declared/resolved metadata, proof, shortest route, and evidence with a `Jump to table row` action.
- The masthead `EN | ID` switch translates the report UI in place without reloading, persists the choice in `localStorage` under `sieve-report-lang`, and starts in the language passed to `--lang`. Technical identifiers such as package names, paths, specifiers, lockfile/adapter names, versions, and status/proof enums remain untranslated.
- Printing hides interactive controls and graph panels and prints the tabular ledger with light editorial styling.

### `intel` — local OSV snapshot and SQLite cache

Sieve does not fetch OSV data. Obtain a snapshot separately, then import it from a local JSON file or directory.

```bash
sieve intel sync --from ./osv-snapshot --cache-dir .sieve
sieve intel status --cache-dir .sieve
```

`intel sync` options:

- `--from <path>` — required local OSV JSON snapshot file or directory.
- `--cache-dir <path>` — cache directory; default `.sieve`.
- `--format text\|json` — output format; default `text`.

`intel status` accepts `--cache-dir` and `--format text\|json`. The SQLite database is stored locally under the selected cache directory.

### `reach` — vulnerability reachability proofs

```bash
sieve reach [dir]
```

| Option | Description |
| :--- | :--- |
| `--advisory <id>` | Filter to one advisory ID |
| `--cache-dir <path>` | Local SQLite intel cache directory; default `.sieve` |
| `-f`, `--format text\|json\|sarif\|html` | Output format; default `text` |
| `-j`, `--json` / `-H`, `--html` | Shorthand for `--format json` / `--format html` |
| `-l`, `--lang en\|id` | Initial language for HTML report output; default `en` |
| `-o`, `--out [path]` | Write output to a file or smart default path |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter |
| `--offline` | Mark the run as explicitly offline |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve reach . --cache-dir .sieve --offline
sieve reach . --advisory OSV-EXAMPLE-0001 --format json --out reachability.json
sieve reach . -H -l id -o
```

Each proof is `REACHABLE`, `UNREACHABLE`, or `INDETERMINATE` and includes its reason and available call chain. Missing or invalid cache data is an input error; run `intel status` to inspect the local cache.

### `impact` — package API changes and affected call sites

```bash
sieve impact <package-name> <from> <to> [options]
```

`<from>` and `<to>` may each be a local package directory, `.d.ts` declaration file, `.tgz` tarball, or locally available version label. No registry fetch is performed by impact analysis.

| Option | Description |
| :--- | :--- |
| `--dir <path>` | Consumer repository whose call sites are mapped; default `.` |
| `-f`, `--format text\|json\|html` | Output format; default `text` |
| `-j`, `--json` / `-H`, `--html` | Shorthand for `--format json` / `--format html` |
| `-l`, `--lang en\|id` | Initial language for HTML report output; default `en` |
| `-o`, `--out [path]` | Write output to a file or smart default path |
| `-O`, `--open` | Open the written file locally (best effort) |
| `--adapter auto\|node\|react\|next\|expo` | Adapter used for the report envelope |
| `--offline` | Mark the report as explicitly offline |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve impact report-kit ./packages/report-kit-v1 ./packages/report-kit-v2 --dir .
sieve impact report-kit ./before.tgz ./after.tgz --dir . --format html --out impact.html
sieve impact report-kit ./before.tgz ./after.tgz --dir . -H -l id -o
```

### `ui` — local-only offline dashboard workbench (v1.1.0)

The `ui` command is included in both the v1.1.0 GitHub source release and the published `@zetilace/sieve@1.1.0` npm package.

```bash
sieve ui [--port <n>] [--cwd <path>] [--no-open]
```

Starts an offline dashboard on `127.0.0.1` (never `0.0.0.0`) with a per-run token in the session URL. The browser client is bundled locally, served over the loopback server with a self-only CSP, and makes no external requests or telemetry calls. Opening the session URL exchanges the token for an `HttpOnly; SameSite=Strict` cookie; `SIGINT`/`SIGTERM` shut down cleanly.

| Option | Description |
| :--- | :--- |
| `--port <n>` | Loopback port `0–65535`; default `0` chooses an ephemeral free port |
| `--cwd <path>` | Repository directory to serve (must contain `package.json`); default `.` |
| `--no-open` | Do not attempt to open the session URL in the default browser |

The workbench exposes the real registry of CLI commands with an Equivalent CLI preview, Table and interactive layered Route Graph result views, Inspector evidence, SSE Console, EN/ID and Light/Dark modes, responsive mobile navigation, and in-memory exports. Runs and logs are session-local. `ui` is powered by `@zetilace/sieve-ui`, installed as a dependency of `@zetilace/sieve`.

## 6. Exit codes and CI usage

| Code | Meaning |
| :---: | :--- |
| `0` | Command completed and any configured finding policy passed |
| `1` | Command completed, but a `--fail-on` or `--fail-on-unused` policy was triggered |
| `2` | Invalid arguments, missing input/manifest/cache, or unsupported binary lockfile |
| `3` | Unexpected internal runtime error |

Example CI step:

```bash
npm ci
npm exec --yes --package=@zetilace/sieve@1.1.0 -- sieve scan . \
  --offline --format sarif --out sieve.sarif --fail-on phantom
```

## 7. Optional MCP server

The MCP companion is a separate package and is not included in the core CLI dependency closure.

### Install and launch

```bash
# npm
npm install --save-dev @zetilace/sieve-mcp@1.1.0

# pnpm
pnpm add --save-dev @zetilace/sieve-mcp@1.1.0

# Yarn
yarn add --dev @zetilace/sieve-mcp@1.1.0

# Bun package manager
bun add --dev @zetilace/sieve-mcp@1.1.0
node ./node_modules/@zetilace/sieve-mcp/dist/index.js --version
```

The package provides `zsieve-mcp` and `sieve-mcp` binaries. The server communicates over **stdio**. Its root can be set with `--root <dir>` or `SIEVE_MCP_ROOT`; otherwise it uses the process working directory.

Run a locally installed MCP binary with the package manager used by the project:

```bash
# npm
npm exec -- zsieve-mcp --root "$PWD"

# pnpm
pnpm exec zsieve-mcp --root "$PWD"

# Yarn
yarn run zsieve-mcp --root "$PWD"

# Bun installation, Node.js runtime
node ./node_modules/@zetilace/sieve-mcp/dist/index.js --root "$PWD"
```

Generic MCP client configuration:

```json
{
  "mcpServers": {
    "sieve": {
      "command": "zsieve-mcp",
      "args": ["--root", "/absolute/path/to/project"]
    }
  }
}
```

Alternatively, launch through npm without a local MCP install:

```json
{
  "mcpServers": {
    "sieve": {
      "command": "npx",
      "args": ["--yes", "@zetilace/sieve-mcp@1.1.0", "--root", "/absolute/path/to/project"]
    }
  }
}
```

### Available tools

| Tool | Purpose |
| :--- | :--- |
| `sieve_scan` | Full graph and package-usage scan |
| `sieve_trace` | Shortest dependency paths and direct usages for a package |
| `sieve_unused` | `UNUSED`, `PHANTOM`, and `INDETERMINATE` findings |
| `sieve_reachability` | Reachability proofs from the local intel cache |
| `sieve_impact` | API change impact and affected call sites |

All tools are read-only, validate strict input schemas, return deterministic JSON, and constrain path inputs to the configured workspace. Absolute paths, traversal segments, missing paths, and symlink escapes are rejected.

## 8. Package-manager notes

- Use a supported Node.js version even if another tool is used to install packages.
- Yarn Plug'n'Play and strict package-manager isolation are supported where the manager exposes declared dependencies to Node's package resolution. If a PnP environment cannot expose a package binary, use `yarn run sieve` from the project or Yarn's `node` wrapper.
- For Bun, install with Bun but launch the CLI using Node.js as shown above.
- On Android/Termux ARM64, use v1.0.1 or later. The latest published npm and GitHub source release is v1.1.0; the npm `lts` dist-tag remains v1.0.2. Do not install the older v1.0.0 release on that platform; it included a WASI dependency with incompatible CPU metadata.
- For troubleshooting, capture `node --version`, package-manager version, OS/CPU (`node -p '`${process.platform}/${process.arch}`'`), the exact install command, and the complete error output.

## 9. Build and verify from source

For contributors working from a repository checkout:

```bash
git clone https://github.com/theaeltra/Zetilace-Sieve.git
cd Zetilace-Sieve
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
node packages/cli/dist/index.js scan . --offline --format json
node packages/mcp/dist/index.js --help
```

See [CONTRIBUTING.md](../CONTRIBUTING.md) for development standards and repository invariants.
