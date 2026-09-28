import { NextRequest } from "next/server";
import { z } from "zod";
import { Webhook } from "svix";
import { handleEmailWebhook, secretsEqual } from "@/server/email";
import { env } from "@/lib/env";
import { ApiError } from "@/server/errors";
import { handleApiError, jsonOk, readJson, readRawBody, getClientIp, jsonError, withTimeout } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { claimEvent, releaseEvent } from "@/server/webhook-dedupe";
import { writeAudit } from "@/server/audit";

// `secret` is only required on the legacy unsigned path; signed senders
// authenticate via the Standard Webhooks signature headers instead.
const webhookSchema = z.object({
  secret: z.string().min(1).optional(),
  messageId: z.string().min(1),
  status: z.string().min(1),
  error: z.string().nullish(),
});

// POST /api/email/webhook — provider delivery/opening status updates
// Auth (dual-mode, F-2):
//   - Preferred: Standard Webhooks signature headers (svix-* or webhook-*)
//     verified over the RAW body with WEBHOOK_SECRET (whsec_-prefixed),
//     ±5 min timestamp tolerance enforced by the svix library.
//   - Legacy: `secret` JSON body field compared constant-time against
//     WEBHOOK_SECRET, before any DB work (unchanged behaviour).
// Only forwards status to DELIVERED/OPENED/BOUNCED/FAILED.
export const maxDuration = 15;

export async function POST(req: NextRequest) {
  try {
    // Public endpoint that writes to the DB — throttle per caller IP regardless
    // of the auth check (the limiter runs before any DB work).
    const limited = rateLimitHeaders(`email-webhook:${getClientIp(req)}`, { limit: 20, windowMs: 60_000 });
    if (limited) return limited;

    const svixId = req.headers.get("svix-id") ?? req.headers.get("webhook-id");
    const svixTs = req.headers.get("svix-timestamp") ?? req.headers.get("webhook-timestamp");
    const svixSig = req.headers.get("svix-signature") ?? req.headers.get("webhook-signature");
    const signed = Boolean(svixId && svixTs && svixSig);

    let body: Record<string, unknown>;
    if (signed) {
      // F-2 preferred path: verify the signature over the exact bytes before
      // parsing. svix enforces HMAC-SHA256 + the ±5 min replay window.
      const raw = await readRawBody(req);
      if (!env.webhookSecret) throw new ApiError("Unauthorized", 401); // fail-closed
      try {
        new Webhook(env.webhookSecret).verify(raw, {
          "svix-id": svixId as string,
          "svix-timestamp": svixTs as string,
          "svix-signature": svixSig as string,
        });
      } catch {
        return jsonError("Invalid webhook signature", 400);
      }
      try {
        body = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new SyntaxError("Bad request body");
      }
    } else {
      body = await readJson(req);
    }

    const parsed = webhookSchema.safeParse(body);
    if (!parsed.success) return jsonError("Invalid webhook payload", 400, parsed.error.flatten().fieldErrors);

    // Legacy path: the body secret doubles as the auth gate (401 before any
    // DB read — unchanged). The handler skips its own gate when secret is
    // omitted, i.e. when we authenticated via signature or here.
    if (!signed) {
      const secret = parsed.data.secret;
      if (!secret) return jsonError("Invalid webhook payload", 400, { secret: ["Required for unsigned requests"] });
      if (!env.webhookSecret) throw new ApiError("Unauthorized", 401);
      if (!secretsEqual(secret, env.webhookSecret)) throw new ApiError("Unauthorized", 401);
    }

    // F-4: claim messageId:status so a replayed payload is a no-op; released
    // below if processing throws so the sender's retry can reprocess.
    // F-3: the whole claim+process unit runs under a 15s timeout — a 504 is
    // non-2xx, the claim is released only on a real failure, and the sender
    // retries.
    const replayKey = `${parsed.data.messageId}:${parsed.data.status.toUpperCase()}`;
    return await withTimeout(
      (async () => {
        const fresh = await claimEvent("email", replayKey);
        if (!fresh) return jsonOk({ updated: false, duplicate: true });

        try {
          const record = await handleEmailWebhook({
            messageId: parsed.data.messageId,
            status: parsed.data.status,
            error: parsed.data.error ?? undefined,
          });
          if (record.updated) {
            await writeAudit({
              action: `email.webhook.${record.status.toLowerCase()}`,
              organizationId: record.organizationId,
              businessId: record.businessId,
              metadata: { emailRecordId: record.id },
              ip: getClientIp(req),
            });
          }
          return jsonOk({ emailRecord: record });
        } catch (e) {
          await releaseEvent("email", replayKey);
          throw e;
        }
      })(),
      15_000,
      "Email webhook processing timed out",
    );
  } catch (e) {
    return handleApiError(e);
  }
}
