import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { createHmac, createHash, randomBytes } from "crypto";

// ---------------------------------------------------------------------------
// Webhooks — subscription management, event dispatch, delivery
// ---------------------------------------------------------------------------

export interface WebhookSubscriptionDto {
  id: string;
  businessId: string;
  url: string;
  events: string[];
  enabled: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
}

export interface WebhookDeliveryDto {
  id: string;
  eventType: string;
  status: string;
  attempts: number;
  lastError: string | null;
  responseStatus: number | null;
  createdAt: string;
  deliveredAt: string | null;
}

// ---------------------------------------------------------------------------
// Webhook event types (tiered)
// ---------------------------------------------------------------------------

export const WEBHOOK_EVENTS = {
  // Essential
  "client.created": "Client created",
  "client.updated": "Client updated",
  "client.deleted": "Client deleted",
  "quotation.created": "Quotation created",
  "quotation.sent": "Quotation sent",
  "quotation.accepted": "Quotation accepted",
  "quotation.rejected": "Quotation rejected",
  "invoice.created": "Invoice created",
  "invoice.sent": "Invoice sent",
  "invoice.paid": "Invoice paid",
  "invoice.overdue": "Invoice overdue",
  // High value
  "job.status_changed": "Job status changed",
  "purchase_order.received": "Purchase order received",
} as const;

export type WebhookEventType = keyof typeof WEBHOOK_EVENTS;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseEvents(json: string): string[] {
  try {
    return JSON.parse(json) as string[];
  } catch {
    return [];
  }
}

function serializeSubscription(row: {
  id: string;
  businessId: string;
  url: string;
  events: string;
  enabled: boolean;
  createdAt: Date;
  lastTriggeredAt: Date | null;
}): WebhookSubscriptionDto {
  return {
    id: row.id,
    businessId: row.businessId,
    url: row.url,
    events: parseEvents(row.events),
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    lastTriggeredAt: row.lastTriggeredAt?.toISOString() ?? null,
  };
}

function serializeDelivery(row: {
  id: string;
  eventType: string;
  status: string;
  attempts: number;
  lastError: string | null;
  responseStatus: number | null;
  createdAt: Date;
  deliveredAt: Date | null;
}): WebhookDeliveryDto {
  return {
    id: row.id,
    eventType: row.eventType,
    status: row.status,
    attempts: row.attempts,
    lastError: row.lastError,
    responseStatus: row.responseStatus,
    createdAt: row.createdAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Subscription CRUD
// ---------------------------------------------------------------------------

/** Create a webhook subscription. */
export async function createWebhookSubscription(
  businessId: string,
  url: string,
  events: string[],
): Promise<WebhookSubscriptionDto> {
  if (!url?.trim()) throw new ApiError("Webhook URL is required", 400);
  if (events.length === 0) throw new ApiError("At least one event type is required", 400);

  // SSRF protection — validate URL scheme and block private/internal addresses
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new ApiError("Invalid webhook URL format", 400);
  }
  if (parsed.protocol !== "https:") {
    throw new ApiError("Only HTTPS webhook URLs are allowed", 400);
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.startsWith("10.") ||
    hostname.startsWith("172.") ||
    hostname.startsWith("192.168.") ||
    hostname === "169.254.169.254" ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".local")
  ) {
    throw new ApiError("Webhook URL cannot target private or internal addresses", 400);
  }

  // Validate event types
  const invalid = events.filter(e => !(e in WEBHOOK_EVENTS));
  if (invalid.length > 0) {
    throw new ApiError(`Invalid event types: ${invalid.join(", ")}`, 400);
  }

  // Generate HMAC signing secret
  const secret = randomBytes(32).toString("hex");

  const row = await db.webhookSubscription.create({
    data: {
      businessId,
      url: url.trim(),
      events: JSON.stringify(events),
      secret,
    },
  });

  log("info", "webhook.created", { webhookId: row.id, businessId, url, events });
  return serializeSubscription(row);
}

/** List webhook subscriptions for a business. */
export async function listWebhookSubscriptions(businessId: string): Promise<WebhookSubscriptionDto[]> {
  const rows = await db.webhookSubscription.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializeSubscription);
}

/** Get a single webhook subscription. */
export async function getWebhookSubscription(
  businessId: string,
  id: string,
): Promise<WebhookSubscriptionDto | null> {
  const row = await db.webhookSubscription.findFirst({ where: { id, businessId } });
  if (!row) return null;
  return serializeSubscription(row);
}

