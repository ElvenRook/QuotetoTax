import { NextRequest, NextResponse } from "next/server";
import { destroyPortalSession, extractPortalToken, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { handleApiError } from "@/server/api-utils";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { env } from "@/lib/env";

/**
 * POST /api/portal/auth/signout
 *
 * Destroys the current portal session and clears the cookie.
 */
export async function POST(req: NextRequest) {
  try {
    const _rl = rateLimitHeaders(`mut:post:${getClientIp(req) ?? "anon"}`, { limit: 30, windowMs: 60_000 });
    if (_rl) return _rl;

    const cookieHeader = req.headers.get("cookie");
    const token = extractPortalToken(cookieHeader);

    if (token) {
      await destroyPortalSession(token);
    }

    const res = NextResponse.json({ ok: true, data: { message: "Signed out" } });
    res.cookies.set(PORTAL_SESSION_COOKIE, "", {
      httpOnly: true,
      secure: env.appUrl.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });

    return res;
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "POST" });
  }
}
