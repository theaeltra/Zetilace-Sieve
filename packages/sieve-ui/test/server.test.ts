import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UiSession } from "../src/server/server.js";
import { startUiServer } from "../src/server/server.js";
import type { ApiErrorBody, RunResultResponse, RunSnapshot } from "../src/shared/api-types.js";
import {
  authHeaders,
  collectRunEvents,
  copyFixtureToTemp,
  fetchResultOrThrow,
  getCapabilities,
  listRuns,
  makeTempDir,
  postRun,
  type RawHttpResponse,
  rawRequest,
  readJson,
  runEvents,
  startRunOrThrow,
  startTestServer,
  terminalEvent,
} from "./helpers.js";

describe("local UI HTTP server security and API", () => {
  let tempRoot: string;
  let repoDir: string;
  let session: UiSession;

  beforeAll(async () => {
    tempRoot = makeTempDir("server");
    repoDir = copyFixtureToTemp("node-basic", tempRoot, "repo");
    const started = await startTestServer(repoDir, tempRoot, { toolVersion: "1.2.3" });
    session = started.session;
  });

  afterAll(async () => {
    await session.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("starts on loopback with an ephemeral port, random token, and sandboxed repo root", () => {
    const parsed = new URL(session.url);
    expect(parsed.protocol).toBe("http:");
    expect(parsed.hostname).toBe("127.0.0.1");
    expect(parsed.port).toBe(String(session.port));
    expect(session.port).toBeGreaterThan(0);
    expect(session.host).toBe("127.0.0.1");
    expect(session.origin).toBe(`http://127.0.0.1:${session.port}`);
    expect(session.repoRoot).toBe(fs.realpathSync(repoDir));
    expect(session.repoName).toBe("node-basic-fixture");
    expect(parsed.searchParams.get("token")).toBe(session.token);
    expect(session.token.length).toBeGreaterThanOrEqual(40);
  });

  it("rejects unauthenticated API requests and exposes capabilities with a valid token", async () => {
    const anonymous = await fetch(`${session.origin}/api/capabilities`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(anonymous.headers.get("cache-control")).toBe("no-store");
    expect(anonymous.headers.get("www-authenticate")).toBe("Bearer");
    expect(await readJson<ApiErrorBody>(anonymous)).toMatchObject({
      error: { code: "UNAUTHORIZED" },
    });
    expect(anonymous.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(anonymous.headers.get("access-control-allow-origin")).toBeNull();

    const invalidQuery = await fetch(`${session.origin}/api/capabilities?token=wrong`);
    expect(invalidQuery.status).toBe(401);

    const bearer = await fetch(`${session.origin}/api/capabilities`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    expect(bearer.status).toBe(200);

    const query = await fetch(`${session.origin}/api/capabilities?token=${session.token}`);
    expect(query.status).toBe(200);

    const capabilities = await getCapabilities(session);
    expect(capabilities.app).toEqual({
      name: "Zetilace Sieve",
      version: "1.2.3",
      schemaVersion: "1.0.0",
      tagline: "From First Logic to Infinite Scale.",
    });
    expect(capabilities.repository).toMatchObject({
      rootName: "node-basic-fixture",
      rootDir: fs.realpathSync(repoDir),
      lockfile: "npm",
      workspaceCount: 1,
    });
    expect(capabilities.repository.workspaceNames).toEqual(["node-basic-fixture"]);
    expect(capabilities.server).toEqual({
      host: "127.0.0.1",
      port: session.port,
      localOnly: true,
    });
    expect(capabilities.locales).toEqual(["en", "id"]);
    expect(capabilities.commands.map((command) => command.id)).toEqual([
      "scan",
      "trace",
      "unused",
      "cycles",
      "report",
      "reach",
      "impact",
      "intel-sync",
      "intel-status",
    ]);
    expect(capabilities.graphCommands).toEqual(["scan", "report", "reach", "impact"]);
    expect(Object.keys(capabilities.exportFormats)).toHaveLength(9);
    expect(capabilities.exportFormats.report.formats).toEqual(["html", "json", "sarif"]);
    expect(capabilities.limits.length).toBeGreaterThanOrEqual(3);
  });

  it("exchanges ?token= for an HttpOnly SameSite=Strict cookie and strips the token from the URL", async () => {
    const exchange = await fetch(`${session.origin}/?token=${session.token}`, {
      redirect: "manual",
    });
    expect(exchange.status).toBe(302);
    expect(exchange.headers.get("location")).toBe("/");
    const setCookie = exchange.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`sieve_ui_session=${session.token}`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/");
    expect(await exchange.text()).not.toContain(session.token);

    const withQuery = await fetch(`${session.origin}/index.html?token=${session.token}&lang=id`, {
      redirect: "manual",
    });
    expect(withQuery.status).toBe(302);
    expect(withQuery.headers.get("location")).toBe("/index.html?lang=id");

    const badExchange = await fetch(`${session.origin}/?token=wrong`, { redirect: "manual" });
    expect(badExchange.status).toBe(401);

    const cookiePair = setCookie.split(";")[0] ?? "";
    const cookieRequest = await fetch(`${session.origin}/api/capabilities`, {
      headers: { Cookie: cookiePair },
    });
    expect(cookieRequest.status).toBe(200);

    // Mutations authenticated by cookie require a same-origin Origin header.
    const body = JSON.stringify({ commandId: "intel-status", params: {} });
    const noOrigin = await fetch(`${session.origin}/api/runs`, {
      method: "POST",
      headers: { Cookie: cookiePair, "Content-Type": "application/json" },
      body,
    });
    expect(noOrigin.status).toBe(403);
    expect(await readJson<ApiErrorBody>(noOrigin)).toMatchObject({
      error: { code: "FORBIDDEN_ORIGIN" },
    });

    const wrongOrigin = await fetch(`${session.origin}/api/runs`, {
      method: "POST",
      headers: {
        Cookie: cookiePair,
        Origin: "http://localhost:1",
        "Content-Type": "application/json",
      },
      body,
    });
    expect(wrongOrigin.status).toBe(403);

    const goodOrigin = await fetch(`${session.origin}/api/runs`, {
      method: "POST",
      headers: {
        Cookie: cookiePair,
        Origin: session.origin,
        "Content-Type": "application/json",
      },
      body,
    });
    expect(goodOrigin.status).toBe(202);
    const snapshot = await readJson<RunSnapshot>(goodOrigin);
    await collectRunEvents(session, snapshot.run.id);
  });

  it("enforces strict Host and Origin validation", async () => {
    const badHost: RawHttpResponse = await rawRequest(session.port, {
      path: "/api/capabilities",
      headers: {
        Host: `evil.test:${session.port}`,
        "X-Sieve-Token": session.token,
      },
    });
    expect(badHost.status).toBe(403);
    expect(JSON.parse(badHost.body)).toMatchObject({ error: { code: "FORBIDDEN_HOST" } });

    const wrongPortHost = await rawRequest(session.port, {
      path: "/api/capabilities",
      headers: {
        Host: "127.0.0.1:1",
        "X-Sieve-Token": session.token,
      },
    });
    expect(wrongPortHost.status).toBe(403);

    const localhostHost = await rawRequest(session.port, {
      path: "/api/capabilities",
      headers: {
        Host: `localhost:${session.port}`,
        "X-Sieve-Token": session.token,
      },
    });
    expect(localhostHost.status).toBe(200);

    const badOrigin = await fetch(`${session.origin}/api/capabilities`, {
      headers: { ...authHeaders(session), Origin: "http://evil.test" },
    });
    expect(badOrigin.status).toBe(403);
    expect(await readJson<ApiErrorBody>(badOrigin)).toMatchObject({
      error: { code: "FORBIDDEN_ORIGIN" },
    });

    const nullOrigin = await fetch(`${session.origin}/api/capabilities`, {
      headers: { ...authHeaders(session), Origin: "null" },
    });
    expect(nullOrigin.status).toBe(403);

    const localhostOrigin = await fetch(`${session.origin}/api/capabilities`, {
      headers: { ...authHeaders(session), Origin: `http://localhost:${session.port}` },
    });
    expect(localhostOrigin.status).toBe(200);
  });

  it("serves static assets with strict headers, MIME types, SPA fallback, and safe path handling", async () => {
    const index = await fetch(`${session.origin}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(index.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(index.headers.get("x-content-type-options")).toBe("nosniff");
    expect(index.headers.get("x-frame-options")).toBe("DENY");
    expect(index.headers.get("referrer-policy")).toBe("no-referrer");
    expect(index.headers.get("set-cookie")).toBeNull();
    const html = await index.text();
    expect(html).toContain('<div id="app"></div>');
    expect(html).not.toContain("http://");
    expect(html).not.toContain("https://");

    const head = await fetch(`${session.origin}/assets/app.js`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(await head.text()).toBe("");

    const script = await fetch(`${session.origin}/assets/app.js`);
    expect(script.status).toBe(200);
    expect(script.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await script.text()).toContain("sieve-test");

    const style = await fetch(`${session.origin}/assets/app.css`);
    expect(style.headers.get("content-type")).toBe("text/css; charset=utf-8");

    const spa = await fetch(`${session.origin}/runs/run-1/inspector`);
    expect(spa.status).toBe(200);
    expect(await spa.text()).toContain('<div id="app"></div>');

    const missingAsset = await fetch(`${session.origin}/assets/missing.js`);
    expect(missingAsset.status).toBe(404);
    expect(await readJson<ApiErrorBody>(missingAsset)).toMatchObject({
      error: { code: "NOT_FOUND" },
    });

    const traversal = await rawRequest(session.port, { path: "/assets/..%2f..%2fpackage.json" });
    expect(traversal.status).toBe(400);
    expect(JSON.parse(traversal.body)).toMatchObject({ error: { code: "INVALID_PATH" } });

    const backslash = await rawRequest(session.port, { path: "/assets%5c..%5cindex.html" });
    expect(backslash.status).toBe(400);

    const leadingDoubleSlash = await rawRequest(session.port, {
      path: `//evil.test/?token=${session.token}`,
    });
    expect(leadingDoubleSlash.status).toBe(400);
    expect(leadingDoubleSlash.headers["set-cookie"]).toBeUndefined();

    const postStatic = await fetch(`${session.origin}/`, { method: "POST" });
    expect(postStatic.status).toBe(405);
    expect(postStatic.headers.get("allow")).toBe("GET, HEAD");
  });

  it("validates run creation requests strictly before starting a run", async () => {
    const url = `${session.origin}/api/runs`;
    const baseHeaders = { ...authHeaders(session), "Content-Type": "application/json" };

    const badMime = await fetch(url, {
      method: "POST",
      headers: { ...authHeaders(session), "Content-Type": "text/plain" },
      body: JSON.stringify({ commandId: "scan" }),
    });
    expect(badMime.status).toBe(415);

    const invalidJson = await fetch(url, { method: "POST", headers: baseHeaders, body: "{" });
    expect(invalidJson.status).toBe(400);
    expect(await readJson<ApiErrorBody>(invalidJson)).toMatchObject({
      error: { code: "INVALID_JSON" },
    });

    const emptyBody = await fetch(url, { method: "POST", headers: baseHeaders });
    expect(emptyBody.status).toBe(400);

    const arrayBody = await fetch(url, { method: "POST", headers: baseHeaders, body: "[]" });
    expect(arrayBody.status).toBe(400);
    expect(await readJson<ApiErrorBody>(arrayBody)).toMatchObject({
      error: { code: "INVALID_REQUEST" },
    });

    const extraField = await postRun(session, "scan", {});
    // sanity: the helper sends a well-formed request (starts one real run).
    expect(extraField.status).toBe(202);
    const extraSnapshot = await readJson<RunSnapshot>(extraField);
    await collectRunEvents(session, extraSnapshot.run.id);

    const unknownTopLevel = await fetch(url, {
      method: "POST",
      headers: baseHeaders,
      body: JSON.stringify({ commandId: "scan", extra: true }),
    });
    expect(unknownTopLevel.status).toBe(400);
    expect(await readJson<ApiErrorBody>(unknownTopLevel)).toMatchObject({
      error: { code: "INVALID_REQUEST" },
    });

    const unknownCommand = await postRun(session, "nope");
    expect(unknownCommand.status).toBe(400);
    expect(await readJson<ApiErrorBody>(unknownCommand)).toMatchObject({
      error: { code: "UNKNOWN_COMMAND" },
    });

    const cliOnly = await postRun(session, "scan", { out: "report.html" });
    expect(cliOnly.status).toBe(400);
    const cliOnlyBody = await readJson<ApiErrorBody>(cliOnly);
    expect(cliOnlyBody.error.code).toBe("INVALID_PARAMS");
    expect(cliOnlyBody.error.issues?.[0]?.key).toBe("out");

    const traversal = await postRun(session, "scan", { dir: "../outside" });
    expect(traversal.status).toBe(400);
    expect(await readJson<ApiErrorBody>(traversal)).toMatchObject({
      error: { code: "PATH_OUTSIDE_REPOSITORY" },
    });

    const absolute = await postRun(session, "scan", { dir: "/etc" });
    expect(absolute.status).toBe(400);

    const missingFrom = await postRun(session, "intel-sync", {});
    expect(missingFrom.status).toBe(400);
    expect(await readJson<ApiErrorBody>(missingFrom)).toMatchObject({
      error: { code: "INVALID_PARAMS" },
    });

    const missingSnapshot = await postRun(session, "intel-sync", { from: "missing" });
    expect(missingSnapshot.status).toBe(400);
    expect(await readJson<ApiErrorBody>(missingSnapshot)).toMatchObject({
      error: { code: "PATH_OUTSIDE_REPOSITORY" },
    });

    const cacheEscape = await postRun(session, "intel-status", { cacheDir: "../cache" });
    expect(cacheEscape.status).toBe(400);

    const badMaxPaths = await postRun(session, "trace", { pkg: "debug", maxPaths: 0 });
    expect(badMaxPaths.status).toBe(400);
    const badMaxPathsBody = await readJson<ApiErrorBody>(badMaxPaths);
    expect(badMaxPathsBody.error.issues?.[0]?.key).toBe("maxPaths");
  });

  it("streams SSE events, stores results, serves exports, and lists runs in order", async () => {
    const startResponse = await postRun(session, "scan", {});
    expect(startResponse.status).toBe(202);
    const snapshot = await readJson<RunSnapshot>(startResponse);
    expect(snapshot.run.status).toBe("running");
    expect(snapshot.run.command).toBe("zsieve scan .");
    expect(snapshot.run.id).toMatch(/^run-\d+$/);

    const streamResponse = await fetch(`${session.origin}/api/runs/${snapshot.run.id}/stream`, {
      headers: authHeaders(session),
    });
    expect(streamResponse.status).toBe(200);
    expect(streamResponse.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(streamResponse.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(streamResponse.headers.get("connection")).toBe("keep-alive");

    const rawStream = await (async () => {
      const second = await collectRunEvents(session, snapshot.run.id);
      return second;
    })();

    const events = runEvents(rawStream);
    expect(events[0]?.type).toBe("run");
    const terminal = terminalEvent(rawStream);
    expect(terminal?.event).toBe("complete");
    const stageEvents = events.filter((event) => event.type === "stage");
    expect(stageEvents.map((event) => `${event.stage.id}:${event.stage.status}`)).toEqual([
      "graph:started",
      "graph:completed",
      "analyze:started",
      "analyze:completed",
    ]);
    const logEvents = events.filter((event) => event.type === "log");
    expect(logEvents.length).toBeGreaterThanOrEqual(2);
    expect(logEvents.every((event) => event.entry.seq >= 1)).toBe(true);
    // Event ids are monotonic.
    const ids = rawStream.map((event) => event.id ?? 0);
    expect(ids).toEqual([...ids].sort((left, right) => left - right));

    const resultResponse = await fetch(`${session.origin}/api/runs/${snapshot.run.id}/result`, {
      headers: authHeaders(session),
    });
    expect(resultResponse.status).toBe(200);
    const result = await readJson<RunResultResponse>(resultResponse);
    expect(result.run.id).toBe(snapshot.run.id);
    expect(result.run.status).toBe("completed");
    expect(result.run.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.run.endedAt).toBeDefined();
    expect(result.data.commandId).toBe("scan");
    if (result.data.commandId === "scan") {
      expect(result.data.report.repository.rootName).toBe("node-basic-fixture");
      expect(result.data.report.repository.lockfile).toBe("npm");
      expect(result.data.report.summary.usedCount).toBe(2);
      expect(result.data.report.summary.configOrPluginCount).toBe(1);
      expect(result.data.report.summary.phantomCount).toBe(1);
      expect(result.data.report.summary.indeterminateCount).toBe(1);
      expect(result.data.report.tool).toEqual({ name: "Zetilace Sieve", version: "1.2.3" });
      expect(result.data.report.schemaVersion).toBe("1.0.0");
    }

    const exportHtml = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: snapshot.run.id, format: "html" }),
    });
    expect(exportHtml.status).toBe(200);
    expect(exportHtml.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(exportHtml.headers.get("content-disposition")).toBe(
      `attachment; filename="sieve-scan-${snapshot.run.id}.html"`,
    );
    const html = await exportHtml.text();
    expect(html).toMatch(/<!DOCTYPE html>/i);
    expect(html).toContain("node-basic-fixture");
    expect(html).not.toMatch(/https?:\/\//);

    const exportJsonOne = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: snapshot.run.id, format: "json" }),
    });
    const jsonOne = await exportJsonOne.text();
    const exportJsonTwo = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: snapshot.run.id, format: "json" }),
    });
    expect(await exportJsonTwo.text()).toBe(jsonOne);
    expect(JSON.parse(jsonOne)).toMatchObject({ repository: { rootName: "node-basic-fixture" } });

    const runs = await listRuns(session);
    expect(runs.map((run) => run.sequence)).toEqual(
      [...runs.map((run) => run.sequence)].sort((left, right) => left - right),
    );
    const stored = runs.find((run) => run.id === snapshot.run.id);
    expect(stored?.status).toBe("completed");

    // Stream replay for a terminal run closes immediately and includes completion.
    const replay = await collectRunEvents(session, snapshot.run.id);
    expect(replay.at(-1)?.event).toBe("complete");
    expect(replay.length).toBe(rawStream.length);
  });

  it("returns JSON 404/405/409 errors for unknown and unsupported API routes", async () => {
    const unknownApi = await fetch(`${session.origin}/api/unknown`, {
      headers: authHeaders(session),
    });
    expect(unknownApi.status).toBe(404);
    expect(unknownApi.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await readJson<ApiErrorBody>(unknownApi)).toMatchObject({
      error: { code: "NOT_FOUND" },
    });

    const unknownApiNoAuth = await fetch(`${session.origin}/api/unknown`);
    expect(unknownApiNoAuth.status).toBe(401);

    const methodNotAllowed = await fetch(`${session.origin}/api/capabilities`, {
      method: "POST",
      headers: { ...authHeaders(session), "Content-Type": "application/json" },
      body: "{}",
    });
    expect(methodNotAllowed.status).toBe(405);
    expect(methodNotAllowed.headers.get("allow")).toBe("GET");

    const exportGet = await fetch(`${session.origin}/api/export`, {
      headers: authHeaders(session),
    });
    expect(exportGet.status).toBe(405);
    expect(exportGet.headers.get("allow")).toBe("POST");

    const streamWrongMethod = await fetch(`${session.origin}/api/runs/run-1/stream`, {
      method: "POST",
      headers: { ...authHeaders(session), "Content-Type": "application/json" },
      body: "{}",
    });
    expect(streamWrongMethod.status).toBe(405);
    expect(streamWrongMethod.headers.get("allow")).toBe("GET");

    const missingStream = await fetch(`${session.origin}/api/runs/run-999/stream`, {
      headers: authHeaders(session),
    });
    expect(missingStream.status).toBe(404);
    expect(await readJson<ApiErrorBody>(missingStream)).toMatchObject({
      error: { code: "RUN_NOT_FOUND" },
    });

    const missingResult = await fetch(`${session.origin}/api/runs/run-999/result`, {
      headers: authHeaders(session),
    });
    expect(missingResult.status).toBe(404);

    const badFormat = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: "run-1", format: "png" }),
    });
    expect(badFormat.status).toBe(400);
    expect(await readJson<ApiErrorBody>(badFormat)).toMatchObject({
      error: { code: "INVALID_EXPORT_FORMAT" },
    });

    const missingRun = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: "run-999", format: "json" }),
    });
    expect(missingRun.status).toBe(404);

    const badExportBody = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: "run-1", format: 5 }),
    });
    expect(badExportBody.status).toBe(400);

    const unknownExportField = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: "run-1", format: "json", extra: true }),
    });
    expect(unknownExportField.status).toBe(400);
  });

  it("fails runs with real error codes and refuses results/exports for failed runs", async () => {
    const snapshot = await startRunOrThrow(session, "trace", {
      pkg: "debug",
      workspace: "missing-workspace",
    });
    const events = await collectRunEvents(session, snapshot.run.id);
    const terminal = runEvents(events).at(-1);
    expect(terminal?.type).toBe("error");
    if (terminal?.type === "error") {
      expect(terminal.error.code).toBe("UNKNOWN_WORKSPACE");
      expect(terminal.run.status).toBe("failed");
    }
    const result = await fetch(`${session.origin}/api/runs/${snapshot.run.id}/result`, {
      headers: authHeaders(session),
    });
    expect(result.status).toBe(409);
    expect(await readJson<ApiErrorBody>(result)).toMatchObject({
      error: { code: "RUN_NOT_COMPLETED" },
    });
    const exported = await fetch(`${session.origin}/api/export`, {
      method: "POST",
      headers: {
        ...authHeaders(session),
        "Content-Type": "application/json",
        Origin: session.origin,
      },
      body: JSON.stringify({ runId: snapshot.run.id }),
    });
    expect(exported.status).toBe(409);
    const fetched = await fetchResultOrThrow(session, snapshot.run.id).catch((error: unknown) =>
      error instanceof Error ? error.message : String(error),
    );
    expect(fetched).toContain("result failed: 409");
  });

  it("rejects invalid startup options and missing static assets", async () => {
    const clientDir = path.join(tempRoot, "client");
    await expect(
      startUiServer({ cwd: path.join(tempRoot, "missing-repo"), clientDir, port: 0 }),
    ).rejects.toMatchObject({ name: "UiInputError" });
    await expect(
      startUiServer({ cwd: repoDir, clientDir: path.join(tempRoot, "missing-client"), port: 0 }),
    ).rejects.toMatchObject({ name: "UiInputError" });
    await expect(startUiServer({ cwd: repoDir, clientDir, port: -1 })).rejects.toMatchObject({
      name: "UiInputError",
    });
    await expect(startUiServer({ cwd: repoDir, clientDir, port: 70000 })).rejects.toMatchObject({
      name: "UiInputError",
    });
    await expect(startUiServer({ cwd: repoDir, clientDir, port: 12.5 })).rejects.toMatchObject({
      name: "UiInputError",
    });

    const second = await startUiServer({ cwd: repoDir, clientDir, port: 0 });
    await expect(startUiServer({ cwd: repoDir, clientDir, port: second.port })).rejects.toThrow(
      /already in use/,
    );
    await second.close();
    await second.close();
  });
});
