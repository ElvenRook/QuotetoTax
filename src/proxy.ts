import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { buildCsp } from "./lib/csp";

const protectedPrefixes = ["/dashboard", "/quotations", "/invoices", "/clients", "/calendar", "/settings", "/onboarding"];
const authPrefixes = ["/auth"];

// Edge runtime has Web Crypto but not node:crypto. A fresh base64 nonce per
// request lets the prod CSP drop 'unsafe-inline'/'unsafe-eval' from script-src.
function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Request correlation id: honour the caller's (only when it looks like a real
  // UUID, so clients can't poison logs with arbitrary values), else generate
  // one. Set on both the request (so route handlers see it) and the response.
  let requestId = request.headers.get("x-request-id") ?? "";
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(requestId)) requestId = crypto.randomUUID();

  // CSP must carry a per-request nonce, so it is emitted here (the proxy runs
  // on every document request) rather than as a static next.config header.
  // x-nonce is passed to the renderer so Next applies the nonce to its inline
  // bootstrap/RSC scripts (requires dynamic rendering, see layout.tsx).
  const nonce = generateNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV !== "production",
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });

  const responseHeaders = new Headers();
  responseHeaders.set("x-request-id", requestId);
  responseHeaders.set("Content-Security-Policy", csp);
  const nextHeaders = new Headers(request.headers);
  nextHeaders.set("x-request-id", requestId);
  nextHeaders.set("x-nonce", nonce);

  // API routes: only attach the correlation id — never redirect.
  if (pathname.startsWith("/api")) {
    return NextResponse.next({ request: { headers: nextHeaders }, headers: responseHeaders });
  }

  const sessionCookie = getSessionCookie(request, { cookiePrefix: "qm" });
  const isAuthed = Boolean(sessionCookie);

  // Signed-in users may use reset-password (it performs a password change
// against the live session) — everything else under /auth redirects.
  const authAllowedWhenAuthed = "/auth/reset-password";
  if (
    isAuthed &&
    authPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/")) &&
    pathname !== authAllowedWhenAuthed
  ) {
    const res = NextResponse.redirect(new URL("/dashboard", request.url));
    res.headers.set("x-request-id", requestId);
    return res;
  }

  if (
    !isAuthed &&
    protectedPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    const url = new URL("/auth/signin", request.url);
    url.searchParams.set("next", pathname);
    const res = NextResponse.redirect(url);
    res.headers.set("x-request-id", requestId);
    return res;
  }

  return NextResponse.next({ request: { headers: nextHeaders }, headers: responseHeaders });
}

export const config = {
  // Skip Next's static assets, the favicon and paths that look like file
  // downloads (end in a short extension). Everything else — pages and API
  // routes — runs through the proxy for auth checks, CSP and correlation ids.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[a-z0-9]{1,8}$).*)"],
};