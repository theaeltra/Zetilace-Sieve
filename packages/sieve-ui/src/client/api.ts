import type {
  ApiErrorBody,
  RunResultResponse,
  RunSnapshot,
  RunSummary,
} from "../shared/api-types.js";
import type { CommandId, OptionValue } from "../shared/types.js";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: readonly { readonly key: string; readonly message: string }[];

  constructor(
    status: number,
    code: string,
    message: string,
    issues?: readonly { readonly key: string; readonly message: string }[],
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    if (issues !== undefined) {
      this.issues = issues;
    }
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (value === null || typeof value !== "object" || !("error" in value)) {
    return false;
  }
  const error = (value as { error?: unknown }).error;
  return (
    error !== null &&
    typeof error === "object" &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

async function parseError(response: Response): Promise<ApiRequestError> {
  let code = "REQUEST_FAILED";
  let message = `${response.status} ${response.statusText}`.trim();
  let issues: readonly { readonly key: string; readonly message: string }[] | undefined;
  try {
    const body: unknown = await response.json();
    if (isApiErrorBody(body)) {
      code = body.error.code;
      message = body.error.message;
      issues = body.error.issues;
    }
  } catch {
    /* keep status text */
  }
  return new ApiRequestError(response.status, code, message, issues);
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function fetchCapabilities<T>(): Promise<T> {
  return requestJson<T>("/api/capabilities");
}

export function fetchRuns(): Promise<{ readonly runs: RunSummary[] }> {
  return requestJson<{ readonly runs: RunSummary[] }>("/api/runs");
}

export function startRun(
  commandId: CommandId,
  params: Readonly<Record<string, OptionValue>>,
): Promise<RunSnapshot> {
  return postJson<RunSnapshot>("/api/runs", { commandId, params });
}

export function fetchRunResult(runId: string): Promise<RunResultResponse> {
  return requestJson<RunResultResponse>(`/api/runs/${encodeURIComponent(runId)}/result`);
}

export async function downloadExport(runId: string, format: string): Promise<void> {
  const response = await fetch("/api/export", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ runId, format }),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/i.exec(disposition);
  const filename = match?.[1] ?? `sieve-${runId}.${format === "html" ? "html" : format}`;
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
