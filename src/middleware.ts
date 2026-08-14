import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const protectedPrefixes = ["/dashboard", "/quotations", "/clients", "/calendar", "/settings", "/onboarding"];
const authPrefixes = ["/auth"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = getSessionCookie(request, { cookiePrefix: "qm" });
  const isAuthed = Boolean(sessionCookie);

  if (isAuthed && authPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  if (
    !isAuthed &&
    protectedPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    const url = new URL("/auth/signin", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};