import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/server/auth";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";
import { ApiError } from "@/server/errors";
import type { Business } from "@prisma/client";

export type SessionResult = Session & { uaChanged: boolean };

/** Throttle for session activity writes (one DB update per minute, max). */
export const SESSION_TOUCH_THROTTLE_MS = 60_000;

/**
 * Normalize a User-Agent string to a device family fingerprint.
 * Compares browser family + OS family (ignores version numbers).
 */
function normalizeUA(ua: string): string {
  let browser = "other";
  if (/chrome/i.test(ua) && !/edg/i.test(ua)) browser = "chrome";
  else if (/firefox/i.test(ua)) browser = "firefox";
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = "safari";
  else if (/edg/i.test(ua)) browser = "edge";

  let os = "other";
  if (/windows/i.test(ua)) os = "windows";
  else if (/mac os/i.test(ua)) os = "mac";
  else if (/linux/i.test(ua)) os = "linux";
  else if (/android/i.test(ua)) os = "android";
  else if (/iphone|ipad/i.test(ua)) os = "ios";

  return `${browser}|${os}`;
}

export interface GetSessionOptions {
  /**
   * Explicit request headers. Defaults to next/headers. Pass the headers you
   * already hold (SSE heartbeat revalidation, route handlers) to avoid a
   * second read — headers() is unavailable inside stream callbacks.
   */
  headers?: Headers;
  /**
   * Record activity (throttled updatedAt write). Default true.
   *
   * Set false for passive/revalidation contexts — e.g. the SSE heartbeat
   * validator — so an open-but-untouched tab still hits the idle timeout
   * (OWASP: idle = user inactivity, not connection liveness).
   */
  touch?: boolean;
}

/**
 * Central session gate for the whole app.
 *
 * 1. Reads the session via better-auth (60s cookie cache applies).
 * 2. Enforces the idle timeout — revokes (deletes) sessions idle longer than
 *    env.sessionIdleTimeout and returns null.
 * 3. Marks activity: bumps session.updatedAt at most once a minute. With
 *    session.disableSessionRefresh the DB row is otherwise never written, so
 *    updatedAt is a pure activity marker — this is what the idle check reads.
 * 4. Flags user-agent family changes (session/device hijack heuristic).
 *
 * Every authenticated code path must come through here — calling
 * auth.api.getSession directly bypasses idle enforcement.
 */
export async function getSession(opts: GetSessionOptions = {}): Promise<SessionResult | null> {
  const h = opts.headers ?? (await headers());
  const session = await auth.api.getSession({ headers: h });
  if (!session?.session) return null;

  // Idle timeout: revoke session if last activity exceeds threshold
  const lastActivity = new Date(session.session.updatedAt).getTime();
  const idleMs = Date.now() - lastActivity;
  if (idleMs > env.sessionIdleTimeout * 1000) {
    await db.session.delete({ where: { token: session.session.token } }).catch(() => {});
    return null;
  }

  // Activity touch — throttled to one write per session per minute. Runs
  // after the idle check so a revoked session is never resurrected.
  if (opts.touch !== false && idleMs > SESSION_TOUCH_THROTTLE_MS) {
    await db.session
      .updateMany({ where: { token: session.session.token }, data: { updatedAt: new Date() } })
      .catch(() => {});
  }

  // UA consistency check: detect if the browser/OS family has changed
  const currentUA = h.get("user-agent") ?? "";
  const storedUA = session.session.userAgent ?? "";
  const uaChanged = Boolean(storedUA) && Boolean(currentUA) && normalizeUA(storedUA) !== normalizeUA(currentUA);

  return { ...session, uaChanged };
}

/**
 * Email verification enforcement
 * ---------------------------------------------------------------------------
 * requireEmailVerification only blocks Better Auth sign-*in* — and because
 * better-auth also skips auto-sign-in whenever it is set, sign-up never mints
 * a session either. Unverified sessions can still exist all the same: a
 * change-email flips the user back to emailVerified=false while the session
 * stays live, and stale/forged cookies reach the layout unchecked. These
 * guards close that gap.
 *
 * Only an explicit `emailVerified === false` blocks: a missing/undefined
 * value (mocked sessions in tests, legacy rows) passes, so guards stay
 * backward-compatible.
 */

