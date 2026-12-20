/**
 * `@zetilace/sieve-reporter` — canonical JSON, SARIF 2.1.0, standalone offline
 * editorial HTML, and calm terminal formatting for Zetilace Sieve reports.
 */

export type {
  ChangeImpactRecord,
  DiagnosticRecord,
  LockfileKind,
  ReachabilityProof,
  SchemaVersion,
  SieveReport,
  SieveSummary,
} from "@zetilace/sieve-graph";
export type { HtmlRenderOptions } from "./html.js";
export { escapeHtml, renderHtml } from "./html.js";
export type { ReportLocale, TranslationParams } from "./i18n.js";
export {
  I18N_DICT,
  REPORT_LANG_STORAGE_KEY,
  resolveReportLocale,
  translateReportText,
} from "./i18n.js";
export type { JsonRenderOptions } from "./json.js";
export { renderJson } from "./json.js";
export type {
  RouteGraphData,
  RouteGraphDuplicate,
  RouteGraphEvidence,
  RouteGraphRecord,
  RouteGraphWorkspace,
} from "./route-graph.js";
export { buildRouteGraphData } from "./route-graph.js";
export { renderSarif } from "./sarif.js";
export type { TerminalRenderOptions } from "./terminal.js";
export { renderTerminal } from "./terminal.js";
