import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { toNextJsHandler } from "better-auth/next-js";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { verifyTurnstile, turnstileConfigured } from "@/server/turnstile";
import { guardCheck, guardNote, guardKeyForIp } from "@/server/security-guard";
import { sendLoginNotificationEmail } from "@/server/email";
import { validatePasswordComplexity } from "@/lib/password-policy";
import { MFA_REQUIRED_MSG } from "@/server/errors";
import { devMfaBypassEnabled } from "@/lib/env";

const { GET: authGet, POST: authPost } = toNextJsHandler(auth);

// Better Auth's default mount point (baseURL + /api/auth). Used to turn the
// incoming URL into the endpoint path the plugin router matches on.
const AUTH_BASE_PATH = "/api/auth";

/**
 * POST endpoints a session that has NOT yet proven a second factor may call.
 *
 * Everything else is refused with 403 MFA_REQUIRED, so a signed-in-but-pending
 * session (password only, or a fresh Google/passkey sign-in) cannot exercise
 * any other auth capability — enrolment of new credentials, org mutation,
 * password change, account linking — before the second factor is in.
 *
 * Only POST is gated: GET endpoints are read-only (`get-session`, `ok`,
 * `list-user-passkeys`) or pre-auth session creators (OAuth `/callback/:id`) —
 * and every session they create starts life with `mfaVerified = false`, so
 * they cannot be used to bypass the gate.
 */
const MFA_PENDING_ALLOWED = new Set([
  // --- Pre-authentication: no session yet, or a brand-new (pending) one.
  "/sign-in/email",
  "/sign-in/social",
  "/sign-in/username",
  "/sign-up/email",
  "/sign-out",
  "/forget-password/email",
  "/request-password-reset",
  "/reset-password",
  "/send-verification-email",
  "/verify-email",
  // --- Passkey *sign-in* ceremony (assertion). Enrolling a passkey
  //     (/passkey/generate-register-options, /passkey/add-passkey,
  //     /passkey/verify-registration) is deliberately NOT here: credentials
  //     may only be added from a session that has already satisfied MFA.
  "/passkey/generate-authenticate-options",
  "/passkey/verify-authentication",
  // --- The MFA ceremony itself.
  "/two-factor/enable",
  "/two-factor/get-totp-uri",
  "/two-factor/generate-backup-codes",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
]);

/**
 * Successful ceremony endpoint → the second factor it proves. A 200 from one
 * of these is the ONLY way a session becomes `mfaVerified` after cutover.
 */
const MFA_VERIFICATION_METHODS: Record<string, string> = {
  "/two-factor/verify-totp": "totp",
  "/two-factor/verify-backup-code": "backup_code",
  "/passkey/verify-authentication": "passkey",
};

// Per-account sign-in lockout: 5 tries / 15 min per email+IP.
// In-memory only — sufficient for a single-instance deployment.
const SIGNIN_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };

// Password-reset email flood protection: 3 requests / 15 min per email.
// Prevents an attacker from spamming reset emails to a known address.
const RESET_LIMIT = { limit: 3, windowMs: 15 * 60 * 1000 };

// Auth paths that carry a form submission and require the Turnstile challenge.
const TURNSTILE_PATHS = ["/sign-in/email", "/sign-up/email", "/forget-password/email", "/reset-password"];

