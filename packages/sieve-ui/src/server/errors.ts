/** Error types shared by the local UI server and its CLI boundary. */

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Input/configuration error surfaced to CLI callers as exit code `2`. */
export class UiInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UiInputError";
  }
}

/** Path sandbox violation or missing path inside the active repository. */
export class PathSandboxError extends Error {
  readonly key: string;

  constructor(key: string, message: string) {
    super(message);
    this.key = key;
    this.name = "PathSandboxError";
  }
}

/** Error raised for a rejected UI run input (e.g. unknown workspace). */
export class RunInputError extends Error {
  readonly code: string;

  constructor(message: string, code = "INPUT_ERROR") {
    super(message);
    this.code = code;
    this.name = "RunInputError";
  }
}

/** Internal cancellation signal for an in-flight run. */
export class RunCancelledError extends Error {
  constructor() {
    super("Run cancelled.");
    this.name = "RunCancelledError";
  }
}

export function isUiInputError(error: unknown): boolean {
  return error instanceof UiInputError || (error instanceof Error && error.name === "UiInputError");
}
