import fs from "node:fs";
import path from "node:path";

import { UiInputError } from "./errors.js";

const MIME_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

export interface StaticAsset {
  readonly filePath: string;
  readonly contentType: string;
  readonly cacheControl: string;
}

export type StaticResolution =
  | { readonly ok: true; readonly asset: StaticAsset }
  | { readonly ok: false; readonly status: 400 | 404; readonly message: string };

export interface StaticResolver {
  readonly clientDir: string;
  resolve(pathname: string): StaticResolution;
}

function isInside(rootDir: string, candidate: string): boolean {
  return candidate === rootDir || candidate.startsWith(`${rootDir}${path.sep}`);
}

function contentTypeFor(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  return MIME_TYPES[extension] ?? "application/octet-stream";
}

/** Validates the built client directory and returns a strict static resolver. */
export function createStaticResolver(clientDir: string): StaticResolver {
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(path.resolve(clientDir));
  } catch {
    throw new UiInputError(
      `Dashboard client assets not found at ${clientDir}. Run \`pnpm build\` first.`,
    );
  }
  const indexPath = path.join(rootReal, "index.html");
  try {
    if (!fs.statSync(indexPath).isFile()) {
      throw new UiInputError(
        `Dashboard index.html is missing at ${clientDir}. Run \`pnpm build\`.`,
      );
    }
  } catch (error) {
    if (error instanceof UiInputError) {
      throw error;
    }
    throw new UiInputError(
      `Dashboard client assets not found at ${clientDir}. Run \`pnpm build\` first.`,
    );
  }

  function resolveFile(relativePath: string, pathname: string): StaticResolution {
    const candidate = path.resolve(rootReal, relativePath);
    if (!isInside(rootReal, candidate)) {
      return { ok: false, status: 400, message: "Invalid static asset path." };
    }
    let real: string;
    let stats: fs.Stats;
    try {
      real = fs.realpathSync(candidate);
      stats = fs.statSync(real);
    } catch {
      return { ok: false, status: 404, message: "Not found." };
    }
    if (!isInside(rootReal, real) || !stats.isFile()) {
      return { ok: false, status: 404, message: "Not found." };
    }
    const hashedAsset = pathname.startsWith("/assets/");
    return {
      ok: true,
      asset: {
        filePath: real,
        contentType: contentTypeFor(real),
        cacheControl: hashedAsset ? "public, max-age=31536000, immutable" : "no-cache",
      },
    };
  }

  return {
    clientDir: rootReal,
    resolve(pathname: string): StaticResolution {
      let decoded: string;
      try {
        decoded = decodeURIComponent(pathname);
      } catch {
        return { ok: false, status: 400, message: "Malformed URL path." };
      }
      if (decoded.includes("\u0000") || decoded.includes("\\") || !decoded.startsWith("/")) {
        return { ok: false, status: 400, message: "Invalid URL path." };
      }
      const relative = decoded.slice(1);
      const segments = relative.split("/");
      if (segments.some((segment) => segment === "..")) {
        return { ok: false, status: 400, message: "Path traversal is not allowed." };
      }
      if (relative.length === 0 || relative === "index.html") {
        return resolveFile("index.html", "/index.html");
      }
      const direct = resolveFile(relative, pathname);
      if (direct.ok) {
        return direct;
      }
      const hasExtension = path.posix.extname(relative).length > 0;
      const isAssetsRoute = pathname === "/assets" || pathname.startsWith("/assets/");
      if (hasExtension || isAssetsRoute) {
        return { ok: false, status: 404, message: "Not found." };
      }
      // SPA fallback only for non-API routes without a file extension.
      return resolveFile("index.html", "/index.html");
    },
  };
}
