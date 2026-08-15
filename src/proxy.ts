import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const protectedPrefixes = ["/dashboard", "/quotations", "/invoices", "/clients", "/calendar", "/settings", "/onboarding"];
const authPrefixes = ["/auth"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Request correlation id: honour the caller's, else generate one. Set on
  // both the request (so route handlers see it) and the response.
  let requestId = request.headers.get("x-request-id") ?? "";
  if (!requestId) requestId = crypto.randomUUID();
  const responseHeaders = new Headers();
  responseHeaders.set("x-request-id", requestId);
  const nextHeaders = new Headers(request.headers);
  nextHeaders.set("x-request-id", requestId);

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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};