import { NextRequest } from "next/server";
import { z } from "zod";
import { Webhook } from "svix";
import { handleEmailWebhook, secretsEqual } from "@/server/email";
import { env } from "@/lib/env";
import { handleApiError, jsonOk, jsonError, getClientIp, withTimeout } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { claimEvent, releaseEvent } from "@/server/webhook-dedupe";
import { writeAudit } from "@/server/audit";

// Resend webhook event → our EmailRecord status. Complaints are treated as
// FAILED (the recipient pushed back); everything else maps directly.
const RESEND_STATUS: Record<string, string> = {
  "email.delivered": "DELIVERED",
  "email.opened": "OPENED",
  "email.bounced": "BOUNCED",
  "email.complained": "FAILED",
};

const resendEventSchema = z.object({
  type: z.string().min(1),
  data: z.object({
    email_id: z.string().min(1),
    bounce: z.object({ reason: z.string().nullish() }).nullish(),
  }),
});

const resendBodySchema = z.union([resendEventSchema, z.array(resendEventSchema)]);

/** Legacy auth: Authorization Bearer/Basic against WEBHOOK_SECRET (constant-time). */
function authorized(req: NextRequest): boolean {
  if (!env.webhookSecret) return false;
  const auth = req.headers.get("authorization") ?? "";
  if (auth.startsWith("Bearer ")) return secretsEqual(auth.slice("Bearer ".length), env.webhookSecret);
  if (auth.startsWith("Basic ")) {
    // Resend's webhook "Basic auth" credentials — username "webhook", password
    // = WEBHOOK_SECRET. base64("webhook:secret").
    const decoded = Buffer.from(auth.slice("Basic ".length), "base64").toString("utf8");
    const [, pass] = decoded.split(":");
    return typeof pass === "string" && secretsEqual(pass, env.webhookSecret);
  }
  return false;
}

/**
 * Verify the delivery against Resend's Svix signature over the RAW body.
 * `svix` enforces HMAC-SHA256 and the ±5 min timestamp tolerance (replay
 * window) — the battle-tested Standard Webhooks implementation Resend uses.
 * Returns the svix message id on success, null on failure.
 */
function verifySvix(req: NextRequest, raw: string): string | null {
  const id = req.headers.get("svix-id");
  const timestamp = req.headers.get("svix-timestamp");
  const signature = req.headers.get("svix-signature");
  if (!id || !timestamp || !signature) return null;

  const secret = env.resendWebhookSecret || env.webhookSecret;
  if (!secret) return null; // fail-closed — no secret, no verification
  try {
    new Webhook(secret).verify(raw, {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": signature,
    });
    return id;
  } catch {
    return null;
  }
}

// POST /api/email/webhook/resend — Resend delivery/opening status updates
// Configure at https://resend.com → Domains → your domain → Webhooks:
//   URL: https://yourdomain.com/api/email/webhook/resend
//   Auth: copy the webhook's signing secret (whsec_…) → RESEND_WEBHOOK_SECRET
//   (Svix signature verified over the raw body; legacy Bearer/Basic against
//   WEBHOOK_SECRET still accepted when no svix headers are present).
// Maps Resend events (email.delivered/opened/bounced/complained) onto the
// shared handleEmailWebhook with provider = "resend".
export const maxDuration = 15;

export async function POST(req: NextRequest) {
  try {
    // Public endpoint that writes to the DB — throttle per caller IP regardless
    // of the auth check (the limiter runs before any body read).
    const limited = rateLimitHeaders(`email-webhook-resend:${getClientIp(req)}`, { limit: 60, windowMs: 60_000 });
    if (limited) return limited;

    const raw = await req.text();

    // F-1: verify the provider's signature over the raw body BEFORE parsing.
    const svixId = req.headers.get("svix-id");
    let deliveryId: string | null = null;
    if (svixId) {
      // Fail-closed: no secret configured → 401 (not a signature problem).
      if (!env.resendWebhookSecret && !env.webhookSecret) return jsonError("Unauthorized", 401);
      deliveryId = verifySvix(req, raw);
      if (!deliveryId) return jsonError("Invalid webhook signature", 400);
    } else if (!authorized(req)) {
      // Legacy path: no signature headers → require the shared-secret auth.
      return jsonError("Unauthorized", 401);
    }

    // F-5: a malformed payload is a client error (400) — not a silent 200.
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return jsonError("Invalid webhook payload", 400);
    }
    const parsed = resendBodySchema.safeParse(body);
    if (!parsed.success) return jsonError("Invalid webhook payload", 400, parsed.error.flatten().fieldErrors);

    // F-4: claim the Svix delivery id so a replayed body is a no-op. One
    // claim per HTTP delivery (the svix-id is unique per delivery and covers
    // batch/array bodies). Released below only if processing hard-fails, so
    // the provider's retry can reprocess.
    // F-3: claim + batch run under a 15s timeout (504 → Resend retries).
    const events = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
    return await withTimeout(
      (async () => {
        if (deliveryId) {
          const fresh = await claimEvent("resend", deliveryId);
          if (!fresh) return jsonOk({ handled: 0, duplicate: true });
        }

        let handled = 0;
        try {
          for (const event of events) {
            const status = RESEND_STATUS[event.type];
            if (!status) continue; // email.sent / email.clicked / etc. — not tracked
            try {
              const record = await handleEmailWebhook({
                messageId: event.data.email_id,
                status,
                provider: "resend",
                error: event.data.bounce?.reason ?? undefined,
              });
              handled += 1;
              if (record.updated) {
                await writeAudit({
                  action: `email.webhook.resend.${record.status.toLowerCase()}`,
                  organizationId: record.organizationId,
                  businessId: record.businessId,
                  metadata: { emailRecordId: record.id },
                  ip: getClientIp(req),
                });
              }
            } catch {
              // Unknown message id or duplicate — no-op, keep processing the batch.
            }
          }
        } catch (e) {
          if (deliveryId) await releaseEvent("resend", deliveryId);
          throw e;
        }
        return jsonOk({ handled });
      })(),
      15_000,
      "Resend webhook processing timed out",
    );
  } catch (e) {
    return handleApiError(e);
  }
}
