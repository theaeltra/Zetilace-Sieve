import fs from "node:fs";
import fsp from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDependencyGraph, compareText, SCHEMA_VERSION } from "@zetilace/sieve-graph";

import type {
  ApiErrorBody,
  CapabilitiesResponse,
  RunEvent,
  RunSnapshot,
} from "../shared/api-types.js";
import { UI_LOCALES } from "../shared/i18n.js";
import { COMMAND_CATEGORIES, COMMAND_REGISTRY, isCommandId } from "../shared/registry.js";
import type { CommandValidationIssue, LocalizedText } from "../shared/types.js";
import { CommandParamValidationError } from "../shared/validation.js";
import {
  errorMessage,
  PathSandboxError,
  RunCancelledError,
  RunInputError,
  UiInputError,
} from "./errors.js";
import { EXPORT_FORMATS, renderExport } from "./export.js";
import { canonicalizeRepositoryRoot } from "./paths.js";
import { prepareRun } from "./prepare.js";
import { executeRun, GRAPH_COMMANDS } from "./runners.js";
import {
  buildSessionCookie,
  extractBearerToken,
  generateSessionToken,
  isAllowedHost,
  isAllowedOrigin,
  parseCookies,
  SESSION_COOKIE_NAME,
  securityHeaders,
  tokenMatches,
} from "./security.js";
import { createStaticResolver, type StaticResolver } from "./static.js";
import { RunStore } from "./store.js";

export interface StartUiServerOptions {
  /** Repository directory (must contain package.json). Defaults to process.cwd(). */
  readonly cwd?: string;
  /** Loopback TCP port; 0 (default) chooses an ephemeral port. */
  readonly port?: number;
  /** Built dashboard assets directory. Defaults to the package dist/client. */
  readonly clientDir?: string;
  /** Version reported in generated report envelopes and capabilities. */
  readonly toolVersion?: string;
}

export interface UiSession {
  readonly url: string;
  readonly port: number;
  readonly host: "127.0.0.1";
  readonly token: string;
  /** Canonical repository root the server is sandboxed to. */
  readonly repoRoot: string;
  readonly repoName: string;
  /** Local-only JSON API base URL (`http://127.0.0.1:<port>`). */
  readonly origin: string;
  close(): Promise<void>;
}

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: readonly CommandValidationIssue[];
  readonly allow?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { readonly issues?: readonly CommandValidationIssue[]; readonly allow?: string } = {},
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    if (options.issues !== undefined) {
      this.issues = options.issues;
    }
    if (options.allow !== undefined) {
      this.allow = options.allow;
    }
  }
}

interface RepositoryCapabilities {
  readonly rootName: string;
  readonly lockfile: CapabilitiesResponse["repository"]["lockfile"];
  readonly workspaceNames: readonly string[];
}

function readPackageVersion(): string {
  // Works from `src/server/server.ts` (../../package.json) and from bundled
  // `dist/index.js` (../package.json) or `dist/server/index.js`.
  for (const relative of ["../package.json", "../../package.json"]) {
    try {
      const text = fs.readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
      const parsed: unknown = JSON.parse(text);
      if (
        parsed !== null &&
        typeof parsed === "object" &&
        "version" in parsed &&
        typeof parsed.version === "string" &&
        parsed.version.length > 0
      ) {
        return parsed.version;
      }
    } catch {
      /* try next candidate */
    }
  }
  return "0.0.0";
}

function readRepoName(repoRoot: string): string {
  try {
    const text = fs.readFileSync(path.join(repoRoot, "package.json"), "utf8");
    const parsed: unknown = JSON.parse(text);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "name" in parsed &&
      typeof parsed.name === "string" &&
      parsed.name.length > 0
    ) {
      return parsed.name;
    }
  } catch {
    /* fall through */
  }
  return path.basename(repoRoot);
}

function defaultClientDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Covers source (`src/server`), bundled ESM (`dist`), nested server bundle
  // (`dist/server`), and installed package layouts deterministically.
  const candidates = [
    path.resolve(here, "client"),
    path.resolve(here, "../client"),
    path.resolve(here, "../../dist/client"),
    path.resolve(here, "../dist/client"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }
  return candidates[0] as string;
}

