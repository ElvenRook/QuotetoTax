import { NextRequest } from "next/server";
import { z } from "zod";
import { handleEmailWebhook, secretsEqual } from "@/server/email";
import { env } from "@/lib/env";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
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

// POST /api/email/webhook/resend — Resend delivery/opening status updates
// Configure at https://resend.com → Domains → your domain → Webhooks:
//   URL: https://yourdomain.com/api/email/webhook/resend
//   Credentials (basic auth): user "webhook", password = WEBHOOK_SECRET
// Maps Resend events (email.delivered/opened/bounced/complained) onto the
// shared handleEmailWebhook with provider = "resend".
export async function POST(req: NextRequest) {
  try {
    // Public endpoint that writes to the DB — throttle per caller IP regardless
    // of the auth check (the limiter runs before any DB work).
    const limited = rateLimitHeaders(`email-webhook-resend:${getClientIp(req)}`, { limit: 60, windowMs: 60_000 });
    if (limited) return limited;
    if (!authorized(req)) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const parsed = resendBodySchema.safeParse(body);
    if (!parsed.success) return jsonOk({ handled: 0, error: "invalid payload" });

    const events = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
    let handled = 0;
    for (const event of events) {
      const status = RESEND_STATUS[event.type];
      if (!status) continue; // email.sent / email.clicked / etc. — not tracked
      try {
        const record = await handleEmailWebhook({
          secret: env.webhookSecret,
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
    return jsonOk({ handled });
  } catch (e) {
    return handleApiError(e);
  }
}