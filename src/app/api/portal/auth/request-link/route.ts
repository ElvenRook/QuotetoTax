import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db";
import { createMagicLinkToken } from "@/server/client-auth";
import { sendClientPortalMagicLink } from "@/server/email-senders";
import { jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { verifyTurnstile, turnstileConfigured } from "@/server/turnstile";
import { writeAudit } from "@/server/audit";
import { env } from "@/lib/env";

const requestLinkSchema = z.object({
  email: z.string().email("Please enter a valid email address."),
});

/**
 * POST /api/portal/auth/request-link
 *
 * Public route (no auth): client enters their email, we look up the client
 * record, generate a magic link token, and send it via email.
 *
 * Security:
 *   - Rate limited: 5 requests per 15 minutes per IP
 *   - Always returns 200 regardless of whether the email exists (no user enum)
 *   - Only sends if the client is portal-enabled
 */
export async function POST(req: NextRequest) {
  // Rate limit: 5 per 15 min per IP
  const ip = getClientIp(req);
  const rateKey = `portal-request:${ip ?? "unknown"}`;
  const blocked = rateLimitHeaders(rateKey, { limit: 5, windowMs: 15 * 60 * 1000 });
  if (blocked) return blocked;

  let body: Record<string, unknown>;
  try {
    body = await readJson(req);
  } catch {
    return jsonError("Invalid request body", 400);
  }

  const parsed = requestLinkSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return jsonError(fieldErrors.email?.[0] ?? "Invalid email", 400);
  }

  // Bot challenge: a configured Turnstile must pass before any lookup/send.
  const cfTurnstileToken = typeof body.cfTurnstileToken === "string" ? body.cfTurnstileToken : null;
  if (turnstileConfigured() && !(await verifyTurnstile(cfTurnstileToken, ip))) {
    await writeAudit({ action: "auth.challenge_failed", ip, metadata: { route: "/portal/auth/request-link" } });
    return jsonError("Security check failed. Please try again.", 400);
  }

  const email = parsed.data.email.trim().toLowerCase();

  // Always return success to prevent email enumeration
  const GenericResponse = () =>
    jsonOk({ message: "If an account exists with that email, a sign-in link has been sent." });

  try {
    // Find a client with this email across all businesses (portal must be enabled).
    // SQLite is case-insensitive by default, so no need for mode: "insensitive".
    const client = await db.client.findFirst({
      where: {
        email,
        deletedAt: null,
        portalEnabled: true,
      },
      select: {
        id: true,
        name: true,
        businessId: true,
        business: { select: { name: true } },
      },
    });

    if (!client) return GenericResponse();

    const { token } = await createMagicLinkToken(client.businessId, client.id, email);

    const portalUrl = `${env.appUrl}/portal/verify?token=${encodeURIComponent(token)}`;

    await sendClientPortalMagicLink(
      email,
      client.name,
      client.business.name,
      portalUrl,
    );
  } catch {
    // Swallow errors — don't leak whether the account exists
  }

  return GenericResponse();
}
