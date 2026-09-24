import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rotateWebhookSecret } from "@/server/webhooks";

/**
 * POST /api/webhooks/[id]/rotate — rotate the HMAC signing secret (WH-04).
 *
 * Generates a fresh secret and returns it once; the previous secret stops
 * verifying immediately, so the consumer must be updated with the new value.
 * Gated by settings:update (same as PATCH/DELETE) and rate-limited to
 * blunt accidental rotation loops that would break a live integration.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:update");

    const rl = rateLimitHeaders(`webhook:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const { id } = await params;

    const secret = await rotateWebhookSecret(org.businessId, id);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "webhook.secret_rotated",
      metadata: { entity: "WebhookSubscription", entityId: id },
    });

    return jsonOk({ id, secret });
  } catch (e) {
    return handleApiError(e);
  }
}
