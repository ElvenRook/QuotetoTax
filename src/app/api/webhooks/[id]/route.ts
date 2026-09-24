import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getWebhookSubscription, updateWebhookSubscription, deleteWebhookSubscription, getWebhookSecret, isWebhookUrlSafe } from "@/server/webhooks";
import { z } from "zod";

const UpdateWebhookSchema = z.object({
  url: z.string().url().refine(isWebhookUrlSafe, "URL must use https and point to a public host").optional(),
  events: z.array(z.string()).min(1).max(20).optional(),
  enabled: z.boolean().optional(),
});

/** GET /api/webhooks/[id] — get a webhook subscription with signing secret */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:read");
    const { id } = await params;

    const hook = await getWebhookSubscription(org.businessId, id);
    if (!hook) return jsonError("Webhook not found", 404);

    // Include the secret for display/verification
    const secret = await getWebhookSecret(org.businessId, id);
    return jsonOk({ ...hook, secret });
  } catch (e) {
    return handleApiError(e);
  }
}

/** PATCH /api/webhooks/[id] — update a webhook subscription */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:update");

    const rl = rateLimitHeaders(`webhook:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const { id } = await params;

    const body = await readJson(req);
    const parsed = UpdateWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const hook = await updateWebhookSubscription(org.businessId, id, parsed.data);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "webhook.updated",
      metadata: { entity: "WebhookSubscription", entityId: id },
    });

    return jsonOk(hook);
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/webhooks/[id] — delete a webhook subscription */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:update");

    const rl = rateLimitHeaders(`webhook:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const { id } = await params;

    await deleteWebhookSubscription(org.businessId, id);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "webhook.deleted",
      metadata: { entity: "WebhookSubscription", entityId: id },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
