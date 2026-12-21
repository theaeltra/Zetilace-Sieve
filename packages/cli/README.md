# `@zetilace/sieve`

Deterministic, local-first dependency intelligence for the TypeScript and JavaScript ecosystem. This package provides the `zsieve`, `sieve`, and `zs` command-line binaries.

> **From declared packages to proven reachability.** Built by **Zetilace** (_Labs × Systems_).

## Install

Requires **Node.js `>=22.18.0`**. Install into the repository you want to analyze:

```bash
# npm
npm install --save-dev @zetilace/sieve
npm exec -- sieve --version

# pnpm
pnpm add -D @zetilace/sieve
pnpm exec sieve --version

# Yarn
yarn add -D @zetilace/sieve
yarn run sieve --version

# Bun package manager (run the CLI with Node.js, not Bun)
bun add --dev @zetilace/sieve
node ./node_modules/@zetilace/sieve/dist/index.js --version
```

Run once without saving a dependency:

```bash
npm exec --yes --package=@zetilace/sieve -- sieve --version
pnpm dlx @zetilace/sieve --version
yarn dlx @zetilace/sieve --version
```

The CLI exposes three equivalent binaries: `sieve`, `zsieve`, and `zs`. Use `zsieve` or `zs` if another installed tool already uses the name `sieve`.

## Quick start

```bash
# Scan the current repository
sieve

# Scan with deterministic JSON output
sieve -j

# Write an offline standalone HTML report to .sieve/report.html
sieve report . -o

# Trace dependency paths and source usages (alias: why)
sieve why react --dir . -f json -n 2

# Focused unused/phantom findings
sieve unused .

# List dependency cycles
sieve cycles .

# Launch the local-only offline dashboard workbench
sieve ui --cwd . --no-open
```

Use `sieve <command> --help` for the exact options of the installed version.

## Commands

| Command                                            | Purpose                                                                                                                                                                                                                           |
| :------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sieve [dir]` / `sieve scan [dir]`                 | Build the dependency graph, analyze source usage, and emit deterministic findings (`text`, `json`, `sarif`, or `html`). Supports `--fail-on none\|phantom\|unused\|reachable` and optional `--cache-dir` reachability enrichment. |
| `sieve trace <pkg>` / `sieve why <pkg>`            | Show shortest dependency paths and direct source usages for one package. Narrow with `--workspace` or `--max-paths`.                                                                                                              |
| `sieve unused [dir]`                               | List unused dependencies, optionally including devDependencies (`--include-dev`) and failing CI with `--fail-on-unused`.                                                                                                          |
| `sieve cycles [dir]`                               | List dependency cycles from the lockfile graph.                                                                                                                                                                                   |
| `sieve report [dir]` / `sieve html [dir]`          | Render a standalone HTML report, JSON report, or SARIF report. `--lang en\|id` selects the initial HTML report language and `--theme light\|dark` selects the initial theme.                                                      |
| `sieve reach [dir]`                                | Produce `REACHABLE`, `UNREACHABLE`, or `INDETERMINATE` proofs from framework entry points using a local OSV snapshot cache.                                                                                                       |
| `sieve impact <pkg> <from> <to>`                   | Diff a package's public `.d.ts` API surface and map affected call sites in the consumer repository.                                                                                                                               |
| `sieve intel sync --from <path>`                   | Import a local OSV snapshot into the local SQLite intel cache. No network fetch is performed.                                                                                                                                     |
| `sieve intel status`                               | Inspect the local intel cache status.                                                                                                                                                                                             |
| `sieve ui [--port <n>] [--cwd <path>] [--no-open]` | Serve the local-only offline dashboard workbench on `127.0.0.1` with a per-run token. Powered by the `@zetilace/sieve-ui` dependency.                                                                                             |

### Inputs and formats

- Supported repositories: Node.js projects, npm/pnpm/Yarn/Bun workspaces, React/Vite SPAs, Next.js App Router and Pages Router, React Native, and Expo projects.
- Supported lockfiles: npm `package-lock.json` v2/v3, pnpm lockfiles, Yarn Classic/Berry lockfiles, and text `bun.lock`. Binary `bun.lockb` is rejected with an explicit input error.
- Report formats: `text` (`table` aliases `text`), `json`, `html`, and `sarif` where supported by the command.
- JSON report contract: `schemaVersion: "1.0.0"`. Output is deterministic and byte-identical for identical inputs.
- Statuses are explicit evidence states, not opaque risk scores: `USED`, `CONFIG_OR_PLUGIN`, `INTERNAL_WORKSPACE`, `UNUSED`, `PHANTOM`, and `INDETERMINATE`. Dynamic imports, dynamic requires, `eval()`, and dynamic code generation are reported as `INDETERMINATE` rather than guessed.
- Bare `-o` / `--out` writes `report.html`, `report.json`, `report.sarif`, or `report.txt` under `.sieve/` according to the selected format. `-O` / `--open` opens the written file locally on a best-effort basis and is skipped in CI/tests.

## Exit codes

| Code | Meaning                                                                         |
| :--: | :------------------------------------------------------------------------------ |
| `0`  | Command completed and any configured finding policy passed                      |
| `1`  | A `--fail-on` or `--fail-on-unused` policy was triggered                        |
| `2`  | Invalid arguments, missing input/manifest/cache, or unsupported binary lockfile |
| `3`  | Unexpected internal runtime error                                               |

## Privacy and offline guarantees

- **No telemetry:** Sieve never collects analytics or sends usage data.
- **No source upload:** Manifests, lockfiles, source files, and local intel snapshots stay on the machine or CI runner.
- **No registry or advisory fetches:** All analysis runs locally. OSV data is imported from a user-provided local snapshot.
- **Self-contained reports:** HTML reports use inline CSS/JS with no external CDNs, fonts, or scripts. The `ui` workbench serves assets only from its local `127.0.0.1` server and sends no telemetry.

## Documentation

- [Installation and full usage guide](https://github.com/theaeltra/Zetilace-Sieve/blob/main/docs/INSTALLATION_AND_USAGE.md)
- [Product specification](https://github.com/theaeltra/Zetilace-Sieve/blob/main/docs/SPEC.md)
- [Architecture](https://github.com/theaeltra/Zetilace-Sieve/blob/main/docs/ARCHITECTURE.md)
- [Canonical JSON schema](https://github.com/theaeltra/Zetilace-Sieve/blob/main/docs/SCHEMA.md)
- [Changelog](https://github.com/theaeltra/Zetilace-Sieve/blob/main/CHANGELOG.md)
- [Security policy](https://github.com/theaeltra/Zetilace-Sieve/blob/main/SECURITY.md)

## License

MIT © 2026 Zetilace Group. See [LICENSE](https://github.com/theaeltra/Zetilace-Sieve/blob/main/LICENSE).
