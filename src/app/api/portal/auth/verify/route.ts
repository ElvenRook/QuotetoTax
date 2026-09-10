import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyMagicLinkToken, createPortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { jsonError } from "@/server/api-utils";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { env } from "@/lib/env";

const verifySchema = z.object({
  token: z.string().min(1, "Token is required."),
});

/**
 * GET /api/portal/auth/verify?token=...
 *
 * Public route (no auth): validates a magic-link token, creates a session,
 * and redirects to the portal dashboard. The token is consumed (single-use).
 *
 * Also callable as POST with JSON body { token } for SPA flows.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(new URL("/portal/login?error=missing_token", env.appUrl));
  }

  // Rate limit: 10 per 15 min per IP
  const ip = getClientIp(req);
  const rateKey = `portal-verify:${ip ?? "unknown"}`;
  const blocked = rateLimitHeaders(rateKey, { limit: 10, windowMs: 15 * 60 * 1000 });
  if (blocked) {
    return NextResponse.redirect(new URL("/portal/login?error=rate_limited", env.appUrl));
  }

  try {
    const { clientId } = await verifyMagicLinkToken(token);

    const sessionIp = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? req.headers.get("x-real-ip");
    const userAgent = req.headers.get("user-agent");

    const { token: sessionToken, expiresAt } = await createPortalSession(
      clientId,
      sessionIp,
      userAgent,
    );

    const res = NextResponse.redirect(new URL("/portal", env.appUrl));
    res.cookies.set(PORTAL_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      secure: env.appUrl.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });

    return res;
  } catch (e) {
    if (e instanceof Error && e.message.includes("Invalid or expired")) {
      return NextResponse.redirect(new URL("/portal/login?error=invalid_token", env.appUrl));
    }
    return NextResponse.redirect(new URL("/portal/login?error=verification_failed", env.appUrl));
  }
}

/**
 * POST /api/portal/auth/verify
 *
 * JSON-based verification for SPA-style flows. Returns the session token
 * in the response body (client sets the cookie).
 */
export async function POST(req: NextRequest) {
  // Rate limit
  const ip = getClientIp(req);
  const rateKey = `portal-verify:${ip ?? "unknown"}`;
  const blocked = rateLimitHeaders(rateKey, { limit: 10, windowMs: 15 * 60 * 1000 });
  if (blocked) return jsonError("Too many requests. Please try again shortly.", 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid request body", 400);
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return jsonError(fieldErrors.token?.[0] ?? "Token is required", 400);
  }

  try {
    const { clientId } = await verifyMagicLinkToken(parsed.data.token);

    const sessionIp = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? req.headers.get("x-real-ip");
    const userAgent = req.headers.get("user-agent");

    const { token: sessionToken, expiresAt } = await createPortalSession(
      clientId,
      sessionIp,
      userAgent,
    );

    const res = NextResponse.json({
      ok: true,
      data: { token: sessionToken, expiresAt: expiresAt.toISOString() },
    });

    res.cookies.set(PORTAL_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      secure: env.appUrl.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });

    return res;
  } catch (e) {
    if (e instanceof Error) {
      return jsonError(e.message, 401);
    }
    return jsonError("Verification failed", 401);
  }
}
