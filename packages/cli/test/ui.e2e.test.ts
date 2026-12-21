import {
  type ChildProcessWithoutNullStreams,
  execFileSync,
  spawn,
  spawnSync,
} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const CLI_ENTRY = path.join(REPO_ROOT, "packages/cli/dist/index.js");
const UI_DIST_ENTRY = path.join(REPO_ROOT, "packages/sieve-ui/dist/index.js");
const UI_CLIENT_INDEX = path.join(REPO_ROOT, "packages/sieve-ui/dist/client/index.html");
const NODE_BASIC = path.join(REPO_ROOT, "fixtures/node-basic");

const REQUIRED_ARTIFACTS = [
  CLI_ENTRY,
  UI_DIST_ENTRY,
  UI_CLIENT_INDEX,
  path.join(REPO_ROOT, "packages/graph/dist/index.js"),
  path.join(REPO_ROOT, "packages/analyzer/dist/index.js"),
  path.join(REPO_ROOT, "packages/intel/dist/index.js"),
  path.join(REPO_ROOT, "packages/reachability/dist/index.js"),
  path.join(REPO_ROOT, "packages/impact/dist/index.js"),
  path.join(REPO_ROOT, "packages/reporter/dist/index.js"),
];

function ensureBuiltArtifacts(): void {
  if (REQUIRED_ARTIFACTS.every((artifact) => fs.existsSync(artifact))) {
    return;
  }
  execFileSync("pnpm", ["build"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: "pipe",
  });
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env["NO_COLOR"];
  env["SIEVE_NO_OPEN"] = "1";
  return env;
}

function runCli(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [CLI_ENTRY, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: cleanEnv(),
  });
  if (result.error !== undefined) {
    throw result.error;
  }
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr };
}

interface SessionHandle {
  readonly child: ChildProcessWithoutNullStreams;
  readonly sessionUrl: URL;
  output(): { readonly stdout: string; readonly stderr: string };
}

function startUiProcess(args: readonly string[]): Promise<SessionHandle> {
  const child = spawn(process.execPath, [CLI_ENTRY, "ui", ...args], {
    cwd: REPO_ROOT,
    env: cleanEnv(),
    stdio: "pipe",
  });
  let stdout = "";
  let stderr = "";
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill("SIGKILL");
      reject(new Error(`timed out waiting for session URL. stdout=${stdout} stderr=${stderr}`));
    }, 30_000);
    const check = (): void => {
      if (settled) {
        return;
      }
      const urlMatch = /Session URL: (http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+)/.exec(
        stdout,
      );
      if (urlMatch?.[1] !== undefined && stdout.includes("Press Ctrl+C to stop")) {
        settled = true;
        clearTimeout(timer);
        resolve({
          child,
          sessionUrl: new URL(urlMatch[1]),
          output: () => ({ stdout, stderr }),
        });
      }
    };
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      check();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.once("exit", (code, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(
        new Error(
          `UI process exited before printing a session URL (code=${code}, signal=${signal}). stdout=${stdout} stderr=${stderr}`,
        ),
      );
    });
  });
}

function waitForChildExit(child: ChildProcessWithoutNullStreams): Promise<number | null> {
  if (child.exitCode !== null) {
    return Promise.resolve(child.exitCode);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("timed out waiting for UI process to exit after SIGINT"));
    }, 15_000);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("set-cookie") ?? "";
  expect(setCookie).toContain("sieve_ui_session=");
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("SameSite=Strict");
  return setCookie.split(";")[0] ?? "";
}