const HONEST_LIMITS: readonly LocalizedText[] = [
  {
    en: "Dynamic imports, dynamic require, eval, and new Function() are reported as INDETERMINATE — the UI never guesses USED or UNUSED.",
    id: "Import dinamis, require dinamis, eval, dan new Function() dilaporkan sebagai INDETERMINATE — UI tidak pernah menebak USED atau UNUSED.",
  },
  {
    en: "Route Graph is available only for commands that produce a full Sieve report (scan, report, reach, impact); other commands present structured evidence tables.",
    id: "Graf Rute hanya tersedia untuk perintah yang menghasilkan laporan Sieve lengkap (scan, report, reach, impact); perintah lain menampilkan tabel bukti terstruktur.",
  },
  {
    en: "Every run executes locally inside the active repository sandbox on 127.0.0.1 with zero network requests, telemetry, or cloud uploads.",
    id: "Setiap eksekusi berjalan lokal di dalam sandbox repositori aktif pada 127.0.0.1 tanpa permintaan jaringan, telemetri, atau unggahan awan.",
  },
  {
    en: "Exports are rendered in memory and downloaded by the browser; the dashboard never writes report artifacts into the repository. Only intel sync writes its local SQLite cache inside the sandbox.",
    id: "Ekspor dirender di memori dan diunduh oleh peramban; dasbor tidak pernah menulis artefak laporan ke repositori. Hanya intel sync yang menulis cache SQLite lokalnya di dalam sandbox.",
  },
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function applySecurityHeaders(res: ServerResponse): void {
  for (const [name, value] of Object.entries(securityHeaders())) {
    res.setHeader(name, value);
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  method: string,
  extraHeaders: Record<string, string> = {},
): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  const body = `${JSON.stringify(payload)}\n`;
  applySecurityHeaders(res);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(body));
  res.setHeader("Cache-Control", "no-store");
  for (const [name, value] of Object.entries(extraHeaders)) {
    res.setHeader(name, value);
  }
  if (method === "HEAD") {
    res.end();
    return;
  }
  res.end(body);
}

function sendErrorBody(
  res: ServerResponse,
  status: number,
  error: ApiErrorBody["error"],
  method: string,
  extraHeaders: Record<string, string> = {},
): void {
  sendJson(res, status, { error }, method, extraHeaders);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const contentType = req.headers["content-type"] ?? "";
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime !== "application/json") {
    throw new HttpError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Requests with a JSON body must use Content-Type: application/json.",
    );
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buffer.length;
    if (total > 1024 * 1024) {
      throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds the 1 MiB limit.");
    }
    chunks.push(buffer);
  }
  if (total === 0) {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}

function decodePathSegment(raw: string): string | undefined {
  try {
    return decodeURIComponent(raw);
  } catch {
    return undefined;
  }
}

function errorToHttp(error: unknown): {
  status: number;
  body: ApiErrorBody["error"];
  headers: Record<string, string>;
} {
  if (error instanceof HttpError) {
    return {
      status: error.status,
      body: {
        code: error.code,
        message: error.message,
        ...(error.issues !== undefined ? { issues: error.issues } : {}),
      },
      headers: error.allow !== undefined ? { Allow: error.allow } : {},
    };
  }
  if (error instanceof CommandParamValidationError) {
    return {
      status: 400,
      body: {
        code: "INVALID_PARAMS",
        message: error.message,
        issues: error.issues,
      },
      headers: {},
    };
  }
  if (error instanceof PathSandboxError) {
    return {
      status: 400,
      body: { code: "PATH_OUTSIDE_REPOSITORY", message: error.message },
      headers: {},
    };
  }
  if (error instanceof RunInputError) {
    return {
      status: 400,
      body: { code: error.code, message: error.message },
      headers: {},
    };
  }
  if (error instanceof UiInputError) {
    return {
      status: 400,
      body: { code: "INPUT_ERROR", message: error.message },
      headers: {},
    };
  }
  if (error instanceof RunCancelledError) {
    return {
      status: 409,
      body: { code: "RUN_CANCELLED", message: error.message },
      headers: {},
    };
  }
  return {
    status: 500,
    body: { code: "INTERNAL_ERROR", message: errorMessage(error) },
    headers: {},
  };
}

