import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const PACKAGE_ROOT = path.resolve(import.meta.dirname, "..");
const CLIENT_SRC = path.join(PACKAGE_ROOT, "src", "client");
const BUILT_CLIENT = path.join(PACKAGE_ROOT, "dist", "client");

function listFiles(dir: string, extensions: readonly string[]): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(fullPath, extensions));
    } else if (extensions.some((extension) => entry.name.endsWith(extension))) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function read(filePath: string): string {
  return fs.readFileSync(filePath, "utf8");
}

describe("browser dashboard structural and offline guarantees", () => {
  const sourceFiles = listFiles(CLIENT_SRC, [".ts", ".tsx", ".css", ".html"]);

  it("uses Preact only, with no React, Next.js, or SSR dependencies in client code", () => {
    expect(sourceFiles.length).toBeGreaterThanOrEqual(12);
    const packageJson = JSON.parse(read(path.join(PACKAGE_ROOT, "package.json"))) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(packageJson.devDependencies["preact"]).toBe("11.3.0");
    expect(packageJson.dependencies["react"]).toBeUndefined();
    expect(packageJson.dependencies["next"]).toBeUndefined();
    expect(packageJson.devDependencies["react"]).toBeUndefined();
    expect(packageJson.devDependencies["next"]).toBeUndefined();
    for (const file of sourceFiles) {
      const text = read(file);
      expect(text, file).not.toMatch(/from\s+["'](?:react|react-dom|next)(?:\/[^"']*)?["']/);
      expect(text, file).not.toMatch(/require\(["'](?:react|next)/);
    }
    const main = read(path.join(CLIENT_SRC, "main.tsx"));
    expect(main).toContain('from "preact"');
    expect(main).toContain('from "./app.js"');
  });

  it("contains zero inline style attributes, HTML injection sinks, eval, or external URLs", () => {
    for (const file of sourceFiles) {
      const text = read(file);
      expect(text, file).not.toMatch(/\bstyle\s*=/);
      expect(text, file).not.toMatch(/dangerouslySetInnerHTML/);
      expect(text, file).not.toMatch(/\.innerHTML\s*=/);
      expect(text, file).not.toMatch(/\beval\s*\(/);
      expect(text, file).not.toMatch(/\bnew Function\s*\(/);
      expect(text, file).not.toMatch(/https?:\/\//);
      expect(text, file).not.toMatch(/(?:src|href|url)\s*[=(]\s*["']\/\//);
      expect(text, file).not.toMatch(/fonts\.googleapis|cdn\.|unpkg|jsdelivr/);
    }
    const viteConfig = read(path.join(PACKAGE_ROOT, "vite.config.ts"));
    expect(viteConfig).toContain('root: "src/client"');
    expect(viteConfig).toContain('outDir: "../../dist/client"');
    expect(viteConfig).toContain('base: "/"');
    expect(viteConfig).not.toMatch(/https?:\/\//);
  });

  it("calls only the documented relative local API endpoints", () => {
    const endpoints = new Set<string>();
    for (const file of sourceFiles.filter(
      (candidate) => candidate.endsWith(".ts") || candidate.endsWith(".tsx"),
    )) {
      const text = read(file);
      for (const match of text.matchAll(/\/api\/[A-Za-z0-9_/${}.:()-]+/g)) {
        let endpoint = match[0].replace(/^.*?(\/api\/)/, "$1");
        endpoint = endpoint.replace(/\$\{[^}]+\}/g, ":id").replace(/\/$/, "");
        endpoints.add(endpoint);
      }
      expect(text, file).not.toMatch(/fetch\(\s*["'`]https?:/);
      expect(text, file).not.toMatch(/new EventSource\(\s*["'`]https?:/);
    }
    expect([...endpoints].sort()).toEqual([
      "/api/capabilities",
      "/api/export",
      "/api/runs",
      "/api/runs/:id/result",
      "/api/runs/:id/stream",
    ]);
    const app = read(path.join(CLIENT_SRC, "app.tsx"));
    expect(app).toContain("new EventSource(");
    expect(app).toContain("/stream");
    expect(app).toContain('"run"');
    expect(app).toContain('"stage"');
    expect(app).toContain('"log"');
    expect(app).toContain('"complete"');
    expect(app).toContain('"error"');
    const api = read(path.join(CLIENT_SRC, "api.ts"));
    expect(api).toContain('credentials: "same-origin"');
  });

  it("implements every required workbench surface and shortcut", () => {
    const rail = read(path.join(CLIENT_SRC, "components", "command-rail.tsx"));
    expect(rail).toContain('viewBox="0 0 38 38"');
    expect(rail).toContain("rail-repo-name");
    expect(rail).toContain("rail-command-path");
    expect(rail).toContain("onOpenHistory");
    expect(rail).toContain("onOpenDiagnostics");
    expect(rail).toContain('id="command-rail"');
    expect(rail).toContain("rail-close");
    expect(rail).toContain("command-rail${open");

    const params = read(path.join(CLIENT_SRC, "components", "parameter-bar.tsx"));
    expect(params).toContain("previewCommand");
    expect(params).toContain("copyPreview");
    expect(params).toContain("command-chip");
    expect(params).toContain("navigator.clipboard");
    expect(params).toContain("getCommandDefinition(");
    expect(params).toContain("command-preview");

    const result = read(path.join(CLIENT_SRC, "components", "result-canvas.tsx"));
    expect(result).toContain("collectKpis(");
    expect(result).toContain("collectRows(");
    expect(result).toContain("filterRows(");
    expect(result).toContain("RouteGraph");
    expect(result).toContain("downloadExport(");
    expect(result).toContain("delta");
    expect(result).toContain("status-all");
    expect(result).toContain("kpi-card");

    const graph = read(path.join(CLIENT_SRC, "components", "route-graph.tsx"));
    expect(graph).toContain("layoutRouteGraph(");
    expect(graph).toContain("initialGraphViewport(");
    expect(graph).toContain("<svg");
    expect(graph).toContain("<title>");
    expect(graph).toContain("zoomGraphViewport(");
    expect(graph).toContain("panGraphViewport(");
    expect(graph).toContain("graph-controls");
    expect(graph).toContain("onPointerDown");
    expect(graph).toContain('addEventListener("wheel"');
    expect(graph).toContain("graph-edge-group");
    expect(graph).toContain("graph-edge-hit");
    expect(graph).toContain("selectedEdgeId");
    expect(graph).toContain("graph-route-status");
    expect(graph).toContain("graph.column.transitiveLevel");
    expect(graph).toContain("is-highlighted");

    const inspector = read(path.join(CLIENT_SRC, "components", "inspector.tsx"));
    expect(inspector).toContain("cleanupCommandFor(");
    expect(inspector).toContain("navigator.clipboard");
    expect(inspector).toContain("inspector-drawer");
    expect(inspector).toContain("evidence");

    const consoleDrawer = read(path.join(CLIENT_SRC, "components", "console-drawer.tsx"));
    expect(consoleDrawer).toContain("console-drawer");
    expect(consoleDrawer).toContain("stage-list");
    expect(consoleDrawer).toContain("log-list");
    expect(consoleDrawer).toContain("formatDuration");
    expect(consoleDrawer).toContain("onClear");

    const sidePanels = read(path.join(CLIENT_SRC, "components", "side-panels.tsx"));
    expect(sidePanels).toContain("history");
    expect(sidePanels).toContain("diagnostics");
    expect(sidePanels).toContain("limits");

    expect(result).toContain('event.key !== "/"');
    const app = read(path.join(CLIENT_SRC, "app.tsx"));
    expect(app).toContain("paramsFromState(");
    expect(app).toContain("localStorage");
    expect(app).toContain("sieve.ui.theme");
    expect(app).toContain("sieve.ui.locale");
    expect(app).toContain("EventSource");
    expect(app).toContain("mobile-nav-bar");
    expect(app).toContain('aria-controls="command-rail"');
    expect(app).toContain("rail-scrim");
    expect(app).toContain("setMobileNavOpen(false)");

    const styles = read(path.join(CLIENT_SRC, "styles.css"));
    expect(styles).not.toContain("@import");
    expect(styles).toContain(":root {");
    expect(styles).toContain(':root[data-theme="dark"]');
    expect(styles).toContain("color-scheme: dark");
    expect(styles).toContain("--radius-sm");
    expect(styles).toContain("--shadow-soft");
    expect(styles).toContain("--transition");
    expect(styles).toContain(":focus-visible");
    expect(styles).toContain("@media (max-width: 1080px)");
    expect(styles).toContain("@media (max-width: 900px)");
    expect(styles).toContain("@media (max-width: 620px)");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".mobile-nav-bar");
    expect(styles).toContain(".command-rail.is-open");
    expect(styles).toContain(".graph-controls");
    expect(styles).toContain(".graph-edge-hit");
    expect(styles).toContain("pointer-events: stroke");
    expect(styles).toContain(".graph-edge-group.is-selected");
    expect(styles).toContain(".graph-route-status");
    expect(styles).toContain("touch-action: none");
    expect(styles).not.toContain("url(http");
  });

  it("ships a self-contained built client when dist/client exists", () => {
    const indexFile = path.join(BUILT_CLIENT, "index.html");
    if (!fs.existsSync(indexFile)) {
      // `pnpm build` runs before the full verification suite; keep isolated
      // typecheck/test loops usable before a build.
      return;
    }
    const html = read(indexFile);
    expect(html).toContain('<div id="app"></div>');
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/\sstyle\s*=/);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i);
    const scriptMatch = /\bsrc="(\/assets\/[^"]+\.js)"/.exec(html);
    const styleMatch = /\bhref="(\/assets\/[^"]+\.css)"/.exec(html);
    expect(scriptMatch?.[1]).toBeDefined();
    expect(styleMatch?.[1]).toBeDefined();

    const assetDir = path.join(BUILT_CLIENT, "assets");
    const jsFile = path.join(BUILT_CLIENT, (scriptMatch?.[1] ?? "").slice(1));
    const cssFile = path.join(BUILT_CLIENT, (styleMatch?.[1] ?? "").slice(1));
    expect(fs.existsSync(jsFile)).toBe(true);
    expect(fs.existsSync(cssFile)).toBe(true);
    expect(fs.readdirSync(assetDir).some((name) => name.endsWith(".js"))).toBe(true);

    const js = read(jsFile);
    const css = read(cssFile);
    expect(css).toContain("--bg");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).not.toContain("@import");
    expect(css).not.toMatch(/url\(\s*["']?https?:/);
    // Only XML namespace constants may contain http URLs; no runtime network origins.
    const jsUrls = [...js.matchAll(/https?:\/\/[^\s"'`)]+/g)].map((match) => match[0]);
    expect(jsUrls.every((url) => url.startsWith("http://www.w3.org/"))).toBe(true);
    expect(js).toContain("/api/capabilities");
    expect(js).toContain("/api/export");
    expect(js).not.toMatch(/fonts\.googleapis|cdn\.|unpkg|jsdelivr/);
  });
});
