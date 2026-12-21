import crypto from "node:crypto";

/** Cookie name for the per-session dashboard token. */
export const SESSION_COOKIE_NAME = "sieve_ui_session";

/** Strict self-only Content Security Policy for the dashboard document. */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function tokenMatches(provided: string | undefined, expected: string): boolean {
  if (provided === undefined || provided.length === 0) {
    return false;
  }
  const providedDigest = crypto.createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export function buildSessionCookie(token: string): string {
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict`;
}

export function parseCookies(header: string | undefined): Readonly<Record<string, string>> {
  const cookies: Record<string, string> = {};
  if (header === undefined) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name.length > 0 && !Object.hasOwn(cookies, name)) {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function allowedHosts(port: number): ReadonlySet<string> {
  const hosts = new Set<string>([`127.0.0.1:${port}`, `localhost:${port}`]);
  if (port === 80) {
    hosts.add("127.0.0.1");
    hosts.add("localhost");
  }
  return hosts;
}

export function isAllowedHost(hostHeader: string | undefined, port: number): boolean {
  if (hostHeader === undefined || hostHeader.length === 0) {
    return false;
  }
  return allowedHosts(port).has(hostHeader.trim().toLowerCase());
}

export function isAllowedOrigin(originHeader: string | undefined, port: number): boolean {
  if (originHeader === undefined) {
    return false;
  }
  const normalized = originHeader.trim().toLowerCase();
  return normalized === `http://127.0.0.1:${port}` || normalized === `http://localhost:${port}`;
}

export function securityHeaders(): Record<string, string> {
  return {
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  };
}

export function extractBearerToken(authorization: string | undefined): string | undefined {
  if (authorization === undefined) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match?.[1]?.trim();
}
