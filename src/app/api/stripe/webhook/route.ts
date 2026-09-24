import { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import {
  verifyStripeWebhook,
  handleStripeWebhook,
  findBusinessFromEvent,
} from "@/server/stripe/webhooks";

export const runtime = "nodejs";

/**
 * POST /api/stripe/webhook
 * Receives Stripe webhook events.
 *
 * For Connect events, the business is identified by the stripeAccountId in the
 * event's `account` field. For legacy events, pass businessId as a query param.
 */
export async function POST(req: NextRequest) {
  try {
    // Signature is the real gate; this only blunts unsigned flood traffic
    const _rl = rateLimitHeaders(`mut:post:${getClientIp(req) ?? "anon"}`, { limit: 120, windowMs: 60_000 });
    if (_rl) return _rl;

    const businessId = req.nextUrl.searchParams.get("businessId");

    const body = await req.text();

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      return jsonError("Missing stripe-signature header", 400);
    }

    // Use businessId from query param if provided, otherwise we'll find it from the event
    const lookupId = businessId || "__stripe_connect__";

    const event = await verifyStripeWebhook(lookupId, body, signature);
    if (!event) {
      return jsonError("Invalid webhook signature", 401);
    }

    // For Connect events, resolve the businessId from the event's account field
    if (!businessId) {
      const resolvedBusinessId = await findBusinessFromEvent(event);
      if (!resolvedBusinessId) {
        // Account event with no matching business — log but return 200 to prevent Stripe retries
        const evt = event as unknown as { account?: string };
        console.warn(
          `[stripe-webhook] No business found for event ${event.type} (account: ${evt.account ?? "unknown"})`,
        );
        return jsonOk({ handled: false, message: "No business found for this account" });
      }
      // Inject businessId into metadata for downstream handlers
      const obj = event.data.object as unknown as { metadata?: Record<string, unknown> };
      if (obj && typeof obj === "object") {
        const meta = obj.metadata ?? {};
        meta.businessId = resolvedBusinessId;
        obj.metadata = meta;
      }
    }

    const result = await handleStripeWebhook(event);

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
