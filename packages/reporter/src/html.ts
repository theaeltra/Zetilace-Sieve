import type {
  ChangeImpactRecord,
  DependencySection,
  DiagnosticRecord,
  EvidenceRecord,
  PackageUsageRecord,
  ReachabilityProof,
  SieveReport,
  UsageStatus,
} from "@zetilace/sieve-graph";
import { compareText } from "@zetilace/sieve-graph";

import { buildReportScript } from "./html-script.js";
import { REPORT_CSS } from "./html-style.js";
import {
  I18N_DICT,
  REPORT_LANG_STORAGE_KEY,
  type ReportLocale,
  resolveReportLocale,
  type TranslationParams,
  translateReportText,
} from "./i18n.js";
import { normalizeReport } from "./normalize.js";
import { buildRouteGraphData } from "./route-graph.js";

export interface HtmlRenderOptions {
  /** Initial palette. Defaults to the official light Warm Parchment theme. */
  theme?: "light" | "dark";
  /** Editorial report title (default `"Dependency Intelligence Report"`). */
  title?: string;
  /** Initial report language. Defaults to English (`"en"`). */
  lang?: ReportLocale;
}

const GRAPH_PAGE_SIZE = 8;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for safe use in HTML text nodes and quoted attributes. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function tr(locale: ReportLocale, key: string, params?: TranslationParams): string {
  return translateReportText(locale, key, params);
}

function i18nParams(params?: TranslationParams): string {
  return params === undefined ? "" : ` data-i18n-params="${escapeHtml(JSON.stringify(params))}"`;
}

function textAttrs(key: string, params?: TranslationParams): string {
  return ` data-i18n="${escapeHtml(key)}"${i18nParams(params)}`;
}

function ariaAttrs(key: string, params?: TranslationParams): string {
  return ` data-i18n-aria-label="${escapeHtml(key)}"${i18nParams(params)}`;
}

function placeholderAttrs(key: string, params?: TranslationParams): string {
  return ` data-i18n-placeholder="${escapeHtml(key)}"${i18nParams(params)}`;
}

function inlineLabel(locale: ReportLocale, key: string, params?: TranslationParams): string {
  return `<span${textAttrs(key, params)}>${escapeHtml(tr(locale, key, params))}</span>`;
}

const USAGE_STATUS_ORDER: readonly UsageStatus[] = [
  "USED",
  "CONFIG_OR_PLUGIN",
  "INTERNAL_WORKSPACE",
  "UNUSED",
  "PHANTOM",
  "INDETERMINATE",
];

const STATUS_CLASS: Record<UsageStatus, string> = {
  USED: "status--used",
  CONFIG_OR_PLUGIN: "status--config",
  INTERNAL_WORKSPACE: "status--internal",
  UNUSED: "status--unused",
  PHANTOM: "status--phantom",
  INDETERMINATE: "status--indeterminate",
};

const SECTION_ORDER: Record<DependencySection, number> = {
  dependencies: 0,
  devDependencies: 1,
  peerDependencies: 2,
  optionalDependencies: 3,
  transitive: 4,
};

function sieveMark(): string {
  return [
    '<svg class="mark" width="38" height="38" viewBox="0 0 38 38" role="img" aria-label="Zetilace Sieve geometric mark" focusable="false">',
    '<rect x="1" y="1" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1"/>',
    '<path d="M10 8V30M19 8V30M28 8V30M8 10H30M8 19H30M8 28H30" fill="none" stroke="currentColor" stroke-width="1" opacity="0.5"/>',
    '<path d="M5 24H33" fill="none" stroke="#D97757" stroke-width="2"/>',
    "</svg>",
  ].join("");
}

function sectionHeader(index: string, titleKey: string, locale: ReportLocale): string {
  return `<div class="section-head"><span class="section-index">${escapeHtml(index)}</span><h2${textAttrs(titleKey)}>${escapeHtml(tr(locale, titleKey))}</h2></div>`;
}

function renderKpiCard(
  locale: ReportLocale,
  labelKey: string,
  value: number,
  noteKey: string,
  noteParams: TranslationParams,
): string {
  return [
    '<div class="kpi-card">',
    `<dt class="kpi-label"${textAttrs(labelKey)}>${escapeHtml(tr(locale, labelKey))}</dt>`,
    `<dd class="kpi-value">${escapeHtml(String(value))}</dd>`,
    `<dd class="kpi-note"${textAttrs(noteKey, noteParams)}>${escapeHtml(tr(locale, noteKey, noteParams))}</dd>`,
    "</div>",
  ].join("");
}

function formatSections(sections: readonly DependencySection[]): string {
  if (sections.length === 0) {
    return "—";
  }
  return [...sections]
    .sort((a, b) => {
      const byOrder = SECTION_ORDER[a] - SECTION_ORDER[b];
      return byOrder !== 0 ? byOrder : compareText(a, b);
    })
    .join(", ");
}

function recordDepth(report: SieveReport, record: PackageUsageRecord): number | undefined {
  let minDepth: number | undefined;
  for (const node of report.graph.nodes) {
    if (node.name !== record.packageName) {
      continue;
    }
    if (record.resolvedVersions.length > 0 && !record.resolvedVersions.includes(node.version)) {
      continue;
    }
    if (minDepth === undefined || node.minDepth < minDepth) {
      minDepth = node.minDepth;
    }
  }
  for (const dependencyPath of record.shortestPaths) {
    if (dependencyPath.length === 0) {
      continue;
    }
    const pathDepth = dependencyPath.length - 1;
    if (minDepth === undefined || pathDepth < minDepth) {
      minDepth = pathDepth;
    }
  }
  return minDepth;
}

