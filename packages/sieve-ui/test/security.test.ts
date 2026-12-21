import { describe, expect, it } from "vitest";

import {
  allowedHosts,
  buildSessionCookie,
  CONTENT_SECURITY_POLICY,
  extractBearerToken,
  generateSessionToken,
  isAllowedHost,
  isAllowedOrigin,
  parseCookies,
  SESSION_COOKIE_NAME,
  securityHeaders,
  tokenMatches,
} from "../src/server/security.js";

describe("local UI session security", () => {
  it("generates high-entropy unique tokens and compares them timing-safely", () => {
    const first = generateSessionToken();
    const second = generateSessionToken();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(40);
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(tokenMatches(first, first)).toBe(true);
    expect(tokenMatches(second, first)).toBe(false);
    expect(tokenMatches(undefined, first)).toBe(false);
    expect(tokenMatches("", first)).toBe(false);
    expect(tokenMatches(first, first)).toBe(true);
    expect(tokenMatches(`${first}x`, first)).toBe(false);
  });

  it("builds an HttpOnly SameSite=Strict session cookie", () => {
    const token = generateSessionToken();
    const cookie = buildSessionCookie(token);
    expect(cookie).toBe(`${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict`);
    expect(parseCookies(cookie)[SESSION_COOKIE_NAME]).toBe(token);
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies("other=1; sieve_ui_session=abc; sieve_ui_session=def")).toEqual({
      other: "1",
      sieve_ui_session: "abc",
    });
  });

  it("accepts only loopback Host headers and exact local Origins for the active port", () => {
    const port = 41234;
    expect([...allowedHosts(port)].sort()).toEqual(["127.0.0.1:41234", "localhost:41234"]);
    expect(isAllowedHost("127.0.0.1:41234", port)).toBe(true);
    expect(isAllowedHost("localhost:41234", port)).toBe(true);
    expect(isAllowedHost("LOCALHOST:41234", port)).toBe(true);
    expect(isAllowedHost("127.0.0.1:9999", port)).toBe(false);
    expect(isAllowedHost("evil.test:41234", port)).toBe(false);
    expect(isAllowedHost(undefined, port)).toBe(false);
    expect(isAllowedHost("127.0.0.1:41234.evil.test", port)).toBe(false);

    expect(isAllowedOrigin(`http://127.0.0.1:${port}`, port)).toBe(true);
    expect(isAllowedOrigin(`http://localhost:${port}`, port)).toBe(true);
    expect(isAllowedOrigin(`http://127.0.0.1:${port + 1}`, port)).toBe(false);
    expect(isAllowedOrigin("https://127.0.0.1:41234", port)).toBe(false);
    expect(isAllowedOrigin("null", port)).toBe(false);
    expect(isAllowedOrigin(undefined, port)).toBe(false);
  });

  it("extracts bearer tokens and sets strict self-only CSP headers", () => {
    expect(extractBearerToken("Bearer abc.def")).toBe("abc.def");
    expect(extractBearerToken("bearer   token ")).toBe("token");
    expect(extractBearerToken("Basic abc")).toBeUndefined();
    expect(extractBearerToken(undefined)).toBeUndefined();

    expect(CONTENT_SECURITY_POLICY).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    );
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-inline");
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-eval");
    const headers = securityHeaders();
    expect(headers["Content-Security-Policy"]).toBe(CONTENT_SECURITY_POLICY);
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Cross-Origin-Resource-Policy"]).toBe("same-origin");
  });
});