export const EMAIL_NOT_VERIFIED_MSG = "Email not verified";

/** Page guard: redirect unverified users to the verification flow. */
export function assertEmailVerifiedPage(user: { email?: string | null; emailVerified?: boolean }): void {
  if (user.emailVerified === false) {
    const q = user.email ? `?email=${encodeURIComponent(user.email)}` : "";
    redirect(`/auth/verify-email${q}`);
  }
}

/** Route-handler guard: throw 403 for unverified users. */
export function assertEmailVerifiedApi(user: { emailVerified?: boolean }): void {
  if (user.emailVerified === false) throw new ApiError(EMAIL_NOT_VERIFIED_MSG, 403);
}

/** Server component / route handler guard. Redirects to sign-in when unauthenticated. */
export async function requireUser(): Promise<SessionResult> {
  const result = await getSession();
  if (!result?.user) redirect("/auth/signin");
  assertEmailVerifiedPage(result!.user);
  await require2faPage(result!);
  return result!;
}

/** Server component guard for the authenticated app: requires a business profile. */
export async function requireBusiness(): Promise<{
  session: SessionResult;
  business: Business;
}> {
  const result = await requireUser();
  const business = await getBusinessByOwnerIdOrDefault(result.user.id);
  if (!business) redirect("/onboarding");
  return { session: result, business };
}

/**
 * Route-handler guard. Throws an ApiError instead of redirecting so the
 * handler can return a JSON 401.
 */
export async function requireApiUser(): Promise<SessionResult> {
  const result = await getSession();
  if (!result?.user) throw new ApiError("Not signed in", 401);
  assertEmailVerifiedApi(result!.user);
  await require2fa(result!);
  return result!;
}

// ---------------------------------------------------------------------------
// 2FA enforcement
// ---------------------------------------------------------------------------

const GRACE_PERIOD_DAYS = 7;
const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

/**
 * Check whether a user has satisfied the 2FA requirement.
 * Returns { ok: true } if 2FA is not required or the user has it enabled
 * (or is still within the grace period).
 * Returns { ok: false, reason } otherwise.
 *
 * Fast path: the session user already carries `twoFactorEnabled` (from the
 * twoFactor plugin), so enabled users never hit the DB here. The User lookup
 * is only needed to read the grace-period timestamp for users who have not
 * set up 2FA yet.
 */
async function check2fa(user: {
  id: string;
  twoFactorEnabled?: boolean | null;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!env.require2fa) return { ok: true };

  if (user.twoFactorEnabled) return { ok: true };

  const row = await db.user.findUnique({
    where: { id: user.id },
    select: { twoFactorEnabled: true, twoFactorGracePeriodEndsAt: true },
  });
  if (!row) return { ok: true }; // user not found — let other guards handle it

  if (row.twoFactorEnabled) return { ok: true };

  // Set grace period if not already set (first time enforcement hits this user)
  if (!row.twoFactorGracePeriodEndsAt) {
    const endsAt = new Date(Date.now() + GRACE_PERIOD_MS);
    await db.user.update({ where: { id: user.id }, data: { twoFactorGracePeriodEndsAt: endsAt } }).catch(() => {});
    return { ok: true }; // allow access during the newly started grace period
  }

  // Still within grace period?
  if (new Date() < row.twoFactorGracePeriodEndsAt) return { ok: true };

  return {
    ok: false,
    reason: "Two-factor authentication is required. Please set up 2FA to continue.",
  };
}

/**
 * Route-handler guard. Throws 403 with code "2FA_REQUIRED" if the user
 * has not enabled 2FA and the grace period has elapsed.
 */
export async function require2fa(session: Session): Promise<void> {
  const result = await check2fa(session.user);
  if (!result.ok) throw new ApiError(result.reason, 403);
}

/**
 * Server-component guard. Redirects to /settings/security when 2FA is
 * required but not yet enabled and the grace period has elapsed.
 */
export async function require2faPage(session: Session): Promise<void> {
  const result = await check2fa(session.user);
  if (!result.ok) redirect("/settings/security");
}