function depthKindKey(record: PackageUsageRecord): string {
  if (record.declaredSections.some((section) => section !== "transitive")) {
    return "table.depth.direct";
  }
  if (record.status === "PHANTOM") {
    return "table.depth.undeclared";
  }
  if (record.declaredSections.includes("transitive")) {
    return "table.depth.transitive";
  }
  return record.declaredSections.length > 0 ? "table.depth.transitive" : "table.depth.undeclared";
}

function renderDepth(
  report: SieveReport,
  record: PackageUsageRecord,
  locale: ReportLocale,
): string {
  const kindHtml = inlineLabel(locale, depthKindKey(record));
  const depth = recordDepth(report, record);
  if (depth === undefined) {
    return kindHtml;
  }
  return `${kindHtml} · ${inlineLabel(locale, "table.depth.label")} ${escapeHtml(String(depth))}`;
}

function proofLabel(record: PackageUsageRecord): string {
  const proofs = [...new Set(record.evidence.map((evidence) => evidence.proof))].sort(compareText);
  if (proofs.length > 0) {
    return proofs.join(" / ");
  }
  return record.status === "INDETERMINATE" ? "INDETERMINATE" : "—";
}

function searchText(record: PackageUsageRecord): string {
  const parts: string[] = [
    record.workspace,
    record.packageName,
    record.status,
    record.declaredSections.join(" "),
    record.resolvedVersions.join(" "),
  ];
  for (const evidence of record.evidence) {
    parts.push(
      evidence.file,
      evidence.specifier,
      evidence.importKind,
      evidence.boundary,
      evidence.proof,
      evidence.adapter,
      evidence.note ?? "",
      evidence.resolvedPath ?? "",
    );
  }
  for (const dependencyPath of record.shortestPaths) {
    parts.push(dependencyPath.join(" "));
  }
  return parts.join(" ").toLowerCase();
}

function renderEvidenceList(locale: ReportLocale, evidence: readonly EvidenceRecord[]): string {
  if (evidence.length === 0) {
    return `<p class="empty"${textAttrs("empty.noEvidence")}>${escapeHtml(tr(locale, "empty.noEvidence"))}</p>`;
  }
  const items = evidence.map((entry) => {
    const location = `${entry.file}:${entry.line}:${entry.column}`;
    const metadata = [
      `${inlineLabel(locale, "evidence.specifier")} ${escapeHtml(entry.specifier)}`,
      `${inlineLabel(locale, "evidence.kind")} ${escapeHtml(entry.importKind)}`,
      `${inlineLabel(locale, "evidence.boundary")} ${escapeHtml(entry.boundary)}`,
      `${inlineLabel(locale, "evidence.proof")} ${escapeHtml(entry.proof)}`,
      `${inlineLabel(locale, "evidence.adapter")} ${escapeHtml(entry.adapter)}`,
    ];
    if (entry.resolvedPath !== undefined) {
      metadata.push(
        `${inlineLabel(locale, "evidence.resolved")} ${escapeHtml(entry.resolvedPath)}`,
      );
    }
    if (entry.note !== undefined) {
      metadata.push(`${inlineLabel(locale, "evidence.note")} ${escapeHtml(entry.note)}`);
    }
    return `<li><span class="mono">${escapeHtml(location)}</span><span class="evidence-meta"> · ${metadata.join(" · ")}</span></li>`;
  });
  return `<ul class="evidence-list">${items.join("")}</ul>`;
}

function renderPathList(locale: ReportLocale, paths: readonly (readonly string[])[]): string {
  if (paths.length === 0) {
    return `<p class="empty"${textAttrs("empty.noPaths")}>${escapeHtml(tr(locale, "empty.noPaths"))}</p>`;
  }
  const items = paths.map((dependencyPath) => `<li>${escapeHtml(dependencyPath.join(" → "))}</li>`);
  return `<ul class="path-list">${items.join("")}</ul>`;
}

