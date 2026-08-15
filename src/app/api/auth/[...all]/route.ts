import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { rateLimit, clientIp } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const { GET: authGet, POST: authPost } = toNextJsHandler(auth);

// Per-account sign-in lockout: 5 tries / 15 min per email+IP.
// In-memory only — sufficient for a single-instance deployment.
const SIGNIN_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };

export async function GET(req: NextRequest) {
  return authGet(req);
}

export async function POST(req: NextRequest) {
  const url = new URL(req.url);

  if (url.pathname.endsWith("/sign-in/email")) {
    const email = await readEmailFromRequest(req);
    const ip = clientIp(req);
    const key = `signin:${(email ?? "unknown").toLowerCase()}:${ip}`;
    if (rateLimit(key, SIGNIN_LIMIT) === false) {
      await writeAudit({ action: "auth.signin_blocked", ip });
      return NextResponse.json(
        { ok: false, error: "Too many sign-in attempts. Please wait 15 minutes and try again." },
        { status: 429 },
      );
    }
    const res = await authPost(req);
    if (res.status === 401 || res.status === 400) {
      await writeAudit({ action: "auth.signin_failed", ip });
    } else if (res.status === 200 && res.headers.get("set-cookie")) {
      // A session cookie on a 200 means a fresh successful sign-in.
      await writeAudit({ action: "auth.signin_success", ip });
    }
    return res;
  }

  return authPost(req);
}

async function readEmailFromRequest(req: NextRequest): Promise<string | null> {
  try {
    const clone = req.clone();
    const text = await clone.text();
    const body = JSON.parse(text);
    return typeof body?.email === "string" ? body.email : null;
  } catch {
    return null;
  }
}