export async function GET(req: NextRequest) {
  return authGet(req);
}

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const endpoint = toEndpointPath(url.pathname);
  const isAuthForm = TURNSTILE_PATHS.some((p) => path.endsWith(p));

  // Mandatory MFA. Runs before every handler (including the Turnstile/guard
  // block) so a pending session can't reach anything but the ceremony.
  const blocked = await enforceMfa(req, endpoint);
  if (blocked) return blocked;

  if (isAuthForm) {
    const ip = getClientIp(req) ?? "unknown";

    // Behavioural guard first: banned IPs never reach Better Auth.
    const guard = guardCheck(guardKeyForIp(ip), { route: path });
    if (!guard.allow) {
      await writeAudit({ action: "auth.guard_blocked", ip, metadata: { route: path, level: guard.level } });
      return NextResponse.json(
        { ok: false, error: guard.message, message: guard.message },
        { status: guard.status, headers: guard.headers },
      );
    }

    // Bot challenge: a configured Turnstile must pass before anything else.
    const { email, cfTurnstileToken, password } = await readAuthBody(req);
    if (turnstileConfigured() && !(await verifyTurnstile(cfTurnstileToken, ip))) {
      await writeAudit({ action: "auth.challenge_failed", ip, metadata: { route: path } });
      const challengeMessage = "Security check failed. Please try again.";
      return NextResponse.json({ ok: false, error: challengeMessage, message: challengeMessage }, { status: 400 });
    }

    // Password complexity: enforce on sign-up and password reset
    if (password && (path.endsWith("/sign-up/email") || path.endsWith("/reset-password"))) {
      const complexityError = validatePasswordComplexity(password);
      if (complexityError) {
        await writeAudit({ action: "auth.complexity_blocked", ip, metadata: { route: path } });
        return NextResponse.json({ ok: false, error: complexityError, message: complexityError }, { status: 400 });
      }
    }

    if (path.endsWith("/sign-in/email")) {
      const key = `signin:${(email ?? "unknown").toLowerCase()}:${ip}`;
      const rl = rateLimitHeaders(key, SIGNIN_LIMIT);
      if (rl) {
        await writeAudit({ action: "auth.signin_blocked", ip });
        return rl;
      }
    }

    if (path.endsWith("/forget-password/email")) {
      const key = `reset:${(email ?? "unknown").toLowerCase()}`;
      const rl = rateLimitHeaders(key, RESET_LIMIT);
      if (rl) {
        await writeAudit({ action: "auth.reset_blocked", ip, metadata: { route: path } });
        return rl;
      }
    }

    const res = await runAuthPost(req, endpoint);
    if (res.status === 401 || res.status === 400) {
      await writeAudit({ action: "auth.signin_failed", ip });
      guardNote(guardKeyForIp(ip), "auth-fail");
    } else if (res.status === 200 && res.headers.get("set-cookie")) {
      // A session cookie on a 200 means a fresh successful sign-in.
      await writeAudit({ action: "auth.signin_success", ip });
      guardNote(guardKeyForIp(ip), "auth-success");

      // Login notification: email user if signing in from a new device
      if (email) {
        const userAgent = req.headers.get("user-agent") ?? null;
        try {
          const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
          if (user) {
            const existingSessions = await db.session.findMany({
              where: { userId: user.id },
              select: { userAgent: true },
            });
            const isKnownDevice = existingSessions.some(
              (s) => s.userAgent && userAgent && normalizeUA(s.userAgent) === normalizeUA(userAgent),
            );
            if (!isKnownDevice && existingSessions.length > 0) {
              await sendLoginNotificationEmail(user.email, user.name, userAgent, ip);
            }
          }
        } catch {
          // Best-effort — don't block sign-in on notification failure
        }
      }
    }
    return res;
  }

  // Password complexity: same policy on in-session password change
  // (not a Turnstile path — session-authenticated + rate-limited by Better Auth).
  if (path.endsWith("/change-password")) {
    const ip = getClientIp(req) ?? "unknown";
    const { newPassword } = await readAuthBody(req);
    if (newPassword) {
      const complexityError = validatePasswordComplexity(newPassword);
      if (complexityError) {
        await writeAudit({ action: "auth.complexity_blocked", ip, metadata: { route: path } });
        return NextResponse.json({ ok: false, error: complexityError, message: complexityError }, { status: 400 });
      }
    }
  }

  return runAuthPost(req, endpoint);
}

// ---------------------------------------------------------------------------
// Mandatory MFA gate + marking
// ---------------------------------------------------------------------------

function toEndpointPath(pathname: string): string {
  let p = pathname.replace(/\/+$/, "");
  if (p === AUTH_BASE_PATH) return "/";
  if (p.startsWith(`${AUTH_BASE_PATH}/`)) p = p.slice(AUTH_BASE_PATH.length);
  return p || "/";
}

/**
 * Refuse mutating auth endpoints for a session that has not proven a second
 * factor. Authoritative (cookie-cache-bypassing) read: a stale cache must never
 * open the gate, and a just-completed ceremony must never be refused.
 *
 * Returns null when the request may proceed (no session, verified session, or
 * an allowlisted endpoint).
 */
async function enforceMfa(req: NextRequest, endpoint: string): Promise<NextResponse | null> {
  // Dev-only bypass: with the twoFactor plugin absent a password sign-in lands
  // straight in the app, so gating every other auth endpoint would only break
  // local work (password change, passkey enrolment, org settings).
  if (devMfaBypassEnabled()) return null;
  if (MFA_PENDING_ALLOWED.has(endpoint)) return null;

  const session = await auth.api
    .getSession({ headers: req.headers, query: { disableCookieCache: true } })
    .catch(() => null);
  // No session → let Better Auth handle it normally (401/validation/etc.).
  if (!session?.session) return null;
  if (session.session.mfaVerified === true) return null;

  const destination = session.user.twoFactorEnabled ? "/auth/two-factor" : "/auth/setup-2fa";
  await writeAudit({
    action: "auth.mfa_blocked",
    ip: getClientIp(req),
    userId: session.user.id,
    metadata: { route: endpoint },
  });
  return NextResponse.json(
    { ok: false, error: MFA_REQUIRED_MSG, code: "MFA_REQUIRED", destination },
    { status: 403 },
  );
}

