import { NextRequest, NextResponse } from "next/server";
import { handleApiError, jsonError, jsonOk, withTimeout } from "@/server/api-utils";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import {
  verifyStripeWebhook,
  handleStripeWebhook,
  findBusinessFromEvent,
} from "@/server/stripe/webhooks";

export const runtime = "nodejs";
// F-3: platform hint; the in-code withTimeout below is the real enforcement.
export const maxDuration = 15;

const PROCESS_TIMEOUT_MS = 15_000;

/**
 * POST /api/stripe/webhook
 * Receives Stripe webhook events.
 *
 * The signature is the only gate: it is verified against the raw body with
 * the platform-level secret (Stripe's library enforces a 300s timestamp
 * tolerance). The tenant is always resolved from the signed event (Connect
 * `account` field → businessSettings, else signed metadata) — no query
 * parameters are read (WH-02 / §7 M-07).
 */
export async function POST(req: NextRequest) {
  try {
    // Signature is the real gate; this only blunts unsigned flood traffic
    const _rl = rateLimitHeaders(`mut:post:${getClientIp(req) ?? "anon"}`, { limit: 120, windowMs: 60_000 });
    if (_rl) return _rl;

    // F-3: never hold the delivery connection open on a hung dependency —
    // a 504 is non-2xx, so Stripe retries and the released claim reprocesses.
    return await withTimeout(processDelivery(req), PROCESS_TIMEOUT_MS, "Stripe webhook processing timed out");
  } catch (e) {
    return handleApiError(e);
  }
}

async function processDelivery(req: NextRequest): Promise<NextResponse> {
  const body = await req.text();

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return jsonError("Missing stripe-signature header", 400);
  }

  const event = await verifyStripeWebhook(body, signature);
  if (!event) {
    return jsonError("Invalid webhook signature", 401);
  }

  // Resolve the business from the signed event (Connect account field,
  // falling back to signed metadata) — never from the request line.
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

  const result = await handleStripeWebhook(event);

  return jsonOk(result);
}