/** Update a webhook subscription. */
export async function updateWebhookSubscription(
  businessId: string,
  id: string,
  updates: { url?: string; events?: string[]; enabled?: boolean },
): Promise<WebhookSubscriptionDto> {
  const row = await db.webhookSubscription.findFirst({ where: { id, businessId } });
  if (!row) throw new ApiError("Webhook subscription not found", 404);

  const data: Record<string, unknown> = {};
  if (updates.url !== undefined) data.url = updates.url.trim();
  if (updates.events !== undefined) {
    const invalid = updates.events.filter(e => !(e in WEBHOOK_EVENTS));
    if (invalid.length > 0) throw new ApiError(`Invalid event types: ${invalid.join(", ")}`, 400);
    data.events = JSON.stringify(updates.events);
  }
  if (updates.enabled !== undefined) data.enabled = updates.enabled;

  const updated = await db.webhookSubscription.update({ where: { id }, data });
  return serializeSubscription(updated);
}

/** Delete a webhook subscription and its deliveries. */
export async function deleteWebhookSubscription(businessId: string, id: string): Promise<void> {
  const row = await db.webhookSubscription.findFirst({ where: { id, businessId } });
  if (!row) throw new ApiError("Webhook subscription not found", 404);

  await db.webhookDelivery.deleteMany({ where: { webhookId: id } });
  await db.webhookSubscription.delete({ where: { id } });
  log("info", "webhook.deleted", { webhookId: id, businessId });
}

/** Get the signing secret for a webhook (for verification). */
export async function getWebhookSecret(businessId: string, id: string): Promise<string> {
  const row = await db.webhookSubscription.findFirst({ where: { id, businessId } });
  if (!row) throw new ApiError("Webhook subscription not found", 404);
  return row.secret;
}

/** Get delivery history for a webhook. */
export async function getWebhookDeliveries(
  businessId: string,
  webhookId: string,
  limit = 50,
): Promise<WebhookDeliveryDto[]> {
  const webhook = await db.webhookSubscription.findFirst({ where: { id: webhookId, businessId } });
  if (!webhook) throw new ApiError("Webhook subscription not found", 404);

  const rows = await db.webhookDelivery.findMany({
    where: { webhookId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map(serializeDelivery);
}

// ---------------------------------------------------------------------------
// Webhook dispatch (sign + deliver)
// ---------------------------------------------------------------------------

/** Sign a payload with HMAC-SHA256. */
export function signPayload(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** Dispatch a webhook event to all matching subscriptions. */
export async function dispatchWebhookEvent(
  businessId: string,
  eventType: string,
  entityId: string,
): Promise<void> {
  // Find all enabled subscriptions that match this event type
  const subscriptions = await db.webhookSubscription.findMany({
    where: {
      businessId,
      enabled: true,
    },
  });

  for (const sub of subscriptions) {
    const events = parseEvents(sub.events);
    if (!events.includes(eventType) && !events.includes("*")) continue;

    // Create delivery record
    const payload = JSON.stringify({
      id: crypto.randomUUID(),
      type: eventType,
      timestamp: new Date().toISOString(),
      data: { id: entityId },
    });

    const payloadHash = createHash("sha256").update(payload).digest("hex");
    const signature = signPayload(sub.secret, payload);

    const delivery = await db.webhookDelivery.create({
      data: {
        webhookId: sub.id,
        eventType,
        payloadHash,
        status: "pending",
      },
    });

    // Deliver asynchronously (fire-and-forget with retry)
    deliverWebhook(sub.url, payload, signature, delivery.id).catch(() => {});
  }
}

/** Deliver a webhook payload with retry logic. */
async function deliverWebhook(
  url: string,
  payload: string,
  signature: string,
  deliveryId: string,
): Promise<void> {
  const MAX_ATTEMPTS = 3;
  const RETRY_DELAYS = [1000, 5000, 30000]; // 1s, 5s, 30s

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-QM-Signature": `v1,${signature}`,
          "X-QM-Delivery": deliveryId,
          "User-Agent": "QuotationMaster-Webhook/1.0",
        },
        body: payload,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const responseBody = await response.text().catch(() => "");

      if (response.ok) {
        await db.webhookDelivery.update({
          where: { id: deliveryId },
          data: {
            status: "delivered",
            attempts: attempt,
            responseStatus: response.status,
            responseBody: responseBody.substring(0, 1000),
            deliveredAt: new Date(),
          },
        });
        return;
      }

      // Non-retryable client errors (4xx except 408, 429)
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        await db.webhookDelivery.update({
          where: { id: deliveryId },
          data: {
            status: "failed",
            attempts: attempt,
            lastError: `HTTP ${response.status}: ${responseBody.substring(0, 200)}`,
            responseStatus: response.status,
            responseBody: responseBody.substring(0, 1000),
          },
        });
        return;
      }

      // Retryable error
      if (attempt < MAX_ATTEMPTS) {
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt - 1]));
      }
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : "Unknown error";

      if (attempt < MAX_ATTEMPTS) {
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt - 1]));
      } else {
        await db.webhookDelivery.update({
          where: { id: deliveryId },
          data: {
            status: "failed",
            attempts: attempt,
            lastError: errorMsg.substring(0, 200),
          },
        });
      }
    }
  }
}
