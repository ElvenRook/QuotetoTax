import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/server/auth";
import { db } from "@/server/db";
import { env, devMfaBypassEnabled } from "@/lib/env";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";
import { ApiError, MfaRequiredError } from "@/server/errors";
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
 * 2. If the cached session says MFA is outstanding, re-reads authoritatively
 *    so a just-completed verification is never missed (see the MFA note
 *    below). This is the only extra read, and only while pending.
 * 3. Enforces the idle timeout — revokes (deletes) sessions idle longer than
 *    env.sessionIdleTimeout and returns null.
 * 4. Marks activity: bumps session.updatedAt at most once a minute. With
 *    session.disableSessionRefresh the DB row is otherwise never written, so
 *    updatedAt is a pure activity marker — this is what the idle check reads.
 * 5. Flags user-agent family changes (session/device hijack heuristic).
 *
 * Every authenticated code path must come through here — calling
 * auth.api.getSession directly bypasses idle enforcement.
 */
export async function getSession(opts: GetSessionOptions = {}): Promise<SessionResult | null> {
  const h = opts.headers ?? (await headers());
  const cached = await auth.api.getSession({ headers: h });
  if (!cached?.session) return null;

  // Dev-only bypass (DEV_MFA_BYPASS=1, `next dev` only): there is nothing to
  // resolve — skip the authoritative re-read and treat the session as verified.
  const session = devMfaBypassEnabled() ? cached : await resolveMfaState(cached, h);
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
  assertMfaVerifiedPage(result!);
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
  assertMfaVerifiedApi(result!);
  return result!;
}

// ---------------------------------------------------------------------------
// MFA enforcement (mandatory for every account)
// ---------------------------------------------------------------------------
//
// MFA state is per SESSION, not per account: `session.session.mfaVerified`.
// `false`/`undefined` means the session has not proven a second factor yet and
// may only reach the two MFA pages and the small Better Auth endpoint
// allowlist (see src/app/api/auth/[...all]/route.ts).
//
// Fail-safe direction: a session created by any path that isn't explicitly
// known to have completed a ceremony is pending, so a future sign-in method
// can never silently bypass MFA. `true` is written only by the route wrapper
// after `/two-factor/verify-totp`, `/two-factor/verify-backup-code` or
// `/passkey/verify-authentication`, and for pre-existing sessions grandfathered
// at cutover (`mfaMethod = "legacy"`, bounded by SESSION_MAX_AGE).

/** True when this session has satisfied the second-factor requirement. */
export function sessionHasMfa(session: Session): boolean {
  // Dev-only bypass: local sign-in must not need an authenticator. Hard-off
  // outside `next dev` (see devMfaBypassEnabled) — never a production path.
  if (devMfaBypassEnabled()) return true;
  return session.session.mfaVerified === true;
}

/**
 * Where a pending session must go to finish authentication.
 *
 * `user.twoFactorEnabled` is only set by better-auth once a TOTP code has
 * actually been verified — `/two-factor/enable` does not set it — so it
 * reliably distinguishes "has a verified factor, challenge it" from "never
 * enrolled, force enrolment". No extra query: the flag rides the session user.
 */
export function mfaPendingDestination(session: Session): string {
  return session.user.twoFactorEnabled ? "/auth/two-factor" : "/auth/setup-2fa";
}

/**
 * Read the current MFA state when the 60s cookie cache says pending.
 *
 * The cookie cache is minted on the last getSession() and cannot be rewritten
 * from a Server Component, so immediately after verification the cache can
 * still say `mfaVerified: false` while the DB row says true. Without this
 * fallback the user would be bounced back to the challenge page they just
 * completed, for up to 60 seconds. One authoritative read only happens while
 * pending; verified sessions never pay it.
 */
async function resolveMfaState(
  cached: NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>,
  h: Headers,
): Promise<Session | null> {
  if (cached.session.mfaVerified === true) return cached;
  // Promise.resolve().then() rather than `.catch()` directly: mocked
  // `auth.api.getSession` implementations in the unit/integration suites
  // return plain objects, and they must not turn this fallback into a 500.
  const authoritative = await Promise.resolve()
    .then(() => auth.api.getSession({ headers: h, query: { disableCookieCache: true } }))
    .catch(() => null);
  // A null here means the session was revoked after the cache was written —
  // treat it as signed out rather than trusting stale data.
  return authoritative;
}

/** Page guard: send a session that has not proven a second factor to MFA. */
export function assertMfaVerifiedPage(session: Session): void {
  if (!sessionHasMfa(session)) redirect(mfaPendingDestination(session));
}

/** Route-handler guard: 403 (with the destination) for a pending session. */
export function assertMfaVerifiedApi(session: Session): void {
  if (!sessionHasMfa(session)) throw new MfaRequiredError(mfaPendingDestination(session));
}

