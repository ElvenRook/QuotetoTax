import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { toNextJsHandler } from "better-auth/next-js";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { verifyTurnstile, turnstileConfigured } from "@/server/turnstile";
import { guardCheck, guardNote, guardKeyForIp } from "@/server/security-guard";
import { sendLoginNotificationEmail } from "@/server/email";

const { GET: authGet, POST: authPost } = toNextJsHandler(auth);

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
  const isAuthForm = TURNSTILE_PATHS.some((p) => path.endsWith(p));

  if (isAuthForm) {
    const ip = getClientIp(req) ?? "unknown";

    // Behavioural guard first: banned IPs never reach Better Auth.
    const guard = guardCheck(guardKeyForIp(ip), { route: path });
    if (!guard.allow) {
      await writeAudit({ action: "auth.guard_blocked", ip, metadata: { route: path, level: guard.level } });
      return NextResponse.json(
        { ok: false, error: guard.message },
        { status: guard.status, headers: guard.headers },
      );
    }

    // Bot challenge: a configured Turnstile must pass before anything else.
    const { email, cfTurnstileToken, password } = await readAuthBody(req);
    if (turnstileConfigured() && !(await verifyTurnstile(cfTurnstileToken, ip))) {
      await writeAudit({ action: "auth.challenge_failed", ip, metadata: { route: path } });
      return NextResponse.json({ ok: false, error: "Security check failed. Please try again." }, { status: 400 });
    }

    // Password complexity: enforce on sign-up and password reset
    if (password && (path.endsWith("/sign-up/email") || path.endsWith("/reset-password"))) {
      const complexityError = validatePasswordComplexity(password);
      if (complexityError) {
        return NextResponse.json({ ok: false, error: complexityError }, { status: 400 });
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
        await writeAudit({ action: "auth.reset_blocked", ip, metadata: { email: email ?? "unknown" } });
        return rl;
      }
    }

    const res = await authPost(req);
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

  return authPost(req);
}

async function readAuthBody(req: NextRequest): Promise<{ email: string | null; cfTurnstileToken: string | null; password: string | null }> {
  try {
    const clone = req.clone();
    const text = await clone.text();
    const body = JSON.parse(text);
    return {
      email: typeof body?.email === "string" ? body.email : null,
      cfTurnstileToken: typeof body?.cfTurnstileToken === "string" ? body.cfTurnstileToken : null,
      password: typeof body?.password === "string" ? body.password : null,
    };
  } catch {
    return { email: null, cfTurnstileToken: null, password: null };
  }
}

/**
 * Validate password complexity. Requires at least 3 of 4 character classes:
 * uppercase, lowercase, digits, special characters.
 * Enforced on sign-up and password reset.
 */
function validatePasswordComplexity(password: string): string | null {
  let classes = 0;
  if (/[A-Z]/.test(password)) classes++;
  if (/[a-z]/.test(password)) classes++;
  if (/[0-9]/.test(password)) classes++;
  if (/[^A-Za-z0-9]/.test(password)) classes++;
  if (classes < 3) {
    return "Password must contain at least 3 of: uppercase letters, lowercase letters, numbers, and special characters.";
  }
  return null;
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