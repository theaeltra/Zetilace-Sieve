import type {
  CliBinary,
  CommandCategory,
  CommandCategoryId,
  CommandDefinition,
  CommandId,
  CommandOption,
  LocalizedText,
} from "./types.js";

const loc = (en: string, id: string): LocalizedText => ({ en, id });

/** Supported CLI binary names; `zsieve` is canonical for generated commands. */
export const CLI_BINARIES = ["zsieve", "sieve", "zs"] as const satisfies readonly CliBinary[];

/** Dashboard menu groups for the real CLI command surface. */
export const COMMAND_CATEGORIES = [
  {
    id: "inventory",
    label: loc("Inventory", "Inventaris"),
    description: loc(
      "Scan and classify declared versus effective dependencies.",
      "Pindai dan klasifikasikan dependensi deklarasi versus efektif.",
    ),
  },
  {
    id: "evidence",
    label: loc("Evidence", "Bukti"),
    description: loc(
      "Trace proof chains and direct code usages.",
      "Lacak rantai bukti dan penggunaan kode langsung.",
    ),
  },
  {
    id: "intelligence",
    label: loc("Intelligence", "Intelijen"),
    description: loc(
      "Offline vulnerability, reachability, and API change analysis.",
      "Analisis kerentanan offline, keterjangkauan, dan perubahan API.",
    ),
  },
  {
    id: "output",
    label: loc("Output", "Keluaran"),
    description: loc(
      "Render standalone reports for local review and sharing.",
      "Render laporan mandiri untuk tinjauan dan berbagi lokal.",
    ),
  },
] as const satisfies readonly CommandCategory[];

const FORMAT_DESCRIPTION = loc(
  "Output format (alias: table for text)",
  "Format keluaran (alias: table untuk text)",
);
const ADAPTER_DESCRIPTION = loc("Framework adapter selection", "Pemilihan adapter framework");
const CACHE_ENRICH_DESCRIPTION = loc(
  "Local SQLite intel cache directory for reachability enrichment",
  "Direktori cache intel SQLite lokal untuk pengayaan keterjangkauan",
);
const OPEN_DESCRIPTION = loc(
  "Open the written file locally",
  "Buka berkas yang ditulis secara lokal",
);
const COLOR_NEGATIVE_DESCRIPTION = loc(
  "Disable ANSI color output",
  "Nonaktifkan keluaran warna ANSI",
);

/**
 * Single source of truth for every real `zsieve` leaf command, option, default,
 * enum, constraint, and localized label. `surface: "cli-only"` options have
 * terminal or file side effects and are intentionally excluded from UI runs.
 */
