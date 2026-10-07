import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Post-OAuth session-cookie normalizer (session policy: closing the browser
 * signs you out, for every sign-in method).
 *
 * Better Auth's social sign-in (Google) has no rememberMe option — the
 * callback always issues the session cookie with a Max-Age, so it survives
 * browser restarts. Email sign-in sends rememberMe:false and gets a
 * browser-session cookie instead. This route closes that gap: it re-emits the
 * cookie Better Auth set — same name, same signed value, same attributes —
 * minus the lifetime, making it a browser-session cookie. Nothing is forged
 * or re-signed; only the Max-Age attribute is dropped.
 *
 * Wired as GoogleSignInButton's callbackURL: provider → /api/auth/callback →
 * this route → app. Best-effort by design: if anything is off, the redirect
 * still lands and the session simply keeps its original (absolute-lifetime)
 * cookie.
 */

/** Same-site relative paths only — never open-redirect after authentication. */
export function safeNext(value: string | null): string {
  if (!value) return "/dashboard";
  if (!value.startsWith("/")) return "/dashboard";
  if (value.startsWith("//")) return "/dashboard";
  if (value.startsWith("/\\")) return "/dashboard";
  return value;
}

export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get("next"));

  // Cookie prefix is `qtt` (auth.ts advanced.cookiePrefix); secure contexts
  // add the `__Secure-` prefix. Match both — never touch other cookies.
  const sessionCookie = req.cookies
    .getAll()
    .find((c) => c.name.endsWith("qtt.session_token"));

  if (!sessionCookie) {
    return NextResponse.redirect(new URL("/auth/signin", env.appUrl));
  }

  const res = NextResponse.redirect(new URL(next, env.appUrl));
  res.cookies.set(sessionCookie.name, sessionCookie.value, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    // Mirror Better Auth's useSecureCookies: the __Secure- prefix is only
    // present when it issued the cookie over https.
    secure: sessionCookie.name.startsWith("__Secure-"),
    // No maxAge/expires => browser-session cookie: close = sign out.
  });
  return res;
}
