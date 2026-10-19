import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { createHmac, createHash, randomBytes } from "crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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
  "variation.approved": "Variation approved",
  "variation.declined": "Variation declined",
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

// ---------------------------------------------------------------------------
// SSRF protection — shared by create, update and dispatch (AP-01 / AP-06)
// ---------------------------------------------------------------------------

/** Literal hostnames that are never a valid webhook target. */
const BLOCKED_HOSTNAMES = new Set(["localhost", "0.0.0.0", "::1", "[::1]"]);

/** Hostname suffixes that are never a valid webhook target. */
const BLOCKED_HOSTNAME_SUFFIXES = [".localhost", ".internal", ".local", ".localdomain"];

/** True when `host` is a dotted-quad / bare-decimal form that encodes a private IP. */
function isPrivateIpLiteral(host: string): boolean {
  // Decimal-only hostname (e.g. "2130706433" = 127.0.0.1)
  if (/^\d+$/.test(host)) {
    const n = Number(host);
    if (!Number.isFinite(n) || n < 0 || n > 0xffffffff) return true;
    const a = (n >>> 24) & 0xff;
    return isPrivateIpv4(`${a}.${(n >>> 16) & 0xff}.${(n >>> 8) & 0xff}.${n & 0xff}`);
  }
  // Partial dotted numeric forms: a, a.b, a.b.c
  if (/^\d{1,3}(\.\d{1,3}){0,2}$/.test(host)) {
    const parts = host.split(".").map(Number);
    if (parts.some(p => !Number.isInteger(p) || p < 0 || p > 255)) return true;
    if (parts.length === 1) return isPrivateIpv4(`${parts[0]}.0.0.1`);
    if (parts.length === 2) return isPrivateIpv4(`${parts[0]}.${parts[1]}.0.1`);
    return isPrivateIpv4(`${parts[0]}.${parts[1]}.${parts[2]}.1`);
  }
  // Full dotted-quad (IPv4) or IPv6
  if (isIP(host) === 4) return isPrivateIpv4(host);
  if (isIP(host) === 6) return isPrivateIpv6(host);
  return false;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true;                         // 0.0.0.0/8
  if (a === 10) return true;                        // 10.0.0.0/8
  if (a === 127) return true;                       // 127.0.0.0/8
  if (a === 169 && b === 254) return true;          // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true;          // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true;// 100.64.0.0/10 (CGNAT)
  if (a === 192 && b === 0) return true;            // 192.0.0.0/24 + 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const h = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "::" || h === "::1") return true;
  if (h.startsWith("fe80:")) return true;           // link-local
  if (/^f[cd]/.test(h)) return true;                // fc00::/7 unique local
  if (h.startsWith("::ffff:")) {
    // IPv4-mapped
    const v4 = h.slice("::ffff:".length);
    if (isIP(v4) === 4) return isPrivateIpv4(v4);
  }
  if (h.startsWith("::")) {
    // Other unspecified / embeds — be conservative for anything not global unicast-looking
    const rest = h.slice(2);
    if (rest === "" || rest.startsWith("7fff") || rest.startsWith("0")) return true;
  }
  return false;
}

/**
 * Validate a webhook target URL (sync, hostname/IP only — no DNS).
 * Throws ApiError(400) when the URL must not be used.
 * Shared by create, update and pre-dispatch (AP-01).
 */
export function assertSafeWebhookUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new ApiError("Invalid webhook URL format", 400);
  }
  if (parsed.protocol !== "https:") {
    throw new ApiError("Only HTTPS webhook URLs are allowed", 400);
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
    throw new ApiError("Webhook URL cannot target private or internal addresses", 400);
  }
  for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      throw new ApiError("Webhook URL cannot target private or internal addresses", 400);
    }
  }
  if (isPrivateIpLiteral(hostname) || isPrivateIpLiteral(parsed.hostname)) {
    throw new ApiError("Webhook URL cannot target private or internal addresses", 400);
  }
  return parsed;
}

/**
 * Full check including DNS resolution — used at dispatch time to catch
 * rebinding (hostname passed create/update when public, resolves private later).
 * Throws ApiError(400) when the URL must not be used.
 */
export async function assertSafeWebhookUrlResolved(url: string): Promise<URL> {
  const parsed = assertSafeWebhookUrl(url);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isIP(hostname) !== 0) return parsed; // literal IP already checked
  try {
    const results = await lookup(hostname, { all: true, verbatim: true });
    if (results.length === 0) {
      throw new ApiError("Webhook host did not resolve", 400);
    }
    for (const r of results) {
      const addr = r.address;
      const bad = isIP(addr) === 4 ? isPrivateIpv4(addr)
        : isIP(addr) === 6 ? isPrivateIpv6(addr)
        : false;
      if (bad) {
        throw new ApiError("Webhook URL cannot target private or internal addresses", 400);
      }
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    // DNS failure — do not deliver (fail closed)
    throw new ApiError("Webhook host did not resolve", 400);
  }
  return parsed;
}

/** Zod-compatible refine predicate for route schemas (sync hostname check). */
export function isWebhookUrlSafe(urlString: string): boolean {
  try {
    assertSafeWebhookUrl(urlString);
    return true;
  } catch {
    return false;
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

  // SSRF protection — same validator as update and dispatch (AP-01 / AP-06)
  assertSafeWebhookUrl(url);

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
  if (updates.url !== undefined) {
    // SSRF protection on update — previously only create validated (AP-01)
    assertSafeWebhookUrl(updates.url);
    data.url = updates.url.trim();
  }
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

/**
 * Rotate the signing secret for a webhook (WH-04 — secret management).
 * Returns the new secret; the old value stops verifying immediately, so
 * consumers must be updated with it before their next signature check.
 */
export async function rotateWebhookSecret(businessId: string, id: string): Promise<string> {
  const row = await db.webhookSubscription.findFirst({ where: { id, businessId } });
  if (!row) throw new ApiError("Webhook subscription not found", 404);

  const secret = randomBytes(32).toString("hex");
  await db.webhookSubscription.update({ where: { id: row.id }, data: { secret } });
  log("info", "webhook.secret_rotated", { webhookId: row.id, businessId });
  return secret;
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

    // Re-validate target at dispatch time (DNS rebinding — AP-06); fail closed
    try {
      await assertSafeWebhookUrlResolved(sub.url);
    } catch {
      await db.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: "failed",
          attempts: 0,
          lastError: "Blocked: webhook URL failed SSRF check at dispatch",
        },
      }).catch(() => {});
      continue;
    }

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
          "X-QTT-Signature": `v1,${signature}`,
          "X-QTT-Delivery": deliveryId,
          "User-Agent": "QuotetoTax-Webhook/1.0",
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