function renderFindingRows(
  report: SieveReport,
  usage: readonly PackageUsageRecord[],
  locale: ReportLocale,
): string {
  return usage
    .map((record, index) => {
      const statusClass = STATUS_CLASS[record.status];
      const declared = formatSections(record.declaredSections);
      const resolved =
        record.resolvedVersions.length > 0 ? record.resolvedVersions.join(", ") : "—";
      const evidenceCount = record.evidence.length;
      const pathCount = record.shortestPaths.length;
      const search = escapeHtml(searchText(record));
      const baseAttributes = `data-finding-id="${index}" data-status="${escapeHtml(record.status)}" data-search="${search}"`;
      const pathParams = { count: pathCount };
      const evidenceParams = { count: evidenceCount };
      const summaryParams = { evidenceCount, pathCount };
      const runtimeKey = record.runtimeUsed ? "value.yes" : "value.no";
      const typeOnlyKey = record.typeOnlyUsed ? "value.yes" : "value.no";

      const findingRow = [
        `<tr class="finding-row" ${baseAttributes} data-row-kind="finding">`,
        `<td><span class="status ${statusClass}">${escapeHtml(record.status)}</span></td>`,
        `<td><span class="package-name">${escapeHtml(record.packageName)}</span></td>`,
        `<td class="mono">${escapeHtml(record.workspace)}</td>`,
        `<td><div class="cell-stack"><span class="cell-label"${textAttrs("table.declared")}>${escapeHtml(tr(locale, "table.declared"))}</span><span class="mono">${escapeHtml(declared)}</span><span class="cell-label"${textAttrs("table.resolved")}>${escapeHtml(tr(locale, "table.resolved"))}</span><span class="mono">${escapeHtml(resolved)}</span></div></td>`,
        `<td><div class="cell-stack"><span class="mono">${renderDepth(report, record, locale)}</span><span class="cell-label">${inlineLabel(locale, "table.runtime")} ${inlineLabel(locale, runtimeKey)} · ${inlineLabel(locale, "table.typeOnly")} ${inlineLabel(locale, typeOnlyKey)}</span></div></td>`,
        `<td><div class="cell-stack"><span class="mono">${escapeHtml(proofLabel(record))}</span><span class="cell-label"${textAttrs("table.shortestPaths", pathParams)}>${escapeHtml(tr(locale, "table.shortestPaths", pathParams))}</span></div></td>`,
        `<td><div class="cell-stack"><span class="mono"${textAttrs("table.evidenceCount", evidenceParams)}>${escapeHtml(tr(locale, "table.evidenceCount", evidenceParams))}</span><span class="cell-label"${textAttrs("table.expandHint")}>${escapeHtml(tr(locale, "table.expandHint"))}</span></div></td>`,
        "</tr>",
      ].join("");

      const detailRow = [
        `<tr class="detail-row" ${baseAttributes} data-row-kind="detail">`,
        '<td colspan="7">',
        '<details class="proof-details">',
        `<summary${textAttrs("details.summary", summaryParams)}>${escapeHtml(tr(locale, "details.summary", summaryParams))}</summary>`,
        '<div class="details-content">',
        `<div class="proof-block"><h4${textAttrs("details.evidence")}>${escapeHtml(tr(locale, "details.evidence"))}</h4>${renderEvidenceList(locale, record.evidence)}</div>`,
        `<div class="proof-block"><h4${textAttrs("details.shortestPaths")}>${escapeHtml(tr(locale, "details.shortestPaths"))}</h4>${renderPathList(locale, record.shortestPaths)}</div>`,
        "</div>",
        "</details>",
        "</td>",
        "</tr>",
      ].join("");

      return `${findingRow}${detailRow}`;
    })
    .join("");
}

function countStatus(usage: readonly PackageUsageRecord[], status: UsageStatus): number {
  return usage.filter((record) => record.status === status).length;
}

function percentOf(count: number, total: number): string {
  if (total === 0) {
    return "0.0%";
  }
  return `${((count / total) * 100).toFixed(1)}%`;
}

function renderRatioSection(locale: ReportLocale, usage: readonly PackageUsageRecord[]): string {
  const used = countStatus(usage, "USED");
  const config = countStatus(usage, "CONFIG_OR_PLUGIN");
  const internal = countStatus(usage, "INTERNAL_WORKSPACE");
  const unused = countStatus(usage, "UNUSED");
  const phantom = countStatus(usage, "PHANTOM");
  const indeterminate = countStatus(usage, "INDETERMINATE");
  const effective = used + config;
  const unresolved = unused + indeterminate;
  const other = phantom + internal;
  const total = usage.length;
  const ariaParams = { total, effective, unresolved, other };

  const segments = [
    { count: effective, fill: "#191919" },
    { count: unresolved, fill: "#D97757" },
  ];
  let cumulative = 0;
  const rects = segments
    .map((segment) => {
      if (segment.count === 0 || total === 0) {
        return "";
      }
      const start = (cumulative / total) * 1000;
      cumulative += segment.count;
      const end = (cumulative / total) * 1000;
      return `<rect x="${start.toFixed(3)}" y="0" width="${(end - start).toFixed(3)}" height="20" fill="${segment.fill}"/>`;
    })
    .join("");

  const legendItems = [
    { swatch: "swatch--ink", labelKey: "ratio.effective", count: effective },
    { swatch: "swatch--accent", labelKey: "ratio.unresolved", count: unresolved },
    { swatch: "swatch--hairline", labelKey: "ratio.other", count: other },
  ]
    .map((item) => {
      const params = { count: item.count, total, percent: percentOf(item.count, total) };
      return `<li><span class="swatch ${item.swatch}" aria-hidden="true"></span><span${textAttrs(item.labelKey)}>${escapeHtml(tr(locale, item.labelKey))}</span><span class="ratio-value"${textAttrs("ratio.itemCount", params)}>${escapeHtml(tr(locale, "ratio.itemCount", params))}</span></li>`;
    })
    .join("");

  return [
    `<svg class="ratio-svg" viewBox="0 0 1000 20" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(tr(locale, "ratio.ariaLabel", ariaParams))}"${ariaAttrs("ratio.ariaLabel", ariaParams)}>`,
    '<rect x="0" y="0" width="1000" height="20" fill="#E5E0D8"/>',
    rects,
    "</svg>",
    `<ul class="ratio-legend">${legendItems}</ul>`,
  ].join("");
}

