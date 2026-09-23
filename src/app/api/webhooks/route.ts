import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { createWebhookSubscription, listWebhookSubscriptions } from "@/server/webhooks";
import { z } from "zod";

const PRIVATE_IP_PATTERNS = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|::1|\[::1\]|0\.0\.0\.0)$/i;

function isUrlSafe(urlString: string): boolean {
  try {
    const u = new URL(urlString);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const hostname = u.hostname;
    if (PRIVATE_IP_PATTERNS.test(hostname)) return false;
    // Block decimal/octal IP encoding tricks
    if (/^\d+$/.test(hostname) || /^\d+\.\d+$/.test(hostname) || /^\d+\.\d+\.\d+$/.test(hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

const CreateWebhookSchema = z.object({
  url: z.string().url().refine(isUrlSafe, "URL must use http/https and point to a public host"),
  events: z.array(z.string()).min(1).max(20),
});

/** GET /api/webhooks — list all webhook subscriptions */
export async function GET() {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:read");
    const hooks = await listWebhookSubscriptions(org.businessId);
    return jsonOk(hooks);
  } catch (e) {
    return handleApiError(e);
  }
}

/** POST /api/webhooks — create a new webhook subscription */
export async function POST(req: NextRequest) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:update");

    const rl = rateLimitHeaders(`webhook:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = CreateWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const hook = await createWebhookSubscription(
      org.businessId,
      parsed.data.url,
      parsed.data.events,
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "webhook.created",
      metadata: { entity: "WebhookSubscription", entityId: hook.id, url: hook.url },
    });

    return jsonOk(hook, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
