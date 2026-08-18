import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { rateLimit, clientIp } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { verifyTurnstile, turnstileConfigured } from "@/server/turnstile";
import { guardCheck, guardNote, guardKeyForIp } from "@/server/security-guard";

const { GET: authGet, POST: authPost } = toNextJsHandler(auth);

// Per-account sign-in lockout: 5 tries / 15 min per email+IP.
// In-memory only — sufficient for a single-instance deployment.
const SIGNIN_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };

// Auth paths that carry a form submission and require the Turnstile challenge.
const TURNSTILE_PATHS = ["/sign-in/email", "/sign-up/email", "/forget-password/email"];

export async function GET(req: NextRequest) {
  return authGet(req);
}

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const isAuthForm = TURNSTILE_PATHS.some((p) => path.endsWith(p));

  if (isAuthForm) {
    const ip = clientIp(req);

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
    const { email, cfTurnstileToken } = await readAuthBody(req);
    if (turnstileConfigured() && !(await verifyTurnstile(cfTurnstileToken, ip))) {
      await writeAudit({ action: "auth.challenge_failed", ip, metadata: { route: path } });
      return NextResponse.json({ ok: false, error: "Security check failed. Please try again." }, { status: 400 });
    }

    if (path.endsWith("/sign-in/email")) {
      const key = `signin:${(email ?? "unknown").toLowerCase()}:${ip}`;
      if (rateLimit(key, SIGNIN_LIMIT) === false) {
        await writeAudit({ action: "auth.signin_blocked", ip });
        return NextResponse.json(
          { ok: false, error: "Too many sign-in attempts. Please wait 15 minutes and try again." },
          { status: 429 },
        );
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
    }
    return res;
  }

  return authPost(req);
}

async function readAuthBody(req: NextRequest): Promise<{ email: string | null; cfTurnstileToken: string | null }> {
  try {
    const clone = req.clone();
    const text = await clone.text();
    const body = JSON.parse(text);
    return {
      email: typeof body?.email === "string" ? body.email : null,
      cfTurnstileToken: typeof body?.cfTurnstileToken === "string" ? body.cfTurnstileToken : null,
    };
  } catch {
    return { email: null, cfTurnstileToken: null };
  }
}