/**
 * Starts a local-only dashboard HTTP server on 127.0.0.1 with per-session
 * token authentication, strict Host/Origin validation, path sandboxing, and a
 * static client runtime.
 */
export async function startUiServer(options: StartUiServerOptions = {}): Promise<UiSession> {
  const repoRoot = canonicalizeRepositoryRoot(options.cwd ?? process.cwd());
  const requestedPort = options.port ?? 0;
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
    throw new UiInputError(`Invalid port: ${String(options.port)} (expected 0–65535).`);
  }
  const clientResolver: StaticResolver = createStaticResolver(
    options.clientDir ?? defaultClientDir(),
  );
  const toolVersion = options.toolVersion ?? readPackageVersion();
  const repoName = readRepoName(repoRoot);
  const token = generateSessionToken();
  const store = new RunStore();
  const sseResponses = new Set<ServerResponse>();

  let cachedRepo: RepositoryCapabilities | undefined;
  const getRepoCapabilities = (): RepositoryCapabilities => {
    if (cachedRepo === undefined) {
      const result = buildDependencyGraph(repoRoot);
      cachedRepo = {
        rootName: result.rootName,
        lockfile: result.graph.lockfile,
        workspaceNames: result.graph.workspaces
          .map((workspace) => workspace.name)
          .sort(compareText),
      };
    }
    return cachedRepo;
  };

  let actualPort = requestedPort;
  const currentPort = (): number => {
    const address = server.address();
    if (address !== null && typeof address === "object") {
      return address.port;
    }
    return actualPort;
  };

  interface AuthResult {
    readonly ok: boolean;
    readonly via?: "query" | "header" | "cookie";
  }

  const authenticate = (req: IncomingMessage, url: URL): AuthResult => {
    const queryToken = url.searchParams.has("token")
      ? (url.searchParams.get("token") ?? "")
      : undefined;
    if (queryToken !== undefined) {
      return tokenMatches(queryToken, token) ? { ok: true, via: "query" } : { ok: false };
    }
    const explicitHeader =
      typeof req.headers["x-sieve-token"] === "string"
        ? req.headers["x-sieve-token"]
        : extractBearerToken(req.headers.authorization);
    if (explicitHeader !== undefined) {
      return tokenMatches(explicitHeader, token) ? { ok: true, via: "header" } : { ok: false };
    }
    const cookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME];
    if (cookieToken !== undefined) {
      return tokenMatches(cookieToken, token) ? { ok: true, via: "cookie" } : { ok: false };
    }
    return { ok: false };
  };

  const requireMeta = (req: IncomingMessage, port: number): void => {
    if (!isAllowedHost(req.headers.host, port)) {
      throw new HttpError(403, "FORBIDDEN_HOST", "Host header is not the local Sieve server.");
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !isAllowedOrigin(origin, port)) {
      throw new HttpError(403, "FORBIDDEN_ORIGIN", "Origin is not the local Sieve dashboard.");
    }
  };

  const sendCapabilities = (res: ServerResponse, method: string): void => {
    const repo = getRepoCapabilities();
    const port = currentPort();
    const capabilities: CapabilitiesResponse = {
      app: {
        name: "Zetilace Sieve",
        version: toolVersion,
        schemaVersion: SCHEMA_VERSION,
        tagline: "From First Logic to Infinite Scale.",
      },
      repository: {
        rootName: repo.rootName,
        rootDir: repoRoot,
        lockfile: repo.lockfile,
        workspaceCount: repo.workspaceNames.length,
        workspaceNames: repo.workspaceNames,
      },
      server: {
        host: "127.0.0.1",
        port,
        localOnly: true,
      },
      locales: UI_LOCALES,
      categories: COMMAND_CATEGORIES,
      commands: COMMAND_REGISTRY,
      graphCommands: GRAPH_COMMANDS,
      exportFormats: EXPORT_FORMATS,
      limits: HONEST_LIMITS,
    };
    sendJson(res, 200, capabilities, method);
  };

  const startRun = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const body = await readJsonBody(req);
    if (!isPlainRecord(body)) {
      throw new HttpError(400, "INVALID_REQUEST", "Request body must be a JSON object.");
    }
    for (const key of Object.keys(body)) {
      if (key !== "commandId" && key !== "params") {
        throw new HttpError(400, "INVALID_REQUEST", `Unknown request field "${key}".`);
      }
    }
    const commandId = body["commandId"];
    if (typeof commandId !== "string" || commandId.length === 0) {
      throw new HttpError(400, "INVALID_REQUEST", 'Request field "commandId" must be a string.');
    }
    if (!isCommandId(commandId)) {
      throw new HttpError(400, "UNKNOWN_COMMAND", `Unknown command "${commandId}".`);
    }
    const params = body["params"] === undefined ? {} : body["params"];
    const prepared = prepareRun(commandId, params, repoRoot);
    const snapshot: RunSnapshot = store.createRun({
      commandId: prepared.commandId,
      command: prepared.command,
      params: prepared.params,
    });
    const runId = snapshot.run.id;
    setImmediate(() => {
      void executeRun({
        prepared,
        repoRoot,
        toolVersion,
        store,
        runId,
      });
    });
    sendJson(res, 202, snapshot, req.method ?? "POST");
  };

  const streamRun = (res: ServerResponse, runId: string): void => {
    if (!store.hasRun(runId)) {
      throw new HttpError(404, "RUN_NOT_FOUND", `Run not found: ${runId}`);
    }
    applySecurityHeaders(res);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    sseResponses.add(res);

    let ended = false;
    let subscribed = false;
    let endAfterReplay = false;
    let unsubscribe: () => void = () => {};

    const heartbeat = setInterval(() => {
      if (!ended && !res.writableEnded && !res.destroyed) {
        res.write(": keep-alive\n\n");
      }
    }, 15_000);
    heartbeat.unref?.();

    const finish = (): void => {
      if (ended) {
        return;
      }
      ended = true;
      clearInterval(heartbeat);
      sseResponses.delete(res);
      unsubscribe();
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    };

    const writeEvent = (event: RunEvent): void => {
      if (ended || res.writableEnded || res.destroyed) {
        return;
      }
      res.write(`id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };

    unsubscribe = store.subscribe(runId, (event) => {
      writeEvent(event);
      if (event.type === "complete" || event.type === "error") {
        if (subscribed) {
          finish();
        } else {
          endAfterReplay = true;
        }
      }
    });
    subscribed = true;
    if (endAfterReplay) {
      finish();
    }
    res.on("close", () => {
      if (!ended) {
        ended = true;
        clearInterval(heartbeat);
        sseResponses.delete(res);
        unsubscribe();
      }
    });
  };

  const sendRunResult = (res: ServerResponse, method: string, runId: string): void => {
    if (!store.hasRun(runId)) {
      throw new HttpError(404, "RUN_NOT_FOUND", `Run not found: ${runId}`);
    }
    const result = store.getResult(runId);
    if (result === undefined) {
      const summary = store.getSummary(runId);
      throw new HttpError(
        409,
        "RUN_NOT_COMPLETED",
        `Run ${runId} is ${summary?.status ?? "unavailable"}.`,
      );
    }
    sendJson(res, 200, result, method);
  };

  const exportArtifact = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const body = await readJsonBody(req);
    if (!isPlainRecord(body)) {
      throw new HttpError(400, "INVALID_REQUEST", "Request body must be a JSON object.");
    }
    for (const key of Object.keys(body)) {
      if (key !== "runId" && key !== "format") {
        throw new HttpError(400, "INVALID_REQUEST", `Unknown request field "${key}".`);
      }
    }
    const runId = body["runId"];
    if (typeof runId !== "string" || runId.length === 0) {
      throw new HttpError(400, "INVALID_REQUEST", 'Request field "runId" must be a string.');
    }
    if (!store.hasRun(runId)) {
      throw new HttpError(404, "RUN_NOT_FOUND", `Run not found: ${runId}`);
    }
    const result = store.getResult(runId);
    if (result === undefined) {
      const summary = store.getSummary(runId);
      throw new HttpError(
        409,
        "RUN_NOT_COMPLETED",
        `Run ${runId} is ${summary?.status ?? "unavailable"}.`,
      );
    }
    const requestedFormat = body["format"];
    if (requestedFormat !== undefined && typeof requestedFormat !== "string") {
      throw new HttpError(400, "INVALID_REQUEST", 'Field "format" must be a string.');
    }
    const exportInfo = EXPORT_FORMATS[result.data.commandId];
    const format = requestedFormat ?? exportInfo.defaultFormat;
    if (!exportInfo.formats.includes(format)) {
      throw new HttpError(
        400,
        "INVALID_EXPORT_FORMAT",
        `Export format "${format}" is not supported for "${result.data.commandId}".`,
      );
    }
    const artifact = renderExport(result.data, result.run.params, format);
    const filename = `sieve-${result.data.commandId}-${result.run.id}.${artifact.extension}`;
    applySecurityHeaders(res);
    res.statusCode = 200;
    res.setHeader("Content-Type", artifact.contentType);
    res.setHeader("Content-Length", Buffer.byteLength(artifact.body));
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.end(artifact.body);
  };

  const serveStatic = async (
    res: ServerResponse,
    pathname: string,
    method: string,
  ): Promise<void> => {
    const resolution = clientResolver.resolve(pathname);
    if (!resolution.ok) {
      sendErrorBody(
        res,
        resolution.status,
        {
          code: resolution.status === 400 ? "INVALID_PATH" : "NOT_FOUND",
          message: resolution.message,
        },
        method,
      );
      return;
    }
    let content: Buffer;
    try {
      content = await fsp.readFile(resolution.asset.filePath);
    } catch {
      sendErrorBody(res, 404, { code: "NOT_FOUND", message: "Not found." }, method);
      return;
    }
    applySecurityHeaders(res);
    res.statusCode = 200;
    res.setHeader("Content-Type", resolution.asset.contentType);
    res.setHeader("Content-Length", content.length);
    res.setHeader("Cache-Control", resolution.asset.cacheControl);
    if (method === "HEAD") {
      res.end();
      return;
    }
    res.end(content);
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = (req.method ?? "GET").toUpperCase();
    const port = currentPort();
    const rawUrl = req.url ?? "/";
    if (rawUrl.startsWith("//")) {
      throw new HttpError(400, "INVALID_PATH", "Invalid request path.");
    }
    const url = (() => {
      try {
        return new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
      } catch {
        throw new HttpError(400, "INVALID_URL", "Malformed request URL.");
      }
    })();
    const pathname = url.pathname;
    requireMeta(req, port);

    const queryToken = url.searchParams.has("token")
      ? (url.searchParams.get("token") ?? "")
      : undefined;
    if (queryToken !== undefined && !tokenMatches(queryToken, token)) {
      throw new HttpError(401, "UNAUTHORIZED", "Invalid session token.");
    }

    const apiPath = pathname === "/api" || pathname.startsWith("/api/");
    if (queryToken !== undefined && (method === "GET" || method === "HEAD") && !apiPath) {
      if (!pathname.startsWith("/") || pathname.startsWith("//") || pathname.includes("\\")) {
        throw new HttpError(400, "INVALID_PATH", "Invalid request path.");
      }
      const remaining = new URLSearchParams(url.searchParams);
      remaining.delete("token");
      const search = remaining.toString();
      const location = `${pathname}${search.length > 0 ? `?${search}` : ""}`;
      applySecurityHeaders(res);
      res.statusCode = 302;
      res.setHeader("Set-Cookie", buildSessionCookie(token));
      res.setHeader("Location", location);
      res.setHeader("Cache-Control", "no-store");
      res.end();
      return;
    }

    if (apiPath) {
      const auth = authenticate(req, url);
      if (!auth.ok) {
        sendErrorBody(
          res,
          401,
          {
            code: "UNAUTHORIZED",
            message:
              "A valid session token is required. Open the session URL printed by `zsieve ui`.",
          },
          method,
          { "WWW-Authenticate": "Bearer" },
        );
        return;
      }
      if (
        method !== "GET" &&
        method !== "HEAD" &&
        auth.via === "cookie" &&
        req.headers.origin === undefined
      ) {
        throw new HttpError(
          403,
          "FORBIDDEN_ORIGIN",
          "Mutating requests authenticated by cookie require a same-origin Origin header.",
        );
      }

      if (pathname === "/api/capabilities") {
        if (method !== "GET") {
          throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed.", {
            allow: "GET",
          });
        }
        sendCapabilities(res, method);
        return;
      }

      if (pathname === "/api/runs") {
        if (method === "GET") {
          sendJson(res, 200, { runs: store.listRuns() }, method);
          return;
        }
        if (method === "POST") {
          await startRun(req, res);
          return;
        }
        throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed.", {
          allow: "GET, POST",
        });
      }

      const streamMatch = /^\/api\/runs\/([^/]+)\/stream$/.exec(pathname);
      if (streamMatch !== null) {
        if (method !== "GET") {
          throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed.", {
            allow: "GET",
          });
        }
        const runId = decodePathSegment(streamMatch[1] ?? "");
        if (runId === undefined) {
          throw new HttpError(400, "INVALID_REQUEST", "Malformed run id.");
        }
        streamRun(res, runId);
        return;
      }

      const resultMatch = /^\/api\/runs\/([^/]+)\/result$/.exec(pathname);
      if (resultMatch !== null) {
        if (method !== "GET") {
          throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed.", {
            allow: "GET",
          });
        }
        const runId = decodePathSegment(resultMatch[1] ?? "");
        if (runId === undefined) {
          throw new HttpError(400, "INVALID_REQUEST", "Malformed run id.");
        }
        sendRunResult(res, method, runId);
        return;
      }

      if (pathname === "/api/export") {
        if (method !== "POST") {
          throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed.", {
            allow: "POST",
          });
        }
        await exportArtifact(req, res);
        return;
      }

      throw new HttpError(404, "NOT_FOUND", "Unknown API endpoint.");
    }

    if (method !== "GET" && method !== "HEAD") {
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "Method not allowed.", {
        allow: "GET, HEAD",
      });
    }
    await serveStatic(res, pathname, method);
  };

  const server = http.createServer((req, res) => {
    void handleRequest(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
        return;
      }
      const mapped = errorToHttp(error);
      const method = (req.method ?? "GET").toUpperCase();
      if (mapped.status >= 500) {
        // Keep error details in the local response only; never log network data.
        sendErrorBody(res, mapped.status, mapped.body, method, mapped.headers);
        return;
      }
      sendErrorBody(res, mapped.status, mapped.body, method, mapped.headers);
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException): void => {
      server.off("listening", onListening);
      if (error.code === "EADDRINUSE") {
        reject(new UiInputError(`Local port ${requestedPort} is already in use.`));
        return;
      }
      reject(new UiInputError(`Unable to start local UI server: ${errorMessage(error)}`));
    };
    const onListening = (): void => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(requestedPort, "127.0.0.1");
  });

  const address = server.address();
  if (address === null || typeof address !== "object") {
    server.close();
    throw new UiInputError("Unable to determine the local UI server port.");
  }
  actualPort = address.port;
  const origin = `http://127.0.0.1:${actualPort}`;
  const url = `${origin}/?token=${encodeURIComponent(token)}`;

  let closePromise: Promise<void> | undefined;
  const close = (): Promise<void> => {
    if (closePromise !== undefined) {
      return closePromise;
    }
    closePromise = (async () => {
      store.cancelAll();
      for (const response of [...sseResponses]) {
        try {
          if (!response.writableEnded && !response.destroyed) {
            response.end();
          }
        } catch {
          /* best-effort stream close */
        }
      }
      sseResponses.clear();
      server.closeIdleConnections?.();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    })();
    return closePromise;
  };

  return {
    url,
    port: actualPort,
    host: "127.0.0.1",
    token,
    repoRoot,
    repoName,
    origin,
    close,
  };
}

/** Best-effort local browser opener; skipped in tests/CI and never throws. */
export function openUrlBestEffort(url: string): void {
  if (process.env["VITEST"] || process.env["CI"] || process.env["SIEVE_NO_OPEN"]) {
    return;
  }
  try {
    // Dynamic import avoids pulling child_process when programmatic callers
    // only start the server.
    void import("node:child_process").then(({ spawn }) => {
      let command: string;
      let args: string[];
      if (process.platform === "darwin") {
        command = "open";
        args = [url];
      } else if (process.platform === "win32") {
        command = "cmd";
        args = ["/c", "start", "", url];
      } else {
        command = "xdg-open";
        args = [url];
      }
      const child = spawn(command, args, { detached: true, stdio: "ignore" });
      child.on("error", () => {
        /* opener missing or blocked: session URL was already printed */
      });
      child.unref();
    });
  } catch {
    /* best-effort only */
  }
}