function renderDiagnostics(locale: ReportLocale, diagnostics: readonly DiagnosticRecord[]): string {
  if (diagnostics.length === 0) {
    return `<p class="empty"${textAttrs("diagnostics.empty")}>${escapeHtml(tr(locale, "diagnostics.empty"))}</p>`;
  }
  const rows = diagnostics
    .map((diagnostic) => {
      const location =
        diagnostic.file === undefined
          ? tr(locale, "diagnostics.repository")
          : `${diagnostic.file}${diagnostic.line !== undefined ? `:${diagnostic.line}` : ""}${
              diagnostic.column !== undefined ? `:${diagnostic.column}` : ""
            }`;
      const severityClass =
        diagnostic.severity === "warning" ? "severity--warning" : "severity--info";
      return [
        "<tr>",
        `<td><span class="severity ${severityClass}">${escapeHtml(diagnostic.severity)}</span></td>`,
        `<td class="mono">${escapeHtml(diagnostic.code)}</td>`,
        `<td class="mono">${escapeHtml(location)}</td>`,
        `<td class="mono">${escapeHtml(diagnostic.packageName ?? "—")}</td>`,
        `<td>${escapeHtml(diagnostic.message)}</td>`,
        "</tr>",
      ].join("");
    })
    .join("");
  return [
    '<div class="table-wrap">',
    "<table>",
    `<caption class="sr-only"${textAttrs("diagnostics.caption")}>${escapeHtml(tr(locale, "diagnostics.caption"))}</caption>`,
    `<thead><tr><th${textAttrs("diagnostics.severity")}>${escapeHtml(tr(locale, "diagnostics.severity"))}</th><th${textAttrs("diagnostics.code")}>${escapeHtml(tr(locale, "diagnostics.code"))}</th><th${textAttrs("diagnostics.location")}>${escapeHtml(tr(locale, "diagnostics.location"))}</th><th${textAttrs("diagnostics.package")}>${escapeHtml(tr(locale, "diagnostics.package"))}</th><th${textAttrs("diagnostics.message")}>${escapeHtml(tr(locale, "diagnostics.message"))}</th></tr></thead>`,
    `<tbody>${rows}</tbody>`,
    "</table>",
    "</div>",
  ].join("");
}

function reachabilityStatusClass(proof: ReachabilityProof): string {
  switch (proof.status) {
    case "REACHABLE":
      return "proof-status--reachable";
    case "UNREACHABLE":
      return "proof-status--unreachable";
    case "INDETERMINATE":
      return "proof-status--indeterminate";
  }
}

function renderReachability(locale: ReportLocale, proofs: readonly ReachabilityProof[]): string {
  if (proofs.length === 0) {
    return `<p class="empty"${textAttrs("reachability.empty")}>${escapeHtml(tr(locale, "reachability.empty"))}</p>`;
  }
  return proofs
    .map((proof) => {
      const symbols = proof.vulnerableSymbols.length > 0 ? proof.vulnerableSymbols.join(", ") : "—";
      const chain =
        proof.callChain.length === 0
          ? `<p class="empty"${textAttrs("reachability.noChain")}>${escapeHtml(tr(locale, "reachability.noChain"))}</p>`
          : `<ol class="callchain">${proof.callChain
              .map(
                (entry, index) =>
                  `<li><span class="evidence-meta">${index + 1}.</span> ${escapeHtml(`${entry.file}:${entry.line}`)} · ${escapeHtml(entry.symbol)}</li>`,
              )
              .join("")}</ol>`;
      return [
        '<article class="proof-card">',
        '<div class="proof-card-head">',
        `<span class="proof-status ${reachabilityStatusClass(proof)}">${escapeHtml(proof.status)}</span>`,
        `<span class="mono">${escapeHtml(proof.advisoryId)}</span>`,
        `<span class="mono">${escapeHtml(proof.packageName)}@${escapeHtml(proof.affectedVersion)}</span>`,
        proof.boundary !== undefined
          ? `<span class="cell-label">${inlineLabel(locale, "reachability.boundary")} ${escapeHtml(proof.boundary)}</span>`
          : "",
        "</div>",
        `<p>${escapeHtml(proof.reason)}</p>`,
        proof.entryPoint !== undefined
          ? `<p class="mono"><span${textAttrs("reachability.entryPoint")}>${escapeHtml(tr(locale, "reachability.entryPoint"))}</span> ${escapeHtml(proof.entryPoint)}</p>`
          : "",
        `<p class="mono"><span${textAttrs("reachability.vulnerableSymbols")}>${escapeHtml(tr(locale, "reachability.vulnerableSymbols"))}</span> ${escapeHtml(symbols)}</p>`,
        chain,
        "</article>",
      ].join("");
    })
    .join("");
}

function impactStatusClass(changeKind: ChangeImpactRecord["changeKind"]): string {
  switch (changeKind) {
    case "REMOVED":
      return "impact-status--removed";
    case "SIGNATURE_CHANGED":
      return "impact-status--signature";
    case "TYPE_INCOMPATIBLE":
      return "impact-status--type";
    case "ADDED":
      return "impact-status--added";
  }
}

function renderImpact(locale: ReportLocale, impact: readonly ChangeImpactRecord[]): string {
  if (impact.length === 0) {
    return `<p class="empty"${textAttrs("impact.empty")}>${escapeHtml(tr(locale, "impact.empty"))}</p>`;
  }
  return impact
    .map((record) => {
      const affectedParams = { count: record.affectedUsages.length };
      const affected =
        record.affectedUsages.length === 0
          ? `<p class="empty impact-empty"${textAttrs("impact.noAffectedSites")}>${escapeHtml(tr(locale, "impact.noAffectedSites"))}</p>`
          : [
              `<p class="cell-label impact-usage-label"${textAttrs("impact.affectedSites", affectedParams)}>${escapeHtml(tr(locale, "impact.affectedSites", affectedParams))}</p>`,
              `<ul class="path-list impact-usage-list">${record.affectedUsages
                .map(
                  (usage) =>
                    `<li>${escapeHtml(`${usage.file}:${usage.line}:${usage.column}`)}</li>`,
                )
                .join("")}</ul>`,
            ].join("");
      return [
        '<article class="impact-card">',
        '<div class="impact-card-head">',
        `<span class="impact-status ${impactStatusClass(record.changeKind)}">${escapeHtml(record.changeKind)}</span>`,
        `<span class="package-name">${escapeHtml(record.symbol)}</span>`,
        `<span class="mono">${escapeHtml(record.packageName)}@${escapeHtml(record.fromVersion)} → @${escapeHtml(record.toVersion)}</span>`,
        "</div>",
        affected,
        "</article>",
      ].join("");
    })
    .join("");
}

