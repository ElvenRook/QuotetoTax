import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { buildCsp } from "./lib/csp";
import { isTrustedWriteOrigin, isWriteMethod } from "./lib/origin";

const protectedPrefixes = ["/dashboard", "/quotations", "/invoices", "/clients", "/calendar", "/settings", "/onboarding", "/expenses", "/mileage", "/jobs", "/cis", "/vat", "/bank-imports", "/receipts", "/self-assessment", "/suppliers", "/purchase-orders", "/certificates", "/import", "/time-tracking", "/supplier-bills", "/recurring-invoices", "/credit-notes", "/assets", "/help", "/workers"];
const authPrefixes = ["/auth"];
  // Client Self-Service Portal — uses its own session system (qtt.portal-session),
// NOT Better Auth. Must NOT be in protectedPrefixes (would redirect to /auth/signin)
// and NOT in authPrefixes (would redirect signed-in users to /dashboard).
// Portal routes are publicly accessible; session validation happens in the layout.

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
  // one. Set on both the request (so route handlers see it) and the response —
  // including rejections, so every rejected request is traceable.
  let requestId = request.headers.get("x-request-id") ?? "";
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(requestId)) requestId = crypto.randomUUID();

  // Stateless abuse hardening (Edge runtime — no imports beyond Next's API):
  // rejects clearly-malformed or scanner-style requests before they consume
  // app resources. Stateless by design: per-address escalation lives in
  // src/server/security-guard.ts (route handlers), which can afford memory.
  const malformed = rejectIfMalformed(request, requestId);
  if (malformed) return malformed;

  // BS-02: cross-origin write (CSRF) guard. A browser always attaches Origin
  // on cross-origin POST/PUT/PATCH/DELETE, so rejecting foreign origins here
  // blocks CSRF without a per-route token. Requests without an Origin header
  // pass (server-to-server: Stripe webhooks, /api/cron/sweep, API clients).
  // Reads are excluded — SameSite=lax plus the absence of any CORS grant
  // already cover them, and GET must stay usable for <img>/<a> navigation.
  if (isWriteMethod(request.method)) {
    const appUrl = process.env.APP_URL || "http://localhost:3000";
    let appOrigin = "";
    try {
      appOrigin = new URL(appUrl).origin;
    } catch {
      appOrigin = "";
    }
    const ok = isTrustedWriteOrigin(
      request.headers.get("origin"),
      resolveRequestOrigin(request),
      appOrigin ? [appOrigin] : [],
    );
    if (!ok) return reject("Cross-origin request blocked.", 403, requestId);
  }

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
    // OWASP logout hygiene: when the sign-out endpoint responds, tell the
    // browser to wipe this origin's cookies + storage so no client-side
    // session state outlives the server-side revocation. This is origin-wide:
    // it also drops UI-preference keys (cookie-banner dismissed, intro cards)
    // and a portal session cookie if one exists — both re-establishable, and
    // a clean slate after sign-out is the point. Browser-saved passwords live
    // in the password manager, not origin storage, and are untouched.
    if (request.method === "POST" && pathname === "/api/auth/sign-out") {
      responseHeaders.set("Clear-Site-Data", '"cookies", "storage"');
    }
    return NextResponse.next({ request: { headers: nextHeaders }, headers: responseHeaders });
  }

  // Cookie presence check — a FAST PATH ONLY, never real authentication.
  // The proxy runs in Edge and cannot validate the session against the DB, so
  // stale or forged cookies pass through to the renderer. Actual enforcement
  // (session validity, email verification, 2FA) happens in the page/API
  // guards: requireUser / requireApiUser (session.ts) and requireOrgPage /
  // requireOrg (org.ts), which call getSession() against the DB. Do not treat
  // surviving this check as proof the request is authenticated.
  const sessionCookie = getSessionCookie(request, { cookiePrefix: "qtt" });
  const isAuthed = Boolean(sessionCookie);

  // Signed-in users may use reset-password (it performs a password change
  // against the live session), sign-in/sign-up (a stale cookie can make
  // isAuthed true while the session is actually gone — the page-level
  // getSession() validates against the DB and handles the real redirect), and
  // the two MFA screens. The MFA screens are the whole point of the gate: a
  // signed-in session that has not proven a second factor is redirected there
  // by the server guards (session.ts / org.ts), so bouncing /auth/two-factor
  // to /dashboard here would loop forever.
  const authAllowedWhenAuthed = [
    "/auth/reset-password",
    "/auth/signin",
    "/auth/signup",
    "/auth/verify-email",
    "/auth/two-factor",
    "/auth/setup-2fa",
  ];
  if (
    isAuthed &&
    authPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/")) &&
    !authAllowedWhenAuthed.includes(pathname)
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
  // Skip Next's static assets and known static-file extensions.  The old
  // catch-all `.{1-8}` pattern was too broad — it would let any URL ending
  // in a short extension (e.g. `/dashboard/report.pdf`) bypass auth entirely.
  // API routes always pass through the proxy regardless of this matcher (see
  // the early return above), so the only risk is page routes with fake
  // extension suffixes.  The explicit list below matches only genuine asset
  // types served by Next/CDN.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|\\.js$|\\.css$|\\.png$|\\.jpg$|\\.jpeg$|\\.gif$|\\.svg$|\\.ico$|\\.woff$|\\.woff2$|\\.ttf$|\\.eot$|\\.otf$|\\.map$|\\.txt$|\\.xml$).*)"],
};

