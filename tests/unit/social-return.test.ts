import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET, safeNext } from "@/app/api/auth/social-return/route";

function req(cookieHeader?: string, query = "?next=%2Fdashboard") {
  return new NextRequest(`https://example.test/api/auth/social-return${query}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  });
}

describe("safeNext — open-redirect guard", () => {
  it("allows same-site relative paths", () => {
    expect(safeNext("/dashboard")).toBe("/dashboard");
    expect(safeNext("/quotations?tab=1")).toBe("/quotations?tab=1");
  });

  it("rejects absolute, protocol-relative, and missing targets", () => {
    expect(safeNext(null)).toBe("/dashboard");
    expect(safeNext("")).toBe("/dashboard");
    expect(safeNext("https://evil.test")).toBe("/dashboard");
    expect(safeNext("//evil.test")).toBe("/dashboard");
    expect(safeNext("/\\evil.test")).toBe("/dashboard");
    expect(safeNext("javascript:alert(1)")).toBe("/dashboard");
  });
});

describe("GET /api/auth/social-return — session-cookie normalizer", () => {
  it("redirects to sign-in when no session cookie is present", async () => {
    const res = await GET(req());
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    expect(res.headers.get("location")).toContain("/auth/signin");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("builds the redirect from APP_URL, never from the incoming request URL", async () => {
    const signedOut = await GET(req());
    const signedIn = await GET(req("qtt.session_token=signed.value.here"));
    expect(signedOut.headers.get("location")).not.toContain("example.test");
    expect(signedIn.headers.get("location")).not.toContain("example.test");
  });

  it("re-emits the session cookie verbatim but without a lifetime (browser-session cookie)", async () => {
    const res = await GET(req("qtt.session_token=signed.value.here"));
    expect(res.headers.get("location")).toContain("/dashboard");

    const setCookie = res.headers.get("set-cookie") ?? "";
    // Same name + signed value — nothing is forged or re-signed.
    expect(setCookie).toContain("qtt.session_token=signed.value.here");
    expect(setCookie).toMatch(/httponly/i);
    expect(setCookie).toMatch(/samesite=lax/i);
    expect(setCookie).toContain("Path=/");
    // The whole point: closing the browser drops the cookie.
    expect(setCookie).not.toMatch(/max-age/i);
    expect(setCookie).not.toMatch(/expires=/i);
  });

  it("preserves the __Secure- prefix and marks the cookie Secure", async () => {
    const res = await GET(req("__Secure-qtt.session_token=signed.value.here"));
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("__Secure-qtt.session_token=signed.value.here");
    expect(setCookie).toMatch(/secure/i);
  });

  it("never touches unrelated cookies (portal session survives)", async () => {
    const res = await GET(req("qtt.portal-session=portal123"));
    expect(res.headers.get("location")).toContain("/auth/signin");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("never open-redirects via ?next=", async () => {
    const res = await GET(req("qtt.session_token=s.v.h", "?next=%2F%2Fevil.test"));
    expect(res.headers.get("location")).toContain("/dashboard");
  });
});
