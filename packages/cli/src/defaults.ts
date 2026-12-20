/**
 * Shared CLI defaults for optional output paths and compact format flags.
 * Kept tiny and dependency-free so command handlers and the argument
 * normalizer resolve the same smart defaults.
 */

/** Internal marker injected when `-o` / `--out` is passed without a path. */
export const SMART_OUT_SENTINEL = "__SIEVE_SMART_OUT__";

/** Directory used for generated files when no explicit path is supplied. */
export const DEFAULT_OUTPUT_DIR = ".sieve";

/** Resolves the deterministic default file path for a format. */
export function defaultOutputPath(format: string): string {
  switch (format) {
    case "html":
      return `${DEFAULT_OUTPUT_DIR}/report.html`;
    case "json":
      return `${DEFAULT_OUTPUT_DIR}/report.json`;
    case "sarif":
      return `${DEFAULT_OUTPUT_DIR}/report.sarif`;
    default:
      return `${DEFAULT_OUTPUT_DIR}/report.txt`;
  }
}

/**
 * Resolves `--out`:
 * - explicit path is preserved;
 * - bare `-o`/`--out` uses the per-format default path;
 * - `--open` without a path also writes to the default path first.
 */
export function resolveOutputPath(
  out: string | undefined,
  format: string,
  open: boolean,
): string | undefined {
  if (out === SMART_OUT_SENTINEL) {
    return defaultOutputPath(format);
  }
  if (out !== undefined) {
    return out;
  }
  return open ? defaultOutputPath(format) : undefined;
}

/** Maps the user-facing `table` alias to the canonical `text` format. */
export function mapFormatAlias(value: string): string {
  return value === "table" ? "text" : value;
}