const MAX_PATH_LENGTH = 2048;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB — mirrors the app's body cap

// Scanner-bait path shapes: nothing in the app serves these, and their mere
// presence marks a hostile client. Conservative on purpose — the matcher
// excludes static assets, so legit routes (e.g. /auth/forgot-password) never
// match. `%2e` is a dotted segment and `%2f` a slash in disguise (traversal
// attempts in a single layer).
const SCANNER_PATTERN =
  /(^|\/)(\.\.)(\/|$)|%2e%2e|%2f|\.php(\?|$)|wp-(admin|content|includes|login)|\.env$|etc\/passwd|\.git\/|\.aws\/|\.ssh\/|shell\.php/i;

function rejectIfMalformed(request: NextRequest, requestId: string): NextResponse | null {
  const { pathname } = request.nextUrl;
  const fullUrl = request.url;

  if (pathname.length > MAX_PATH_LENGTH || fullUrl.length > MAX_PATH_LENGTH * 2) return reject("URI too long.", 414, requestId);
  if (pathname.includes("%00") || /[\u0000-\u001f\u007f]/.test(pathname)) return reject("Malformed request.", 400, requestId);
  if (SCANNER_PATTERN.test(pathname)) return reject("Bad request.", 400, requestId);

  // Body guard: JSON bodies are capped at 2 MB (mirrors readJson). Multipart
  // uploads declare their own per-route limits via requireContentLength — a
  // global 2 MB cap here would reject legitimate 5–20 MB file uploads (OQ-2).
  // Chunked bodies (no Content-Length) are bounded in the route handlers.
  const isMultipart = (request.headers.get("content-type") ?? "").includes("multipart/form-data");
  if (!isMultipart) {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) return reject("Request too large.", 413, requestId);
  }

  return null;
}

// Forwarded-host aware self-origin: behind a reverse proxy/CDN the visible
// Host may differ from nextUrl, so prefer the forwarded headers when present.
function resolveRequestOrigin(request: NextRequest): string {
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    request.nextUrl.host;
  return `${proto}://${host}`;
}

function reject(message: string, status: 400 | 403 | 413 | 414, requestId: string): NextResponse {
  // Minimal static body — never echo anything from the request.
  const res = NextResponse.json({ ok: false, error: message }, { status });
  res.headers.set("x-request-id", requestId);
  return res;
}