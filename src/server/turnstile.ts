import "server-only";

import { env } from "@/lib/env";
import { log } from "@/lib/log";

/**
 * Cloudflare Turnstile server-side verification.
 *
 * Unconfigured (no TURNSTILE_SECRET_KEY) = no challenge enforced, matching
 * the pre-Turnstile behaviour. Configured = every auth submission must carry
 * a token that passes siteverify, or the request is rejected before it ever
 * reaches Better Auth.
 */
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const REQUEST_TIMEOUT_MS = 3_000;

let warnedPartial = false;

export function turnstileConfigured(): boolean {
  const serverKey = Boolean(env.turnstileSecretKey);
  const clientKey = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  if (serverKey && !clientKey) {
    if (!warnedPartial) {
      warnedPartial = true;
      log("warn", "turnstile.partial_config", {
        message: "TURNSTILE_SECRET_KEY is set but NEXT_PUBLIC_TURNSTILE_SITE_KEY is missing. Turnstile enforcement is DISABLED to prevent lockout. Set both keys to enable.",
      });
    }
    return false; // fail safe — don't enforce without a working widget
  }
  if (serverKey && !warnedPartial) {
    warnedPartial = true;
    log("warn", "turnstile.partial_config", {
      message: "TURNSTILE_SECRET_KEY is set. Ensure NEXT_PUBLIC_TURNSTILE_SITE_KEY is also configured on the client, or the challenge will not render.",
    });
  }
  return serverKey;
}

/**
 * Validates a Turnstile widget token. Returns true when unconfigured (dev
 * convenience), or when the token passes siteverify. Never throws — a
 * verification outage must degrade to "allow" for real users, not lock them
 * out (the auth rate limiter still guards abuse).
 */
export async function verifyTurnstile(token: string | null | undefined, ip: string | null = null): Promise<boolean> {
  if (!env.turnstileSecretKey) return true;
  if (!token) return false;

  const body = new URLSearchParams({
    secret: env.turnstileSecretKey,
    response: token,
  });
  if (ip) body.set("remoteip", ip);

  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false; // provider unreachable — fail closed to prevent bypass
  }
}