function routeGraphMarkers(): string {
  return [
    "<defs>",
    '<marker id="arrow-used" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="marker-fill--used" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-config" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="marker-fill--config" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-internal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="marker-fill--internal" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-unused" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="marker-fill--unused" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-phantom" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="marker-fill--phantom" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-indeterminate" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="marker-fill--indeterminate" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-cycle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="marker-fill--cycle" d="M0 0L10 5L0 10Z"/></marker>',
    '<marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="marker-fill--active" d="M0 0L10 5L0 10Z"/></marker>',
    "</defs>",
  ].join("");
}

function renderRouteGraphLegend(locale: ReportLocale): string {
  const items = [
    { key: "graph.legend.active", slug: "active" },
    { key: "graph.legend.used", slug: "used" },
    { key: "graph.legend.config", slug: "config" },
    { key: "graph.legend.unused", slug: "unused" },
    { key: "graph.legend.phantom", slug: "phantom" },
    { key: "graph.legend.indeterminate", slug: "indeterminate" },
    { key: "graph.legend.internal", slug: "internal" },
    { key: "graph.legend.cycle", slug: "cycle" },
  ];
  const lis = items
    .map(
      (item) =>
        `<li class="legend-item"><span class="legend-line legend-line--${item.slug}" aria-hidden="true"></span><span${textAttrs(item.key)}>${escapeHtml(tr(locale, item.key))}</span></li>`,
    )
    .join("");
  return `<ul class="graph-legend" id="graph-legend" aria-label="${escapeHtml(tr(locale, "graph.legend.label"))}"${ariaAttrs("graph.legend.label")}>${lis}</ul>`;
}

function renderRouteGraphPanel(locale: ReportLocale, total: number, pageSize: number): string {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pageInfo = tr(locale, "graph.page.info", { page: 1, pages, total });
  const statusFilters = USAGE_STATUS_ORDER.map(
    (status) =>
      `<button type="button" class="graph-filter" data-graph-filter="${escapeHtml(status)}" aria-pressed="false">${escapeHtml(status)}</button>`,
  ).join("");
  const columns = [
    "graph.column.workspace",
    "graph.column.direct",
    "graph.column.evidence",
    "graph.column.transitive",
  ]
    .map((key) => `<span${textAttrs(key)}>${escapeHtml(tr(locale, key))}</span>`)
    .join("");

  return [
    '<div class="view-panel view-panel--graph graph-panel" id="findings-graph-panel" role="tabpanel" aria-labelledby="view-tab-graph"',
    ` data-graph-total="${total}" data-graph-page-size="${pageSize}" hidden>`,
    `<div class="graph-toolbar" role="toolbar" aria-label="${escapeHtml(tr(locale, "graph.toolbar.label"))}"${ariaAttrs("graph.toolbar.label")}>`,
    `<div class="graph-filter-group" role="group" aria-label="${escapeHtml(tr(locale, "graph.filter.label"))}"${ariaAttrs("graph.filter.label")}>`,
    `<button type="button" class="graph-filter is-active" data-graph-filter="all" aria-pressed="true"${textAttrs("graph.filter.all")}>${escapeHtml(tr(locale, "graph.filter.all"))}</button>`,
    statusFilters,
    `<button type="button" class="graph-filter" data-graph-filter="cycles" aria-pressed="false"${textAttrs("graph.filter.cycles")}>${escapeHtml(tr(locale, "graph.filter.cycles"))}</button>`,
    `<button type="button" class="graph-filter" data-graph-filter="duplicates" aria-pressed="false"${textAttrs("graph.filter.duplicates")}>${escapeHtml(tr(locale, "graph.filter.duplicates"))}</button>`,
    "</div>",
    `<input type="search" id="graph-search" class="graph-search" placeholder="${escapeHtml(tr(locale, "graph.search.placeholder"))}"${placeholderAttrs("graph.search.placeholder")} aria-label="${escapeHtml(tr(locale, "graph.search.label"))}"${ariaAttrs("graph.search.label")} autocomplete="off">`,
    '<div class="graph-zoom-controls" role="group">',
    `<button type="button" class="control-button" data-graph-action="fit"${textAttrs("graph.control.fit")} aria-label="${escapeHtml(tr(locale, "graph.control.fitAria"))}"${ariaAttrs("graph.control.fitAria")}>${escapeHtml(tr(locale, "graph.control.fit"))}</button>`,
    `<button type="button" class="control-button" data-graph-action="zoom-in" aria-label="${escapeHtml(tr(locale, "graph.control.zoomIn"))}"${ariaAttrs("graph.control.zoomIn")}>+</button>`,
    `<button type="button" class="control-button" data-graph-action="zoom-out" aria-label="${escapeHtml(tr(locale, "graph.control.zoomOut"))}"${ariaAttrs("graph.control.zoomOut")}>-</button>`,
    `<button type="button" class="control-button" data-graph-action="reset"${textAttrs("graph.control.reset")} aria-label="${escapeHtml(tr(locale, "graph.control.resetAria"))}"${ariaAttrs("graph.control.resetAria")}>${escapeHtml(tr(locale, "graph.control.reset"))}</button>`,
    "</div>",
    "</div>",
    '<div class="graph-layout">',
    '<div class="graph-stage" id="graph-stage">',
    `<div class="graph-columns" aria-hidden="true">${columns}</div>`,
    `<svg id="route-graph-svg" class="route-graph-svg" viewBox="0 0 1000 360" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(tr(locale, "graph.canvas.ariaLabel"))}"${ariaAttrs("graph.canvas.ariaLabel")}>`,
    routeGraphMarkers(),
    '<g id="graph-viewport"><g id="graph-edges"></g><g id="graph-nodes"></g></g>',
    "</svg>",
    renderRouteGraphLegend(locale),
    `<p class="graph-empty empty" id="graph-empty"${total === 0 ? "" : " hidden"}${textAttrs("graph.empty")}>${escapeHtml(tr(locale, "graph.empty"))}</p>`,
    "</div>",
    '<aside class="graph-inspector" id="graph-inspector" aria-live="polite">',
    `<h3${textAttrs("graph.inspector.title")}>${escapeHtml(tr(locale, "graph.inspector.title"))}</h3>`,
    `<p class="graph-inspector-hint" id="graph-inspector-hint">${escapeHtml(tr(locale, "graph.inspector.hint"))}</p>`,
    '<div class="graph-inspector-body" id="graph-inspector-body" hidden></div>',
    "</aside>",
    "</div>",
    '<div class="graph-pagination">',
    `<button type="button" class="control-button" id="graph-prev"${textAttrs("graph.page.prev")}>${escapeHtml(tr(locale, "graph.page.prev"))}</button>`,
    `<span class="graph-page-info" id="graph-page-info">${escapeHtml(pageInfo)}</span>`,
    `<button type="button" class="control-button" id="graph-next"${textAttrs("graph.page.next")}>${escapeHtml(tr(locale, "graph.page.next"))}</button>`,
    "</div>",
    "</div>",
  ].join("");
}