describe("zsieve ui local dashboard E2E", () => {
  const manifestBefore = fs.readFileSync(path.join(NODE_BASIC, "package.json"), "utf8");
  const lockfileBefore = fs.readFileSync(path.join(NODE_BASIC, "package-lock.json"), "utf8");

  beforeAll(() => {
    ensureBuiltArtifacts();
  });

  afterAll(() => {
    expect(fs.readFileSync(path.join(NODE_BASIC, "package.json"), "utf8")).toBe(manifestBefore);
    expect(fs.readFileSync(path.join(NODE_BASIC, "package-lock.json"), "utf8")).toBe(
      lockfileBefore,
    );
    expect(fs.existsSync(path.join(NODE_BASIC, ".sieve"))).toBe(false);
  });

  it("starts locally, exchanges the token for a cookie, serves the dashboard, runs scan via SSE, exports, and shuts down cleanly on SIGINT", async () => {
    const handle = await startUiProcess([
      "--no-open",
      "--port",
      "0",
      "--cwd",
      "fixtures/node-basic",
    ]);
    const { child, sessionUrl } = handle;
    try {
      const token = sessionUrl.searchParams.get("token") ?? "";
      expect(token.length).toBeGreaterThanOrEqual(40);
      const origin = sessionUrl.origin;
      expect(sessionUrl.hostname).toBe("127.0.0.1");
      expect(handle.output().stdout).toContain("Repository: ");
      expect(handle.output().stdout).toContain("Local only on ");
      expect(handle.output().stderr).toBe("");

      const unauthorized = await fetch(`${origin}/api/capabilities`);
      expect(unauthorized.status).toBe(401);
      await unauthorized.text();

      const exchange = await fetch(`${origin}/?token=${encodeURIComponent(token)}`, {
        redirect: "manual",
      });
      expect(exchange.status).toBe(302);
      expect(exchange.headers.get("location")).toBe("/");
      const cookie = sessionCookieFrom(exchange);
      await exchange.text();

      const capabilitiesResponse = await fetch(`${origin}/api/capabilities`, {
        headers: { Cookie: cookie },
      });
      expect(capabilitiesResponse.status).toBe(200);
      const capabilities = (await capabilitiesResponse.json()) as {
        app: { version: string; schemaVersion: string };
        repository: { rootName: string; lockfile: string; rootDir: string };
        commands: { id: string }[];
        server: { host: string; port: number; localOnly: boolean };
      };
      expect(capabilities.app.version).toBe("1.0.2");
      expect(capabilities.app.schemaVersion).toBe("1.0.0");
      expect(capabilities.repository).toMatchObject({
        rootName: "node-basic-fixture",
        lockfile: "npm",
        rootDir: fs.realpathSync(NODE_BASIC),
      });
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
      expect(capabilities.server).toMatchObject({ host: "127.0.0.1", localOnly: true });
      expect(capabilities.server.port).toBe(Number(sessionUrl.port));

      const indexResponse = await fetch(`${origin}/`);
      expect(indexResponse.status).toBe(200);
      expect(indexResponse.headers.get("content-type")).toBe("text/html; charset=utf-8");
      const html = await indexResponse.text();
      expect(html).toContain('<div id="app"></div>');
      expect(html).not.toMatch(/https?:\/\//);
      const scriptPath = /\bsrc="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
      expect(scriptPath).toBeDefined();
      const scriptResponse = await fetch(`${origin}${scriptPath ?? ""}`);
      expect(scriptResponse.status).toBe(200);
      expect(scriptResponse.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
      const scriptText = await scriptResponse.text();
      expect(scriptText).toContain("/api/capabilities");
      expect(scriptText).not.toMatch(/fonts\.googleapis|cdn\.|unpkg|jsdelivr/);

      const startResponse = await fetch(`${origin}/api/runs`, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ commandId: "scan", params: {} }),
      });
      expect(startResponse.status).toBe(202);
      const snapshot = (await startResponse.json()) as {
        run: { id: string; command: string; status: string };
      };
      expect(snapshot.run).toMatchObject({
        id: "run-1",
        command: "zsieve scan .",
        status: "running",
      });

      const streamResponse = await fetch(`${origin}/api/runs/${snapshot.run.id}/stream`, {
        headers: { Cookie: cookie },
      });
      expect(streamResponse.status).toBe(200);
      expect(streamResponse.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
      const streamBody = await streamResponse.text();
      expect(streamBody).toContain("event: run");
      expect(streamBody).toContain("event: stage");
      expect(streamBody).toContain("event: log");
      expect(streamBody).toContain("event: complete");
      expect(streamBody).toContain('"id":"graph"');
      expect(streamBody).toContain('"id":"analyze"');

      const resultResponse = await fetch(`${origin}/api/runs/${snapshot.run.id}/result`, {
        headers: { Cookie: cookie },
      });
      expect(resultResponse.status).toBe(200);
      const result = (await resultResponse.json()) as {
        run: { status: string };
        data: {
          commandId: string;
          report: {
            repository: { rootName: string };
            tool: { name: string; version: string };
            summary: Record<string, number>;
          };
        };
      };
      expect(result.run.status).toBe("completed");
      expect(result.data.commandId).toBe("scan");
      expect(result.data.report.repository.rootName).toBe("node-basic-fixture");
      expect(result.data.report.tool).toEqual({ name: "Zetilace Sieve", version: "1.0.2" });
      expect(result.data.report.summary).toMatchObject({
        usedCount: 2,
        configOrPluginCount: 1,
        phantomCount: 1,
        indeterminateCount: 1,
      });

      const exportResponse = await fetch(`${origin}/api/export`, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ runId: snapshot.run.id, format: "html" }),
      });
      expect(exportResponse.status).toBe(200);
      expect(exportResponse.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(exportResponse.headers.get("content-disposition")).toBe(
        'attachment; filename="sieve-scan-run-1.html"',
      );
      const exportHtml = await exportResponse.text();
      expect(exportHtml).toMatch(/<!DOCTYPE html>/i);
      expect(exportHtml).toContain("node-basic-fixture");
      expect(exportHtml).not.toMatch(/https?:\/\//);
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGINT");
      }
    }

    const exitCode = await waitForChildExit(child);
    expect(exitCode).toBe(0);
    expect(handle.output().stderr).toBe("");
  });

  it("documents flags in help and rejects invalid ports, non-repositories, and extra positionals", () => {
    const rootHelp = runCli(["--help"]);
    expect(rootHelp.status).toBe(0);
    expect(rootHelp.stdout).toContain("ui");
    expect(rootHelp.stdout).toContain("zsieve ui");

    const uiHelp = runCli(["ui", "--help"]);
    expect(uiHelp.status).toBe(0);
    expect(uiHelp.stdout).toContain("--port");
    expect(uiHelp.stdout).toContain("--cwd");
    expect(uiHelp.stdout).toContain("--no-open");

    const invalidPort = runCli(["ui", "--port", "abc", "--no-open"]);
    expect(invalidPort.status).toBe(2);
    expect(invalidPort.stderr).toMatch(/Invalid --port/);

    const outOfRangePort = runCli(["ui", "--port", "70000", "--no-open"]);
    expect(outOfRangePort.status).toBe(2);
    expect(outOfRangePort.stderr).toMatch(/Invalid --port/);

    const fractionalPort = runCli(["ui", "--port", "12.5", "--no-open"]);
    expect(fractionalPort.status).toBe(2);
    expect(fractionalPort.stderr).toMatch(/Invalid --port/);

    const missingRepo = runCli(["ui", "--cwd", "fixtures/does-not-exist", "--no-open"]);
    expect(missingRepo.status).toBe(2);
    expect(missingRepo.stderr).toMatch(/not found|package\.json|directory/i);

    const missingManifest = runCli(["ui", "--cwd", "packages", "--no-open"]);
    expect(missingManifest.status).toBe(2);

    const extraPositional = runCli(["ui", "extra", "--no-open"]);
    expect(extraPositional.status).toBe(2);

    const noBrowserFlag = runCli(["ui", "--no-open", "--help"]);
    expect(noBrowserFlag.status).toBe(0);
    expect(noBrowserFlag.stdout).toContain("--no-open");
  });
});
