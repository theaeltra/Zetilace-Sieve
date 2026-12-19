# Installation and Usage Guide

This guide covers installation and command usage for **Zetilace Sieve v1.0.1** with npm, pnpm, Yarn, and Bun, plus the optional MCP server.

- CLI package: [`@zetilace/sieve`](https://www.npmjs.com/package/@zetilace/sieve)
- MCP package: [`@zetilace/sieve-mcp`](https://www.npmjs.com/package/@zetilace/sieve-mcp)
- Source and releases: <https://github.com/theaeltra/Zetilace-Sieve>

## 1. Requirements and runtime notes

- **Node.js `>=22.18.0`** is required to run Sieve. Use Node.js as the execution runtime, including when Bun is used to install packages.
- Supported package managers for installation: npm, pnpm, Yarn, and Bun.
- Sieve is local-first. It does not upload project files or make network requests during analysis. Package managers need registry access to install the published packages; OSV data is imported separately from a local snapshot.
- Android/Termux ARM64 is supported starting with v1.0.1. The analyzer uses an optional Android-only WASI resolver fallback when the native resolver cannot load.
- The JSON report contract remains `schemaVersion: "1.0.0"` across package release `1.0.1`.

Check the active runtime before installing:

```bash
node --version
```

## 2. Install the CLI

Install Sieve locally in the repository you want to analyze. Pinning `1.0.1` makes the setup reproducible; omit `@1.0.1` if you intentionally want the current `latest` release.

### npm

```bash
npm install --save-dev @zetilace/sieve@1.0.1
npm exec -- sieve --version
```

### pnpm

```bash
pnpm add --save-dev @zetilace/sieve@1.0.1
pnpm exec sieve --version
```

### Yarn

```bash
yarn add --dev @zetilace/sieve@1.0.1
yarn run sieve --version
```

### Bun package manager

Bun can install the package, while Node.js remains the supported runtime for execution:

```bash
bun add --dev @zetilace/sieve@1.0.1
node ./node_modules/@zetilace/sieve/dist/index.js --version
```

### Run once without saving a dependency

These commands download the CLI into the package manager's temporary execution cache:

```bash
# npm
npm exec --yes --package=@zetilace/sieve@1.0.1 -- sieve --version

# pnpm
pnpm dlx @zetilace/sieve@1.0.1 --version

# Yarn
yarn dlx @zetilace/sieve@1.0.1 --version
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

The CLI exposes two equivalent binaries: `sieve` and `zsieve`. Use `zsieve` if another installed tool already uses the name `sieve`. The command examples below use `sieve` as shorthand; prefix it with the package-manager runner above when it is installed locally.

## 3. First scan

Run commands from the repository root, or pass its path as the final positional argument:

```bash
# Human-readable summary
npm exec -- sieve scan .

# Explicitly mark the run offline and write deterministic JSON
npm exec -- sieve scan . --offline --format json --out .sieve/report.json

# Run against another repository
npm exec -- sieve scan ../another-project --offline
```

The scan reads the manifest, supported lockfile, workspace layout, source files, and framework configuration. Output paths are repository-relative POSIX paths.

## 4. CLI commands

Use `sieve <command> --help` (or `zsieve <command> --help`) for the installed version's exact option list.

### `scan` — dependency graph and source usage

```bash
sieve scan [dir]
```

| Option | Description |
| :--- | :--- |
| `--format text\|json\|sarif\|html` | Output format; default `text` |
| `--out <path>` | Write output to a file instead of stdout |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter; default `auto` |
| `--cache-dir <path>` | Enrich the report from an existing local intel cache |
| `--offline` | Mark the report as explicitly offline; no source is uploaded in any mode |
| `--fail-on none\|phantom\|unused\|reachable` | Exit with code `1` when the selected finding is present |
| `--no-color` | Disable ANSI terminal colors |

Examples:

```bash
sieve scan . --offline
sieve scan . --format json --out sieve-report.json
sieve scan . --format sarif --out sieve-report.sarif --fail-on phantom
sieve scan . --adapter next --no-color
```

`--cache-dir` is optional. When provided, scan enriches its report with reachability results from the local cache; it does not fetch advisory data.

### `trace` — shortest dependency paths and direct usages

```bash
sieve trace <package-name> [options]
```

| Option | Description |
| :--- | :--- |
| `--dir <path>` | Repository directory; default `.` |
| `--workspace <name-or-path>` | Restrict output to a workspace |
| `--max-paths <1..1000>` | Maximum shortest paths; default `5` |
| `--format text\|json` | Output format; default `text` |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve trace react
sieve trace lodash --workspace apps/web --max-paths 10 --format json
```

### `unused` — focused dependency findings

```bash
sieve unused [dir]
```

| Option | Description |
| :--- | :--- |
| `--include-dev` | Include devDependencies-only findings |
| `--format text\|json` | Output format; default `text` |
| `--fail-on-unused` | Exit with code `1` if displayed `UNUSED` findings exist |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve unused .
sieve unused . --include-dev --format json
sieve unused . --fail-on-unused
```

### `report` — editorial HTML, JSON, or SARIF

```bash
sieve report [dir]
```

| Option | Description |
| :--- | :--- |
| `--out <path>` | Write the report to a file |
| `--theme light\|dark` | Initial HTML theme; default `light` |
| `--title <text>` | Custom HTML report title |
| `--format html\|json\|sarif` | Output format; default `html` |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter |
| `--cache-dir <path>` | Enrich from a local intel cache |
| `--offline` | Mark the report as explicitly offline |

```bash
sieve report . --out sieve-report.html
sieve report . --out sieve-report-dark.html --theme dark --title "Release Audit"
sieve report . --format sarif --out sieve-report.sarif
```

HTML reports are self-contained and can be opened or printed to PDF without a network connection.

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
| `--format text\|json\|sarif\|html` | Output format; default `text` |
| `--out <path>` | Write output to a file |
| `--adapter auto\|node\|react\|next\|expo` | Select framework adapter |
| `--offline` | Mark the run as explicitly offline |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve reach . --cache-dir .sieve --offline
sieve reach . --advisory OSV-EXAMPLE-0001 --format json --out reachability.json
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
| `--format text\|json\|html` | Output format; default `text` |
| `--out <path>` | Write output to a file |
| `--adapter auto\|node\|react\|next\|expo` | Adapter used for the report envelope |
| `--offline` | Mark the report as explicitly offline |
| `--no-color` | Disable ANSI terminal colors |

```bash
sieve impact report-kit ./packages/report-kit-v1 ./packages/report-kit-v2 --dir .
sieve impact report-kit ./before.tgz ./after.tgz --dir . --format html --out impact.html
```

## 5. Exit codes and CI usage

| Code | Meaning |
| :---: | :--- |
| `0` | Command completed and any configured finding policy passed |
| `1` | Command completed, but a `--fail-on` or `--fail-on-unused` policy was triggered |
| `2` | Invalid arguments, missing input/manifest/cache, or unsupported binary lockfile |
| `3` | Unexpected internal runtime error |

Example CI step:

```bash
npm ci
npm exec --yes --package=@zetilace/sieve@1.0.1 -- sieve scan . \
  --offline --format sarif --out sieve.sarif --fail-on phantom
```

## 6. Optional MCP server

The MCP companion is a separate package and is not included in the core CLI dependency closure.

### Install and launch

```bash
# npm
npm install --save-dev @zetilace/sieve-mcp@1.0.1

# pnpm
pnpm add --save-dev @zetilace/sieve-mcp@1.0.1

# Yarn
yarn add --dev @zetilace/sieve-mcp@1.0.1

# Bun package manager
bun add --dev @zetilace/sieve-mcp@1.0.1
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
      "args": ["--yes", "@zetilace/sieve-mcp@1.0.1", "--root", "/absolute/path/to/project"]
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

## 7. Package-manager notes

- Use a supported Node.js version even if another tool is used to install packages.
- Yarn Plug'n'Play and strict package-manager isolation are supported where the manager exposes declared dependencies to Node's package resolution. If a PnP environment cannot expose a package binary, use `yarn run sieve` from the project or Yarn's `node` wrapper.
- For Bun, install with Bun but launch the CLI using Node.js as shown above.
- On Android/Termux ARM64, use v1.0.1 or later. Do not install the older v1.0.0 release on that platform; it included a WASI dependency with incompatible CPU metadata.
- For troubleshooting, capture `node --version`, package-manager version, OS/CPU (`node -p '`${process.platform}/${process.arch}`'`), the exact install command, and the complete error output.

## 8. Build and verify from source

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
