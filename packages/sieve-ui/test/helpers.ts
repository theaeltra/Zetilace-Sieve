import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { startUiServer, type UiSession } from "../src/server/server.js";
import type {
  CapabilitiesResponse,
  RunEvent,
  RunResultResponse,
  RunSnapshot,
  RunSummary,
} from "../src/shared/api-types.js";

export const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
export const FIXTURES = path.join(REPO_ROOT, "fixtures");

export function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `sieve-ui-${prefix}-`));
}

export function makeTempClientDir(root: string): string {
  const clientDir = path.join(root, "client");
  fs.mkdirSync(path.join(clientDir, "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(clientDir, "index.html"),
    '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><link rel="stylesheet" href="/assets/app.css" /></head><body><div id="app"></div><script type="module" src="/assets/app.js"></script></body></html>\n',
  );
  fs.writeFileSync(path.join(clientDir, "assets", "app.js"), 'console.log("sieve-test");\n');
  fs.writeFileSync(path.join(clientDir, "assets", "app.css"), "body { color: #2c241d; }\n");
  return clientDir;
}

export function copyFixtureToTemp(fixture: string, root: string, name = fixture): string {
  const target = path.join(root, name);
  fs.cpSync(path.join(FIXTURES, fixture), target, { recursive: true });
  return target;
}

export async function startTestServer(
  repoDir: string,
  root: string,
  options: { readonly toolVersion?: string } = {},
): Promise<{ session: UiSession; clientDir: string }> {
  const clientDir = makeTempClientDir(root);
  const session = await startUiServer({
    cwd: repoDir,
    clientDir,
    port: 0,
    toolVersion: options.toolVersion ?? "1.2.3",
  });
  return { session, clientDir };
}

export async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export function authHeaders(session: UiSession): Record<string, string> {
  return { "X-Sieve-Token": session.token };
}

export async function getCapabilities(session: UiSession): Promise<CapabilitiesResponse> {
  const response = await fetch(`${session.origin}/api/capabilities`, {
    headers: authHeaders(session),
  });
  if (response.status !== 200) {
    throw new Error(`capabilities failed: ${response.status}`);
  }
  return readJson<CapabilitiesResponse>(response);
}

export async function postRun(
  session: UiSession,
  commandId: string,
  params: Readonly<Record<string, unknown>> = {},
): Promise<Response> {
  return fetch(`${session.origin}/api/runs`, {
    method: "POST",
    headers: {
      ...authHeaders(session),
      "Content-Type": "application/json",
      Origin: session.origin,
    },
    body: JSON.stringify({ commandId, params }),
  });
}

export async function startRunOrThrow(
  session: UiSession,
  commandId: string,
  params: Readonly<Record<string, unknown>> = {},
): Promise<RunSnapshot> {
  const response = await postRun(session, commandId, params);
  if (response.status !== 202) {
    throw new Error(`start run failed: ${response.status} ${await response.text()}`);
  }
  return readJson<RunSnapshot>(response);
}

export interface ParsedSseEvent {
  readonly id: number | null;
  readonly event: string;
  readonly data: unknown;
}

export function parseSse(body: string): ParsedSseEvent[] {
  const events: ParsedSseEvent[] = [];
  for (const block of body.split("\n\n")) {
    const lines = block.split("\n").filter((line) => line.length > 0 && !line.startsWith(":"));
    if (lines.length === 0) {
      continue;
    }
    let id: number | null = null;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("id: ")) {
        id = Number(line.slice(4));
      } else if (line.startsWith("event: ")) {
        event = line.slice(7);
      } else if (line.startsWith("data: ")) {
        dataLines.push(line.slice(6));
      }
    }
    if (dataLines.length > 0) {
      events.push({
        id,
        event,
        data: JSON.parse(dataLines.join("\n")),
      });
    }
  }
  return events;
}

/** Opens the run SSE stream; the server closes it after a terminal event. */
export async function collectRunEvents(
  session: UiSession,
  runId: string,
): Promise<ParsedSseEvent[]> {
  const response = await fetch(`${session.origin}/api/runs/${encodeURIComponent(runId)}/stream`, {
    headers: authHeaders(session),
  });
  if (response.status !== 200) {
    throw new Error(`stream failed: ${response.status} ${await response.text()}`);
  }
  return parseSse(await response.text());
}

export async function waitForRun(
  session: UiSession,
  commandId: string,
  params: Readonly<Record<string, unknown>> = {},
): Promise<{
  readonly snapshot: RunSnapshot;
  readonly events: ParsedSseEvent[];
  readonly resultResponse: Response;
}> {
  const snapshot = await startRunOrThrow(session, commandId, params);
  const events = await collectRunEvents(session, snapshot.run.id);
  const resultResponse = await fetch(
    `${session.origin}/api/runs/${encodeURIComponent(snapshot.run.id)}/result`,
    { headers: authHeaders(session) },
  );
  return { snapshot, events, resultResponse };
}

export async function fetchResultOrThrow(
  session: UiSession,
  runId: string,
): Promise<RunResultResponse> {
  const response = await fetch(`${session.origin}/api/runs/${encodeURIComponent(runId)}/result`, {
    headers: authHeaders(session),
  });
  if (response.status !== 200) {
    throw new Error(`result failed: ${response.status} ${await response.text()}`);
  }
  return readJson<RunResultResponse>(response);
}

export async function listRuns(session: UiSession): Promise<RunSummary[]> {
  const response = await fetch(`${session.origin}/api/runs`, {
    headers: authHeaders(session),
  });
  if (response.status !== 200) {
    throw new Error(`list runs failed: ${response.status}`);
  }
  return (await readJson<{ runs: RunSummary[] }>(response)).runs;
}

export function terminalEvent(events: readonly ParsedSseEvent[]): ParsedSseEvent | undefined {
  return events.find((event) => event.event === "complete" || event.event === "error");
}

export function runEvents(events: readonly ParsedSseEvent[]): RunEvent[] {
  return events.map((event) => event.data as RunEvent);
}

export interface RawHttpResponse {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

/** Sends a raw HTTP request with full control over Host/Origin/path. */
export function rawRequest(
  port: number,
  options: {
    readonly method?: string;
    readonly path: string;
    readonly headers?: Record<string, string>;
    readonly body?: string;
  },
): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: options.method ?? "GET",
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}
