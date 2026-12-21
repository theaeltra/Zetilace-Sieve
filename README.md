# Zetilace Sieve

> **From declared packages to proven reachability.**  
> Deterministic, local-first dependency intelligence for the TypeScript and JavaScript ecosystem — built by **Zetilace** (*Labs × Systems*). *From First Logic to Infinite Scale.*

[![Release: v1.1.0](https://img.shields.io/badge/release-v1.1.0-D97757?style=flat-square)](https://github.com/theaeltra/Zetilace-Sieve/releases/tag/v1.1.0)
[![Ecosystem: TypeScript / JavaScript](https://img.shields.io/badge/ecosystem-TypeScript_%2F_JavaScript-191919?style=flat-square)](#supported-ecosystems)
[![Mode: Local-first](https://img.shields.io/badge/mode-local--first_%2F_offline-5C5A55?style=flat-square)](#privacy-and-offline-guarantee)
[![License: MIT](https://img.shields.io/badge/license-MIT-2E5A44?style=flat-square)](LICENSE)

---

## Overview

Reading a manifest or running a flat vulnerability scanner rarely tells engineers what is actually happening in a codebase. **Zetilace Sieve** maps dependency graphs, inspects source usage, and analyzes vulnerable call paths using deterministic, verifiable evidence—not opaque risk scores.

Sieve helps answer:

1. Is each declared dependency actually used, and where?
2. How do transitive dependencies, cycles, and duplicate versions shape the graph?
3. Can a known vulnerability reach application code from a real entry point?
4. Which application call sites are affected by a dependency API change?

## Core findings

| Status | Meaning |
| :--- | :--- |
| `USED` | Proven source reference, such as a static import, re-export, `require()`, or JSX runtime use |
| `CONFIG_OR_PLUGIN` | Recognized through framework configuration, plugins, scripts, or tooling conventions |
| `INTERNAL_WORKSPACE` | A package belonging to the same monorepo |
| `UNUSED` | Declared but with no proven reference or dynamic ambiguity |
| `PHANTOM` | Imported by source code but not declared by that workspace |
| `INDETERMINATE` | Static analysis cannot safely decide, for example because of dynamic loading or opaque native linking |

Vulnerability reachability uses explicit `REACHABLE`, `UNREACHABLE`, and `INDETERMINATE` proofs. API changes are reported as `REMOVED`, `ADDED`, `SIGNATURE_CHANGED`, or `TYPE_INCOMPATIBLE`, with affected call-site locations where found.

## Supported ecosystems

Sieve analyzes JavaScript and TypeScript repositories, including:

- Node.js projects and npm, pnpm, Yarn, and Bun workspaces.
- React applications built with Vite or similar SPA tooling.
- Next.js App Router and Pages Router projects.
- React Native and Expo projects, including platform-specific extensions and config plugins.
- npm `package-lock.json` v2/v3, pnpm lockfiles, Yarn Classic/Berry lockfiles, and text `bun.lock` files.

Binary `bun.lockb` files are not supported; Sieve reports an explicit input error rather than guessing.

## Capabilities

- Deterministic dependency graph, shortest dependency paths, cycle detection, and duplicate-version reporting.
- AST-based package usage analysis with file and line evidence.
- Framework-aware entry points, configuration/plugin evidence, and Next.js client/server boundaries.
- Offline OSV snapshot import into a local SQLite cache.
- Vulnerability reachability proofs from application entry points.
- `.d.ts` public API comparison and affected call-site mapping.
- Canonical JSON, SARIF 2.1.0, terminal, and standalone offline HTML reports.
- Interactive HTML **Route Graph** with pan/zoom, status/search filters, node inspector, and print-ready table view.
- Live **EN / ID** language switching inside the HTML report (initial language via `--lang en|id`).
- Short CLI commands and aliases (`sieve`, `zsieve`, `zs`; `why`, `html`, `cycles`), compact flags (`-j`, `-H`, `-f`, `-o`, `-l`, `-O`), and smart output defaults under `.sieve/`.
- Local-only offline **dashboard workbench** (`zsieve ui` / `@zetilace/sieve-ui`): loopback `127.0.0.1` server with per-run token, registry-driven command rail, Equivalent CLI preview, Table/Route Graph result views, inspector, SSE console, EN/ID and Light/Dark modes, and zero external assets or telemetry.
- Optional read-only MCP server for coding agents.

## Privacy and offline guarantee

- **No telemetry:** Sieve does not collect analytics or phone-home metrics.
- **No source upload:** Manifests, lockfiles, source files, and local intel snapshots remain on the user's machine or CI runner.
- **Local analysis:** Sieve commands analyze local repository data. The optional `--offline` flag marks the report as explicitly offline; intel snapshots are provided by the user from local files.
- **Self-contained HTML:** Reports use inline assets and do not load external CDNs, fonts, or scripts.
- **Deterministic output:** Identical inputs produce byte-identical JSON, apart from explicitly requested volatile metadata.
- **Honest uncertainty:** Dynamic code and unresolved analysis are reported as `INDETERMINATE`, never guessed as safe or unused.

## Release and documentation

Latest GitHub source and npm release: **v1.1.0**, for all supported platforms (macOS, Linux, Windows, and Android/Termux ARM64). It adds the local-only offline dashboard workbench (`zsieve ui` / `@zetilace/sieve-ui`), the interactive layered Route Graph, and package hygiene updates while retaining the v1.0.2 capabilities. The `latest` npm dist-tag points to **1.1.0**; the `lts` dist-tag remains **1.0.2**. The JSON contract remains `schemaVersion: 1.0.0`.

- [Installation and complete command guide](docs/INSTALLATION_AND_USAGE.md)
- [Product specification](docs/SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Canonical JSON schema](docs/SCHEMA.md)
- [HTML report design system](docs/DESIGN_SYSTEM.md)
- [Reproducible teardown methodology](docs/TEARDOWN_METHODOLOGY.md)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

## Monorepo layout

```text
packages/
├── graph/          # Dependency manifests, lockfiles, and graph engine
├── analyzer/       # AST usage analysis and framework adapters
├── intel/          # Offline OSV intelligence and local SQLite cache
├── reachability/   # Vulnerability reachability proofs
├── impact/         # Public API diff and call-site impact mapping
├── reporter/       # JSON, SARIF, terminal, and HTML reports
├── cli/            # @zetilace/sieve (sieve / zsieve / zs)
├── sieve-ui/       # @zetilace/sieve-ui (local-only offline dashboard workbench)
├── mcp/             # Optional isolated read-only MCP server
└── resolver-wasi/   # Android-only optional resolver fallback

fixtures/            # Deterministic minimal repositories for tests
docs/                # Product, architecture, schema, design, and usage docs
.github/workflows/   # CI verification
```

## Engineering principles

- **First-principles clarity:** prefer evidence chains (`file → line → specifier → package`) over black-box scoring.
- **Quiet craftsmanship:** keep the runtime dependency tree focused and output calm.
- **Built for compounding scale:** keep package boundaries and schema contracts composable.
- **Open and accountable:** deterministic results, offline capability, and explicit uncertainty.

## Contact

Built under **Zetilace** — *From First Logic to Infinite Scale.*

Website: [zetilace.vercel.app](https://zetilace.vercel.app/) · GitHub: [@theaeltra](https://github.com/theaeltra) · LinkedIn: [Zetilace](https://linkedin.com/company/zetilace) · Email: `zetilace-hq@gmail.com`

## License

Released under the **MIT License**. Copyright (c) 2026 Zetilace Group. See [LICENSE](LICENSE) for full terms.
