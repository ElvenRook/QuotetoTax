import { NextRequest } from "next/server";
import { z } from "zod";
import { handleEmailWebhook } from "@/server/email";
import { handleApiError, jsonOk, readJson, getClientIp, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const webhookSchema = z.object({
  secret: z.string().min(1),
  messageId: z.string().min(1),
  status: z.string().min(1),
  error: z.string().nullish(),
});

// POST /api/email/webhook — provider delivery/opening status updates
// Secret-gated by WEBHOOK_SECRET. Only forwards status to DELIVERED/OPENED/BOUNCED/FAILED.
export async function POST(req: NextRequest) {
  try {
    // Public endpoint that writes to the DB — throttle per caller IP regardless
    // of the secret check (the limiter runs before any DB work).
    const limited = rateLimitHeaders(`email-webhook:${getClientIp(req)}`, { limit: 20, windowMs: 60_000 });
    if (limited) return limited;

    const body = await readJson(req);
    const parsed = webhookSchema.safeParse(body);
    if (!parsed.success) return jsonError("Invalid webhook payload", 400, parsed.error.flatten().fieldErrors);

    const record = await handleEmailWebhook({
      secret: parsed.data.secret,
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
    return handleApiError(e);
  }
}
