import { renderHtml, renderJson, renderSarif, renderTerminal } from "@zetilace/sieve-reporter";

import type { ExportFormatInfo, RunResultData } from "../shared/api-types.js";
import type { CommandId } from "../shared/types.js";
import { RunInputError } from "./errors.js";

const JSON_ONLY: ExportFormatInfo = { formats: ["json"], defaultFormat: "json" };
const HTML_JSON_SARIF: ExportFormatInfo = {
  formats: ["html", "json", "sarif"],
  defaultFormat: "html",
};
const TEXT_JSON_SARIF_HTML: ExportFormatInfo = {
  formats: ["text", "json", "sarif", "html"],
  defaultFormat: "html",
};
const TEXT_JSON_HTML: ExportFormatInfo = {
  formats: ["text", "json", "html"],
  defaultFormat: "html",
};

/** Downloadable artifact formats per command, derived from real CLI formats. */
export const EXPORT_FORMATS: Readonly<Record<CommandId, ExportFormatInfo>> = {
  scan: TEXT_JSON_SARIF_HTML,
  trace: JSON_ONLY,
  unused: JSON_ONLY,
  cycles: JSON_ONLY,
  report: HTML_JSON_SARIF,
  reach: TEXT_JSON_SARIF_HTML,
  impact: TEXT_JSON_HTML,
  "intel-sync": JSON_ONLY,
  "intel-status": JSON_ONLY,
};

export interface ExportArtifact {
  readonly body: string;
  readonly contentType: string;
  readonly extension: string;
}

function ensureTrailingNewline(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}

function stringParam(params: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = params[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function renderReportArtifact(
  result: Extract<RunResultData, { readonly report: unknown }>,
  params: Readonly<Record<string, unknown>>,
  format: string,
  commandId: CommandId,
): ExportArtifact {
  const report = result.report;
  const lang = stringParam(params, "lang") === "id" ? "id" : "en";
  switch (format) {
    case "html": {
      const title = stringParam(params, "title");
      const theme = stringParam(params, "theme") === "dark" ? "dark" : "light";
      const body = renderHtml(report, {
        theme: commandId === "report" ? theme : "light",
        lang,
        ...(title !== undefined ? { title } : {}),
      });
      return { body, contentType: "text/html; charset=utf-8", extension: "html" };
    }
    case "json":
      return {
        body: renderJson(report, { deterministic: true }),
        contentType: "application/json; charset=utf-8",
        extension: "json",
      };
    case "sarif":
      return {
        body: renderSarif(report),
        contentType: "application/sarif+json; charset=utf-8",
        extension: "sarif",
      };
    case "text":
      return {
        body: ensureTrailingNewline(renderTerminal(report, { noColor: true, color: false })),
        contentType: "text/plain; charset=utf-8",
        extension: "txt",
      };
    default:
      throw new RunInputError(
        `Export format "${format}" is not supported for "${commandId}".`,
        "INVALID_EXPORT_FORMAT",
      );
  }
}

/**
 * Renders a completed run result into a downloadable artifact without writing
 * to the repository or invoking any external renderer.
 */
export function renderExport(
  result: RunResultData,
  params: Readonly<Record<string, unknown>>,
  format: string,
): ExportArtifact {
  const info = EXPORT_FORMATS[result.commandId];
  if (!info.formats.includes(format)) {
    throw new RunInputError(
      `Export format "${format}" is not supported for "${result.commandId}".`,
      "INVALID_EXPORT_FORMAT",
    );
  }
  switch (result.commandId) {
    case "scan":
    case "report":
    case "reach":
    case "impact":
      return renderReportArtifact(result, params, format, result.commandId);
    case "trace":
    case "unused":
    case "cycles":
    case "intel-sync":
    case "intel-status":
      return {
        body: `${JSON.stringify(result.payload, null, 2)}\n`,
        contentType: "application/json; charset=utf-8",
        extension: "json",
      };
  }
}