/**
 * Renders a single self-contained offline HTML report following the Warm
 * Editorial Minimalism design system (`docs/DESIGN_SYSTEM.md`). Every dynamic
 * string is HTML-escaped, embedded graph data is script-safe JSON, and no
 * external scripts, fonts, styles, or CDN links are referenced.
 */
export function renderHtml(report: SieveReport, options: HtmlRenderOptions = {}): string {
  const normalized = normalizeReport(report);
  const theme = options.theme === "dark" ? "dark" : "light";
  const locale = resolveReportLocale(options.lang);
  const reportTitle = options.title ?? tr(locale, "report.defaultTitle");
  const { repository, summary, usage, diagnostics } = normalized;
  const routeGraphData = buildRouteGraphData(normalized);
  const reachableCount =
    summary.reachableCount ??
    (normalized.reachability === undefined
      ? undefined
      : normalized.reachability.filter((proof) => proof.status === "REACHABLE").length);
  const unreachableCount =
    summary.unreachableCount ??
    (normalized.reachability === undefined
      ? undefined
      : normalized.reachability.filter((proof) => proof.status === "UNREACHABLE").length);

  const workspaceParams = {
    count: summary.workspaceCount,
    workspaceCount: summary.workspaceCount,
    totalNodes: summary.totalNodes,
  };
  const kpis = [
    renderKpiCard(
      locale,
      "kpi.declared.label",
      summary.directDeclaredCount,
      "kpi.declared.note",
      workspaceParams,
    ),
    renderKpiCard(
      locale,
      "kpi.transitive.label",
      summary.transitiveCount,
      "kpi.transitive.note",
      {},
    ),
    renderKpiCard(
      locale,
      "kpi.effective.label",
      summary.usedCount + summary.configOrPluginCount,
      "kpi.effective.note",
      { usedCount: summary.usedCount, configOrPluginCount: summary.configOrPluginCount },
    ),
    renderKpiCard(locale, "kpi.unused.label", summary.unusedCount, "kpi.unused.note", {}),
    renderKpiCard(locale, "kpi.phantom.label", summary.phantomCount, "kpi.phantom.note", {}),
    renderKpiCard(
      locale,
      "kpi.indeterminate.label",
      summary.indeterminateCount,
      "kpi.indeterminate.note",
      {},
    ),
    renderKpiCard(
      locale,
      "kpi.duplicates.label",
      summary.duplicatePackageCount,
      "kpi.duplicates.note",
      {},
    ),
    renderKpiCard(locale, "kpi.cycles.label", summary.cycleCount, "kpi.cycles.note", {}),
  ];
  if (reachableCount !== undefined) {
    kpis.push(
      renderKpiCard(locale, "kpi.reachable.label", reachableCount, "kpi.reachable.note", {}),
    );
  }
  if (unreachableCount !== undefined) {
    kpis.push(
      renderKpiCard(locale, "kpi.unreachable.label", unreachableCount, "kpi.unreachable.note", {}),
    );
  }
  if (summary.impactedCallSiteCount !== undefined) {
    kpis.push(
      renderKpiCard(
        locale,
        "kpi.impacted.label",
        summary.impactedCallSiteCount,
        "kpi.impacted.note",
        {},
      ),
    );
  }

  const presentStatuses = USAGE_STATUS_ORDER.filter((status) =>
    usage.some((record) => record.status === status),
  );
  const statusOptions = presentStatuses
    .map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`)
    .join("");
  const findingRows = renderFindingRows(normalized, usage, locale);

  const adapters =
    repository.adapters.length > 0
      ? repository.adapters.map((adapter) => escapeHtml(adapter)).join(", ")
      : escapeHtml(tr(locale, "meta.none"));
  const generatedMeta =
    normalized.generatedAt !== undefined
      ? `<span><span${textAttrs("meta.generated")}>${escapeHtml(tr(locale, "meta.generated"))}</span> <strong>${escapeHtml(normalized.generatedAt)}</strong></span>`
      : `<span${textAttrs("meta.deterministic")}>${escapeHtml(tr(locale, "meta.deterministic"))}</span>`;
  const offlineKey = repository.offline ? "meta.offline" : "meta.local";

  const reachabilitySection =
    normalized.reachability === undefined
      ? ""
      : [
          '<section class="report-section" id="reachability">',
          sectionHeader("05", "section.reachability.title", locale),
          `<p class="section-note"${textAttrs("section.reachability.note")}>${escapeHtml(tr(locale, "section.reachability.note"))}</p>`,
          renderReachability(locale, normalized.reachability),
          "</section>",
        ].join("");

  const impactSection =
    normalized.impact === undefined
      ? ""
      : [
          '<section class="report-section" id="impact">',
          sectionHeader("06", "section.impact.title", locale),
          `<p class="section-note"${textAttrs("section.impact.note")}>${escapeHtml(tr(locale, "section.impact.note"))}</p>`,
          renderImpact(locale, normalized.impact),
          "</section>",
        ].join("");

  const metricItems: Array<[string, number]> = [
    ["metric.declaredDirect", summary.directDeclaredCount],
    ["metric.transitive", summary.transitiveCount],
    ["metric.effectiveUsed", summary.usedCount + summary.configOrPluginCount],
    ["metric.unused", summary.unusedCount],
    ["metric.indeterminate", summary.indeterminateCount],
    ["metric.phantom", summary.phantomCount],
  ];
  const metricStrip = metricItems
    .map(
      ([key, value]) =>
        `<span>${inlineLabel(locale, key)} <strong>${escapeHtml(String(value))}</strong></span>`,
    )
    .join("");

  const findingCountText = tr(locale, "findings.count", {
    shown: usage.length,
    total: usage.length,
  });
  const findingEmptyKey =
    usage.length === 0 ? "findings.empty.noRecords" : "findings.empty.noMatch";

  const script = buildReportScript(
    routeGraphData,
    {
      locale,
      title: options.title ?? null,
      rootName: repository.rootName,
      pageSize: GRAPH_PAGE_SIZE,
    },
    I18N_DICT,
    REPORT_LANG_STORAGE_KEY,
  );

  const html = `<!doctype html>
<html lang="${locale}" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="generator" content="Zetilace Sieve ${escapeHtml(normalized.tool.version)}">
<title>${escapeHtml(reportTitle)} · ${escapeHtml(repository.rootName)} · ${escapeHtml(tr(locale, "report.documentTitleSuffix"))}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="page">
<header class="masthead">
  <div class="masthead-top">
    <div class="brand">
      ${sieveMark()}
      <div>
        <p class="eyebrow"${textAttrs("brand.eyebrow")}>${escapeHtml(tr(locale, "brand.eyebrow"))}</p>
        <h1>Zetilace Sieve</h1>
        <p class="report-title">${escapeHtml(reportTitle)}</p>
      </div>
    </div>
    <div class="masthead-actions">
      <div class="lang-switch" role="group" aria-label="${escapeHtml(tr(locale, "a11y.language"))}"${ariaAttrs("a11y.language")}>
        <button type="button" class="lang-button${locale === "en" ? " is-active" : ""}" id="lang-en" data-lang="en" aria-pressed="${locale === "en" ? "true" : "false"}">EN</button>
        <span class="lang-sep" aria-hidden="true">|</span>
        <button type="button" class="lang-button${locale === "id" ? " is-active" : ""}" id="lang-id" data-lang="id" aria-pressed="${locale === "id" ? "true" : "false"}">ID</button>
      </div>
      <button type="button" class="theme-toggle" id="theme-toggle" aria-label="${escapeHtml(tr(locale, theme === "dark" ? "action.theme.toLight" : "action.theme.toDark"))}">${escapeHtml(tr(locale, theme === "dark" ? "action.theme.light" : "action.theme.dark"))}</button>
    </div>
  </div>
  <div class="meta-strip">
    <span><span${textAttrs("meta.schema")}>${escapeHtml(tr(locale, "meta.schema"))}</span> <strong>${escapeHtml(normalized.schemaVersion)}</strong></span>
    <span><span${textAttrs("meta.repository")}>${escapeHtml(tr(locale, "meta.repository"))}</span> <strong>${escapeHtml(repository.rootName)}</strong></span>
    <span><span${textAttrs("meta.lockfile")}>${escapeHtml(tr(locale, "meta.lockfile"))}</span> <strong>${escapeHtml(repository.lockfile)}</strong></span>
    <span><span${textAttrs("meta.adapters")}>${escapeHtml(tr(locale, "meta.adapters"))}</span> <strong>${adapters}</strong></span>
    <span class="badge${repository.offline ? " badge--offline" : ""}"${textAttrs(offlineKey)}>${escapeHtml(tr(locale, offlineKey))}</span>
    ${generatedMeta}
  </div>
</header>
<main>
<section class="report-section" id="summary">
  ${sectionHeader("01", "section.01.title", locale)}
  <p class="section-note"${textAttrs("section.01.note", workspaceParams)}>${escapeHtml(tr(locale, "section.01.note", workspaceParams))}</p>
  <dl class="kpi-grid">${kpis.join("")}</dl>
</section>
<section class="report-section" id="findings">
  ${sectionHeader("02", "section.findings.title", locale)}
  <p class="section-note"${textAttrs("section.findings.note")}>${escapeHtml(tr(locale, "section.findings.note"))}</p>
  <div class="view-switcher" role="tablist" aria-label="${escapeHtml(tr(locale, "view.tabsA11y"))}"${ariaAttrs("view.tabsA11y")}>
    <button type="button" class="view-tab is-active" id="view-tab-table" role="tab" aria-selected="true" aria-controls="findings-table-panel" data-view="table"${textAttrs("view.table")}>${escapeHtml(tr(locale, "view.table"))}</button>
    <button type="button" class="view-tab" id="view-tab-graph" role="tab" aria-selected="false" aria-controls="findings-graph-panel" data-view="graph"${textAttrs("view.graph")}>${escapeHtml(tr(locale, "view.graph"))}</button>
  </div>
  <div class="view-panel view-panel--table" id="findings-table-panel" role="tabpanel" aria-labelledby="view-tab-table">
    <div class="controls" role="search">
      <div class="control-field">
        <label for="ledger-search"${textAttrs("findings.search.label")}>${escapeHtml(tr(locale, "findings.search.label"))}</label>
        <input type="search" id="ledger-search" placeholder="${escapeHtml(tr(locale, "findings.search.placeholder"))}"${placeholderAttrs("findings.search.placeholder")} autocomplete="off">
      </div>
      <div class="control-field">
        <label for="status-filter"${textAttrs("findings.status.label")}>${escapeHtml(tr(locale, "findings.status.label"))}</label>
        <select id="status-filter"><option value="all"${textAttrs("findings.status.all")}>${escapeHtml(tr(locale, "findings.status.all"))}</option>${statusOptions}</select>
      </div>
      <button type="button" class="control-button" id="expand-all"${textAttrs("findings.expandAll")}>${escapeHtml(tr(locale, "findings.expandAll"))}</button>
      <span class="control-count" id="finding-count" aria-live="polite">${escapeHtml(findingCountText)}</span>
    </div>
    <div class="table-wrap">
      <table>
        <caption class="sr-only"${textAttrs("table.caption")}>${escapeHtml(tr(locale, "table.caption"))}</caption>
        <thead><tr><th${textAttrs("table.status")}>${escapeHtml(tr(locale, "table.status"))}</th><th${textAttrs("table.package")}>${escapeHtml(tr(locale, "table.package"))}</th><th${textAttrs("table.workspace")}>${escapeHtml(tr(locale, "table.workspace"))}</th><th${textAttrs("table.declaredResolved")}>${escapeHtml(tr(locale, "table.declaredResolved"))}</th><th${textAttrs("table.depth")}>${escapeHtml(tr(locale, "table.depth"))}</th><th${textAttrs("table.proof")}>${escapeHtml(tr(locale, "table.proof"))}</th><th${textAttrs("table.evidence")}>${escapeHtml(tr(locale, "table.evidence"))}</th></tr></thead>
        <tbody>
          ${findingRows}
          <tr id="no-findings"${usage.length === 0 ? "" : " hidden"}><td colspan="7" class="empty"${textAttrs(findingEmptyKey)}>${escapeHtml(tr(locale, findingEmptyKey))}</td></tr>
        </tbody>
      </table>
    </div>
  </div>
  ${renderRouteGraphPanel(locale, routeGraphData.records.length, GRAPH_PAGE_SIZE)}
</section>
<section class="report-section" id="ratio">
  ${sectionHeader("03", "section.ratio.title", locale)}
  <p class="section-note"${textAttrs("section.ratio.note")}>${escapeHtml(tr(locale, "section.ratio.note"))}</p>
  ${renderRatioSection(locale, usage)}
  <p class="metric-strip">${metricStrip}</p>
</section>
<section class="report-section" id="diagnostics">
  ${sectionHeader("04", "section.diagnostics.title", locale)}
  <p class="section-note"${textAttrs("section.diagnostics.note")}>${escapeHtml(tr(locale, "section.diagnostics.note"))}</p>
  ${renderDiagnostics(locale, diagnostics)}
  <h3 class="subsection-title"${textAttrs("limits.title")}>${escapeHtml(tr(locale, "limits.title"))}</h3>
  <ul class="limits-list">
    <li${textAttrs("limits.1", { indeterminateCount: summary.indeterminateCount })}>${escapeHtml(tr(locale, "limits.1", { indeterminateCount: summary.indeterminateCount }))}</li>
    <li${textAttrs("limits.2")}>${escapeHtml(tr(locale, "limits.2"))}</li>
    <li${textAttrs("limits.3")}>${escapeHtml(tr(locale, "limits.3"))}</li>
    <li${textAttrs("limits.4")}>${escapeHtml(tr(locale, "limits.4"))}</li>
    <li${textAttrs("limits.5")}>${escapeHtml(tr(locale, "limits.5"))}</li>
  </ul>
</section>
${reachabilitySection}
${impactSection}
</main>
<footer class="footer">
  <p${textAttrs("footer.generated")}>${escapeHtml(tr(locale, "footer.generated"))}</p>
  <p class="mono">github.com/theaeltra/Zetilace-Sieve</p>
</footer>
</div>
<script>${script}</script>
</body>
</html>
`;

  return html.endsWith("\n") ? html : `${html}\n`;
}