export const COMMAND_REGISTRY = [
  {
    id: "scan",
    commandPath: ["scan"],
    aliases: [],
    category: "inventory",
    label: loc("Dependency Scan", "Pemindaian Dependensi"),
    description: loc(
      "Run a full dependency graph + usage scan",
      "Jalankan pemindaian graf dependensi + penggunaan secara penuh",
    ),
    positionals: [
      {
        kind: "positional",
        key: "dir",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: false,
        defaultValue: ".",
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc("Repository directory to scan", "Direktori repositori untuk dipindai"),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json", "sarif", "html"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--html", value: "html" },
          { spelling: "--sarif", value: "sarif" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
          { spelling: "-H", value: "html" },
        ],
        label: loc("Format", "Format"),
        description: FORMAT_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        valueOptional: true,
        label: loc("Output File", "Berkas Keluaran"),
        description: loc(
          "Write rendered output to a file (bare -o uses .sieve/report.<ext>)",
          "Tulis keluaran terender ke berkas (tanpa nilai, -o memakai .sieve/report.<ext>)",
        ),
      },
      {
        kind: "flag",
        key: "adapter",
        flag: "adapter",
        valueType: "enum",
        choices: ["auto", "node", "react", "next", "expo"],
        defaultValue: "auto",
        required: false,
        surface: "run",
        label: loc("Framework Adapter", "Adapter Framework"),
        description: ADAPTER_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "cacheDir",
        flag: "cache-dir",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "run",
        label: loc("Intel Cache Directory", "Direktori Cache Intel"),
        description: CACHE_ENRICH_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "offline",
        flag: "offline",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "run",
        label: loc("Offline", "Offline"),
        description: loc(
          "Mark the scan as explicitly offline (no network access is ever performed)",
          "Tandai pemindaian sebagai offline eksplisit (tidak ada akses jaringan yang dilakukan)",
        ),
      },
      {
        kind: "flag",
        key: "failOn",
        flag: "fail-on",
        valueType: "enum",
        choices: ["none", "phantom", "unused", "reachable"],
        defaultValue: "none",
        required: false,
        surface: "cli-only",
        label: loc("Fail On Finding", "Gagal Saat Temuan"),
        description: loc(
          "Exit with code 1 when this finding class is present",
          "Keluar dengan kode 1 bila kelas temuan ini ada",
        ),
      },
      {
        kind: "flag",
        key: "lang",
        flag: "lang",
        valueType: "enum",
        choices: ["en", "id"],
        defaultValue: "en",
        required: false,
        surface: "run",
        aliases: { short: ["l"] },
        label: loc("Report Language", "Bahasa Laporan"),
        description: loc("Language for HTML report output", "Bahasa untuk keluaran laporan HTML"),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Output", "Buka Keluaran"),
        description: loc(
          "Open the written file locally (uses smart default path without --out)",
          "Buka berkas yang ditulis secara lokal (memakai jalur bawaan pintar tanpa --out)",
        ),
      },
      {
        kind: "flag",
        key: "color",
        flag: "color",
        valueType: "boolean",
        defaultValue: true,
        required: false,
        surface: "cli-only",
        negativeFlag: "no-color",
        label: loc("Color", "Warna"),
        description: COLOR_NEGATIVE_DESCRIPTION,
      },
    ],
  },
  {
    id: "trace",
    commandPath: ["trace"],
    aliases: ["why"],
    category: "evidence",
    label: loc("Trace Package", "Lacak Paket"),
    description: loc(
      "Show shortest dependency paths and direct code usages for a package",
      "Tampilkan jalur dependensi terpendek dan penggunaan kode langsung untuk sebuah paket",
    ),
    positionals: [
      {
        kind: "positional",
        key: "pkg",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: true,
        surface: "run",
        label: loc("Package", "Paket"),
        description: loc("Package name to trace", "Nama paket yang dilacak"),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "dir",
        flag: "dir",
        valueType: "string",
        minLength: 1,
        defaultValue: ".",
        required: false,
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc("Repository directory", "Direktori repositori"),
      },
      {
        kind: "flag",
        key: "workspace",
        flag: "workspace",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "run",
        aliases: { short: ["w"], long: ["ws"] },
        label: loc("Workspace", "Workspace"),
        description: loc(
          "Restrict tracing to a workspace name or relative path (optional)",
          "Batasi pelacakan ke nama workspace atau jalur relatif (opsional)",
        ),
      },
      {
        kind: "flag",
        key: "maxPaths",
        flag: "max-paths",
        valueType: "integer",
        min: 1,
        max: 1000,
        defaultValue: 5,
        required: false,
        surface: "run",
        aliases: { short: ["n"], long: ["limit"] },
        label: loc("Maximum Paths", "Jalur Maksimum"),
        description: loc(
          "Maximum shortest paths to return (1–1000)",
          "Jumlah maksimum jalur terpendek yang dikembalikan (1–1000)",
        ),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
        ],
        label: loc("Format", "Format"),
        description: FORMAT_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        valueOptional: true,
        label: loc("Output File", "Berkas Keluaran"),
        description: loc(
          "Write rendered output to a file (bare -o uses .sieve/report.<ext>)",
          "Tulis keluaran terender ke berkas (tanpa nilai, -o memakai .sieve/report.<ext>)",
        ),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Output", "Buka Keluaran"),
        description: OPEN_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "color",
        flag: "color",
        valueType: "boolean",
        defaultValue: true,
        required: false,
        surface: "cli-only",
        negativeFlag: "no-color",
        label: loc("Color", "Warna"),
        description: COLOR_NEGATIVE_DESCRIPTION,
      },
    ],
  },
  {
    id: "unused",
    commandPath: ["unused"],
    aliases: [],
    category: "inventory",
    label: loc("Unused & Phantom", "Tidak Terpakai & Phantom"),
    description: loc(
      "List unused declared, phantom, and indeterminate packages",
      "Daftar paket deklarasi tidak terpakai, phantom, dan indeterminate",
    ),
    positionals: [
      {
        kind: "positional",
        key: "dir",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: false,
        defaultValue: ".",
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc("Repository directory to inspect", "Direktori repositori untuk diperiksa"),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "includeDev",
        flag: "include-dev",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "run",
        label: loc("Include Dev Findings", "Sertakan Temuan Dev"),
        description: loc(
          "Include devDependencies-only findings",
          "Sertakan temuan yang hanya berasal dari devDependencies",
        ),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
        ],
        label: loc("Format", "Format"),
        description: FORMAT_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        label: loc("Output File", "Berkas Keluaran"),
        description: loc("Write rendered output to a file", "Tulis keluaran terender ke berkas"),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Output", "Buka Keluaran"),
        description: OPEN_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "failOnUnused",
        flag: "fail-on-unused",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        label: loc("Fail On Unused", "Gagal Saat Tidak Terpakai"),
        description: loc(
          "Exit with code 1 when UNUSED findings are present",
          "Keluar dengan kode 1 bila temuan UNUSED ada",
        ),
      },
      {
        kind: "flag",
        key: "color",
        flag: "color",
        valueType: "boolean",
        defaultValue: true,
        required: false,
        surface: "cli-only",
        negativeFlag: "no-color",
        label: loc("Color", "Warna"),
        description: COLOR_NEGATIVE_DESCRIPTION,
      },
    ],
  },
  {
    id: "cycles",
    commandPath: ["cycles"],
    aliases: [],
    category: "inventory",
    label: loc("Dependency Cycles", "Siklus Dependensi"),
    description: loc(
      "List dependency cycles found in the repository lockfile graph",
      "Daftar siklus dependensi yang ditemukan dalam graf lockfile repositori",
    ),
    positionals: [
      {
        kind: "positional",
        key: "dir",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: false,
        defaultValue: ".",
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc("Repository directory to inspect", "Direktori repositori untuk diperiksa"),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
        ],
        label: loc("Format", "Format"),
        description: FORMAT_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        label: loc("Output File", "Berkas Keluaran"),
        description: loc("Write rendered output to a file", "Tulis keluaran terender ke berkas"),
      },
      {
        kind: "flag",
        key: "adapter",
        flag: "adapter",
        valueType: "enum",
        choices: ["auto", "node", "react", "next", "expo"],
        defaultValue: "auto",
        required: false,
        surface: "run",
        label: loc("Framework Adapter", "Adapter Framework"),
        description: ADAPTER_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "offline",
        flag: "offline",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "run",
        label: loc("Offline", "Offline"),
        description: loc(
          "Mark the scan as explicitly offline",
          "Tandai pemindaian sebagai offline eksplisit",
        ),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Output", "Buka Keluaran"),
        description: OPEN_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "color",
        flag: "color",
        valueType: "boolean",
        defaultValue: true,
        required: false,
        surface: "cli-only",
        negativeFlag: "no-color",
        label: loc("Color", "Warna"),
        description: COLOR_NEGATIVE_DESCRIPTION,
      },
    ],
  },
  {
    id: "report",
    commandPath: ["report"],
    aliases: ["html"],
    category: "output",
    label: loc("Editorial Report", "Laporan Editorial"),
    description: loc(
      "Generate a standalone offline editorial HTML report (or JSON/SARIF)",
      "Hasilkan laporan HTML editorial offline mandiri (atau JSON/SARIF)",
    ),
    positionals: [
      {
        kind: "positional",
        key: "dir",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: false,
        defaultValue: ".",
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc(
          "Repository directory to analyze",
          "Direktori repositori untuk dianalisis",
        ),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        valueOptional: true,
        label: loc("Output File", "Berkas Keluaran"),
        description: loc(
          "Write the report to a file (bare -o uses .sieve/report.<ext>)",
          "Tulis laporan ke berkas (tanpa nilai, -o memakai .sieve/report.<ext>)",
        ),
      },
      {
        kind: "flag",
        key: "theme",
        flag: "theme",
        valueType: "enum",
        choices: ["light", "dark"],
        defaultValue: "light",
        required: false,
        surface: "run",
        label: loc("HTML Palette", "Palet HTML"),
        description: loc("Initial HTML palette", "Palet HTML awal"),
      },
      {
        kind: "flag",
        key: "title",
        flag: "title",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "run",
        label: loc("Report Title", "Judul Laporan"),
        description: loc("Editorial report title", "Judul laporan editorial"),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["html", "json", "sarif"],
        defaultValue: "html",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--html", value: "html" },
          { spelling: "--sarif", value: "sarif" },
          { spelling: "-j", value: "json" },
          { spelling: "-H", value: "html" },
        ],
        label: loc("Format", "Format"),
        description: loc("Output format", "Format keluaran"),
      },
      {
        kind: "flag",
        key: "lang",
        flag: "lang",
        valueType: "enum",
        choices: ["en", "id"],
        defaultValue: "en",
        required: false,
        surface: "run",
        aliases: { short: ["l"] },
        label: loc("Report Language", "Bahasa Laporan"),
        description: loc("Report language (EN or ID)", "Bahasa laporan (EN atau ID)"),
      },
      {
        kind: "flag",
        key: "adapter",
        flag: "adapter",
        valueType: "enum",
        choices: ["auto", "node", "react", "next", "expo"],
        defaultValue: "auto",
        required: false,
        surface: "run",
        label: loc("Framework Adapter", "Adapter Framework"),
        description: ADAPTER_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "cacheDir",
        flag: "cache-dir",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "run",
        label: loc("Intel Cache Directory", "Direktori Cache Intel"),
        description: CACHE_ENRICH_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "offline",
        flag: "offline",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "run",
        label: loc("Offline", "Offline"),
        description: loc("Mark the report as offline", "Tandai laporan sebagai offline"),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Report", "Buka Laporan"),
        description: loc(
          "Open the written report locally",
          "Buka laporan yang ditulis secara lokal",
        ),
      },
    ],
  },
  {
    id: "reach",
    commandPath: ["reach"],
    aliases: [],
    category: "intelligence",
    label: loc("Vulnerability Reachability", "Keterjangkauan Kerentanan"),
    description: loc(
      "Run boundary-aware call-graph reachability against the local intel cache",
      "Jalankan keterjangkauan graf panggilan sadar-batas terhadap cache intel lokal",
    ),
    positionals: [
      {
        kind: "positional",
        key: "dir",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: false,
        defaultValue: ".",
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc(
          "Repository directory to analyze",
          "Direktori repositori untuk dianalisis",
        ),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "advisory",
        flag: "advisory",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "run",
        label: loc("Advisory ID", "ID Advisory"),
        description: loc(
          "Restrict output to a single advisory ID",
          "Batasi keluaran ke satu ID advisory",
        ),
      },
      {
        kind: "flag",
        key: "cacheDir",
        flag: "cache-dir",
        valueType: "string",
        minLength: 1,
        defaultValue: ".sieve",
        required: false,
        surface: "run",
        label: loc("Intel Cache Directory", "Direktori Cache Intel"),
        description: loc(
          "Local SQLite intel cache directory",
          "Direktori cache intel SQLite lokal",
        ),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json", "sarif", "html"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--html", value: "html" },
          { spelling: "--sarif", value: "sarif" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
          { spelling: "-H", value: "html" },
        ],
        label: loc("Format", "Format"),
        description: FORMAT_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        label: loc("Output File", "Berkas Keluaran"),
        description: loc("Write rendered output to a file", "Tulis keluaran terender ke berkas"),
      },
      {
        kind: "flag",
        key: "adapter",
        flag: "adapter",
        valueType: "enum",
        choices: ["auto", "node", "react", "next", "expo"],
        defaultValue: "auto",
        required: false,
        surface: "run",
        label: loc("Framework Adapter", "Adapter Framework"),
        description: ADAPTER_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "offline",
        flag: "offline",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "run",
        label: loc("Offline", "Offline"),
        description: loc(
          "Mark the run as explicitly offline",
          "Tandai eksekusi sebagai offline eksplisit",
        ),
      },
      {
        kind: "flag",
        key: "lang",
        flag: "lang",
        valueType: "enum",
        choices: ["en", "id"],
        defaultValue: "en",
        required: false,
        surface: "run",
        aliases: { short: ["l"] },
        label: loc("Report Language", "Bahasa Laporan"),
        description: loc("Language for HTML report output", "Bahasa untuk keluaran laporan HTML"),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Output", "Buka Keluaran"),
        description: OPEN_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "color",
        flag: "color",
        valueType: "boolean",
        defaultValue: true,
        required: false,
        surface: "cli-only",
        negativeFlag: "no-color",
        label: loc("Color", "Warna"),
        description: COLOR_NEGATIVE_DESCRIPTION,
      },
    ],
  },
  {
    id: "impact",
    commandPath: ["impact"],
    aliases: [],
    category: "intelligence",
    label: loc("Change Impact", "Dampak Perubahan"),
    description: loc(
      "Diff public .d.ts API surfaces and map breaking changes to call sites",
      "Bandingkan permukaan API .d.ts publik dan petakan perubahan perusak ke call site",
    ),
    positionals: [
      {
        kind: "positional",
        key: "pkg",
        position: 1,
        valueType: "string",
        minLength: 1,
        required: true,
        surface: "run",
        label: loc("Package", "Paket"),
        description: loc("Package name to compare", "Nama paket yang dibandingkan"),
      },
      {
        kind: "positional",
        key: "from",
        position: 2,
        valueType: "string",
        minLength: 1,
        required: true,
        surface: "run",
        label: loc("Baseline", "Dasar"),
        description: loc(
          "Baseline local package directory, .d.ts file, .tgz tarball, or offline version",
          "Direktori paket lokal dasar, berkas .d.ts, tarball .tgz, atau versi offline",
        ),
      },
      {
        kind: "positional",
        key: "to",
        position: 3,
        valueType: "string",
        minLength: 1,
        required: true,
        surface: "run",
        label: loc("Target", "Target"),
        description: loc(
          "Target local package directory, .d.ts file, .tgz tarball, or offline version",
          "Direktori paket lokal target, berkas .d.ts, tarball .tgz, atau versi offline",
        ),
      },
    ],
    flags: [
      {
        kind: "flag",
        key: "dir",
        flag: "dir",
        valueType: "string",
        minLength: 1,
        defaultValue: ".",
        required: false,
        surface: "run",
        label: loc("Directory", "Direktori"),
        description: loc(
          "Repository directory whose call sites are mapped",
          "Direktori repositori yang call site-nya dipetakan",
        ),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json", "html"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--html", value: "html" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
          { spelling: "-H", value: "html" },
        ],
        label: loc("Format", "Format"),
        description: FORMAT_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "out",
        flag: "out",
        valueType: "string",
        minLength: 1,
        required: false,
        surface: "cli-only",
        aliases: { short: ["o"] },
        label: loc("Output File", "Berkas Keluaran"),
        description: loc("Write rendered output to a file", "Tulis keluaran terender ke berkas"),
      },
      {
        kind: "flag",
        key: "adapter",
        flag: "adapter",
        valueType: "enum",
        choices: ["auto", "node", "react", "next", "expo"],
        defaultValue: "auto",
        required: false,
        surface: "run",
        label: loc("Framework Adapter", "Adapter Framework"),
        description: loc(
          "Framework adapter selection for the report envelope",
          "Pemilihan adapter framework untuk amplop laporan",
        ),
      },
      {
        kind: "flag",
        key: "offline",
        flag: "offline",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "run",
        label: loc("Offline", "Offline"),
        description: loc(
          "Mark the report as explicitly offline",
          "Tandai laporan sebagai offline eksplisit",
        ),
      },
      {
        kind: "flag",
        key: "lang",
        flag: "lang",
        valueType: "enum",
        choices: ["en", "id"],
        defaultValue: "en",
        required: false,
        surface: "run",
        aliases: { short: ["l"] },
        label: loc("Report Language", "Bahasa Laporan"),
        description: loc("Language for HTML report output", "Bahasa untuk keluaran laporan HTML"),
      },
      {
        kind: "flag",
        key: "open",
        flag: "open",
        valueType: "boolean",
        defaultValue: false,
        required: false,
        surface: "cli-only",
        aliases: { short: ["O"] },
        label: loc("Open Output", "Buka Keluaran"),
        description: OPEN_DESCRIPTION,
      },
      {
        kind: "flag",
        key: "color",
        flag: "color",
        valueType: "boolean",
        defaultValue: true,
        required: false,
        surface: "cli-only",
        negativeFlag: "no-color",
        label: loc("Color", "Warna"),
        description: COLOR_NEGATIVE_DESCRIPTION,
      },
    ],
  },
  {
    id: "intel-sync",
    commandPath: ["intel", "sync"],
    aliases: [],
    category: "intelligence",
    label: loc("Sync Intel Snapshot", "Sinkronkan Snapshot Intel"),
    description: loc(
      "Import an offline OSV JSON snapshot into the local SQLite cache",
      "Impor snapshot JSON OSV offline ke cache SQLite lokal",
    ),
    positionals: [],
    flags: [
      {
        kind: "flag",
        key: "from",
        flag: "from",
        valueType: "string",
        minLength: 1,
        required: true,
        surface: "run",
        label: loc("Snapshot Source", "Sumber Snapshot"),
        description: loc(
          "Offline OSV JSON snapshot file or directory",
          "Berkas atau direktori snapshot JSON OSV offline",
        ),
      },
      {
        kind: "flag",
        key: "cacheDir",
        flag: "cache-dir",
        valueType: "string",
        minLength: 1,
        defaultValue: ".sieve",
        required: false,
        surface: "run",
        label: loc("Intel Cache Directory", "Direktori Cache Intel"),
        description: loc("Local SQLite cache directory", "Direktori cache SQLite lokal"),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
        ],
        label: loc("Format", "Format"),
        description: loc("Output format", "Format keluaran"),
      },
    ],
  },
  {
    id: "intel-status",
    commandPath: ["intel", "status"],
    aliases: [],
    category: "intelligence",
    label: loc("Intel Cache Status", "Status Cache Intel"),
    description: loc(
      "Show the local offline SQLite intel cache status",
      "Tampilkan status cache intel SQLite offline lokal",
    ),
    positionals: [],
    flags: [
      {
        kind: "flag",
        key: "cacheDir",
        flag: "cache-dir",
        valueType: "string",
        minLength: 1,
        defaultValue: ".sieve",
        required: false,
        surface: "run",
        label: loc("Intel Cache Directory", "Direktori Cache Intel"),
        description: loc("Local SQLite cache directory", "Direktori cache SQLite lokal"),
      },
      {
        kind: "flag",
        key: "format",
        flag: "format",
        valueType: "enum",
        choices: ["text", "json"],
        defaultValue: "text",
        required: false,
        surface: "run",
        aliases: { short: ["f"] },
        valueAliases: [
          { spelling: "--json", value: "json" },
          { spelling: "--table", value: "text" },
          { spelling: "-j", value: "json" },
        ],
        label: loc("Format", "Format"),
        description: loc("Output format", "Format keluaran"),
      },
    ],
  },
] as const satisfies readonly CommandDefinition[];