/**
 * Run the Better Auth handler and, for a successful verification ceremony,
 * mark the session that is now live as MFA-verified.
 *
 * Why a wrapper instead of `databaseHooks.session.create`: enrolment
 * verification (`/two-factor/verify-totp` while already signed in) calls
 * `replaceSession`, which creates a new session row and deletes the old one,
 * but is not a *sign-in* — a create-hook would have no way to tell it apart
 * from an ordinary password sign-in and would mark every session verified.
 * Here the ceremony response is the signal: it is the only place that knows a
 * second factor was actually proven for this request.
 */
async function runAuthPost(req: NextRequest, endpoint: string): Promise<Response> {
  const res = await authPost(req);
  const method = MFA_VERIFICATION_METHODS[endpoint];
  if (method && res.status === 200) {
    await markMfaVerified(req, res, method);
  }
  return res;
}

/**
 * Mark the post-ceremony session verified.
 *
 * The live session is read back from the response's own Set-Cookie rather than
 * from the body: the body's `token` is the *new* session on a sign-in
 * ceremony (two-factor/backup code) but the stale, already-deleted token on the
 * enrolment path (`replaceSession` mints a fresh token that only appears in the
 * cookie). Reading the cookie handles both, and the passkey plugin's
 * `{ session, user }` payload, with one code path.
 *
 * Fail-safe: if anything here throws, the session simply stays pending — the
 * app gate keeps the user on the MFA page rather than letting them through.
 */
async function markMfaVerified(req: NextRequest, res: Response, method: string): Promise<void> {
  try {
    const headers = headersWithResponseCookies(req, res);
    const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
    if (!session?.session) return;

    const { count } = await db.session.updateMany({
      where: { token: session.session.token, mfaVerified: false },
      data: { mfaVerified: true, mfaVerifiedAt: new Date(), mfaMethod: method },
    });

    if (count > 0) {
      clearSessionCacheCookie(res);
      await writeAudit({
        action: "auth.mfa_verified",
        ip: getClientIp(req),
        userId: session.user.id,
        metadata: { method },
      });
    }
  } catch {
    // Best-effort by design: the gate stays closed until a ceremony succeeds
    // and this write lands. Losing it costs the user one retry, not a bypass.
  }
}

/**
 * Request headers with the response's Set-Cookie values applied, so
 * `getSession` sees the session the client is about to receive.
 */function headersWithResponseCookies(req: NextRequest, res: Response): Headers {
  const jar = new Map<string, string>();
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) jar.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  for (const raw of res.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const cleared = value === "" || /max-age\s*=\s*0\b/i.test(attrs.join(";"));
    if (cleared) jar.delete(name);
    else jar.set(name, value);
  }

  const headers = new Headers();
  if (jar.size > 0) {
    headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
  }
  const userAgent = req.headers.get("user-agent");
  if (userAgent) headers.set("user-agent", userAgent);
  return headers;
}

/**
 * Drop the session-data (cookie cache) cookie from the ceremony response.
 *
 * With `session.cookieCache` enabled, the ceremony's own `setSessionCookie`
 * writes a snapshot taken *before* the UPDATE above — so for up to 60s every
 * read would still report the session as pending. Expiring just that cookie
 * makes the next read authoritative and re-mint it with the verified state.
 * The session token cookie is untouched (that is the credential).
 */
function clearSessionCacheCookie(res: Response): void {
  for (const raw of res.headers.getSetCookie()) {
    const name = raw.split("=")[0]?.trim();
    if (!name || !name.endsWith(".session_data")) continue;
    // Only name + path are matched when deleting a cookie.
    res.headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  }
}

async function readAuthBody(req: NextRequest): Promise<{ email: string | null; cfTurnstileToken: string | null; password: string | null; newPassword: string | null }> {
  try {
    const clone = req.clone();
    const text = await clone.text();
    const body = JSON.parse(text);
    return {
      email: typeof body?.email === "string" ? body.email : null,
      cfTurnstileToken: typeof body?.cfTurnstileToken === "string" ? body.cfTurnstileToken : null,
      password: typeof body?.password === "string" ? body.password : null,
      newPassword: typeof body?.newPassword === "string" ? body.newPassword : null,
    };
  } catch {
    return { email: null, cfTurnstileToken: null, password: null, newPassword: null };
  }
}

/**
 * Normalize a User-Agent string to a device family fingerprint.
 * Compares browser family + OS family (ignores version numbers).
 * "Chrome/120.0 on Windows" → "chrome|windows"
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