export type CommandRegistryEntry = (typeof COMMAND_REGISTRY)[number];

const COMMAND_ID_SET: ReadonlySet<string> = new Set(
  COMMAND_REGISTRY.map((definition) => definition.id),
);

/** Narrows arbitrary input (e.g. an API payload) to a registered command id. */
export function isCommandId(value: unknown): value is CommandId {
  return typeof value === "string" && COMMAND_ID_SET.has(value);
}

/** Returns the literal registry entry for a command id. */
export function getCommandDefinition<C extends CommandId>(
  id: C,
): Extract<CommandRegistryEntry, { readonly id: C }>;
export function getCommandDefinition(id: string): CommandDefinition | undefined;
export function getCommandDefinition(id: string): CommandDefinition | undefined {
  return COMMAND_REGISTRY.find((definition) => definition.id === id);
}

/** Returns the category descriptor used by the dashboard command rail. */
export function getCommandCategory(id: CommandCategoryId): CommandCategory | undefined {
  return COMMAND_CATEGORIES.find((category) => category.id === id);
}

/** Returns positionals in declared order followed by flags in registry order. */
export function orderedCommandOptions(
  definition: Pick<CommandDefinition, "positionals" | "flags">,
): readonly CommandOption[] {
  const positionals = [...definition.positionals].sort((a, b) => a.position - b.position);
  return [...positionals, ...definition.flags];
}

type DefinitionFor<C extends CommandId> = Extract<CommandRegistryEntry, { readonly id: C }>;

type OptionsOfDefinition<D> =
  | (D extends { readonly positionals: readonly (infer P extends CommandOption)[] } ? P : never)
  | (D extends { readonly flags: readonly (infer F extends CommandOption)[] } ? F : never);

type OptionIsRequired<O> = O extends { readonly required: true }
  ? true
  : O extends { readonly defaultValue: unknown }
    ? true
    : false;

type OptionKey<O> = O extends { readonly key: infer K extends string } ? K : never;

type OptionValueType<O> = O extends { readonly valueType: "string" }
  ? string
  : O extends { readonly valueType: "enum"; readonly choices: readonly (infer C)[] }
    ? Extract<C, string>
    : O extends { readonly valueType: "boolean" }
      ? boolean
      : O extends { readonly valueType: "integer" }
        ? number
        : never;

type Simplify<T> = { [K in keyof T]: T[K] };

type ParamsFromOptions<Options extends CommandOption> = Simplify<
  {
    [O in Options as OptionIsRequired<O> extends true ? OptionKey<O> : never]: OptionValueType<O>;
  } & {
    [O in Options as OptionIsRequired<O> extends true ? never : OptionKey<O>]?: OptionValueType<O>;
  }
>;

/** Fully normalized parameters for every option, including CLI-only flags. */
export type CommandParamsMap = {
  [C in CommandId]: ParamsFromOptions<OptionsOfDefinition<DefinitionFor<C>>>;
};

/** Normalized parameters restricted to options a UI run may supply. */
export type RunCommandParamsMap = {
  [C in CommandId]: ParamsFromOptions<
    Extract<OptionsOfDefinition<DefinitionFor<C>>, { readonly surface: "run" }>
  >;
};

export type CommandParams<C extends CommandId> = CommandParamsMap[C];
export type RunCommandParams<C extends CommandId> = RunCommandParamsMap[C];

export type ScanParams = CommandParams<"scan">;
export type TraceParams = CommandParams<"trace">;
export type UnusedParams = CommandParams<"unused">;
export type CyclesParams = CommandParams<"cycles">;
export type ReportParams = CommandParams<"report">;
export type ReachParams = CommandParams<"reach">;
export type ImpactParams = CommandParams<"impact">;
export type IntelSyncParams = CommandParams<"intel-sync">;
export type IntelStatusParams = CommandParams<"intel-status">;
