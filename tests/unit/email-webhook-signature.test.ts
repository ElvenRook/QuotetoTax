import { describe, expect, it, vi, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// F-2: generic /api/email/webhook dual-mode auth — Standard Webhooks
// signature over the raw body (preferred, replay-protected) with the legacy
// body-secret fallback; F-4 messageId:status claim.
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    emailRecord: { findFirst: vi.fn(), update: vi.fn() },
    attachment: { findMany: vi.fn().mockResolvedValue([]) },
    processedWebhookEvent: {
      __reset: () => seen.clear(),
      create: async ({ data }: { data: { id: string } }) => {
        if (seen.has(data.id)) {
          const err = new Error("Unique constraint failed") as Error & { code?: string };
          err.code = "P2002";
          throw err;
        }
        seen.add(data.id);
        return data;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        seen.delete(where.id);
        return where;
      },
      deleteMany: async () => ({ count: 0 }),
    },
  };
});
vi.mock("@/server/db", () => ({ db: dbMock }));

const envMock = vi.hoisted(() => ({
  webhookSecret: "",
  appUrl: "http://localhost:3000",
}));
vi.mock("@/lib/env", () => ({
  env: envMock,
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

vi.mock("@/lib/log", () => ({ log: vi.fn() }));
vi.mock("@/server/audit", () => ({ writeAudit: vi.fn().mockResolvedValue(undefined) }));
// handleApiError reads next/headers — stub it so ApiError paths return real
// responses instead of throwing "called outside a request scope".
vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue(new Headers()) }));

import { POST } from "@/app/api/email/webhook/route";

const SIGNING_SECRET = `whsec_${Buffer.from("generic-email-webhook-test-key-32b!").toString("base64")}`;

/** Standard Webhooks signature (test-side signing, spec-shaped). */
function sign(id: string, timestamp: string, payload: string, secret = SIGNING_SECRET): string {
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const mac = createHmac("sha256", key).update(`${id}.${timestamp}.${payload}`).digest("base64");
  return `v1,${mac}`;
}

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.8.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

const signedPayload = JSON.stringify({ messageId: "msg-1", status: "DELIVERED" });

function signedReq(
  payload: string,
  opts: { id?: string; timestamp?: string; headers?: [string, string][] } = {},
): NextRequest {
  const id = opts.id ?? `msg_${Math.random().toString(36).slice(2, 10)}`;
  const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": nextIp(),
    ...(opts.headers
      ? Object.fromEntries(opts.headers)
      : {
          "svix-id": id,
          "svix-timestamp": timestamp,
          "svix-signature": sign(id, timestamp, payload),
        }),
  };
  return new Request("http://localhost/api/email/webhook", {
    method: "POST",
    headers,
    body: payload,
  }) as unknown as NextRequest;
}

function legacyReq(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/email/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": nextIp() },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

function primeDb() {
  dbMock.emailRecord.findFirst.mockResolvedValue({
    id: "er-9",
    status: "SENT",
    businessId: "biz-1",
    organizationId: "org-1",
    providerMessageId: "msg-1",
  });
  dbMock.emailRecord.update.mockResolvedValue({
    id: "er-9",
    status: "DELIVERED",
    businessId: "biz-1",
    organizationId: "org-1",
  });
}

describe("POST /api/email/webhook — signed path (F-2 preferred)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.processedWebhookEvent.__reset();
    envMock.webhookSecret = SIGNING_SECRET;
    primeDb();
  });

  it("accepts a valid signature with no `secret` field in the body", async () => {
    const res = await POST(signedReq(signedPayload));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.emailRecord.status).toBe("DELIVERED");
    expect(dbMock.emailRecord.update).toHaveBeenCalledOnce();
  });

  it("accepts the webhook-* header aliases as well as svix-*", async () => {
    const id = "alias-1";
    const ts = String(Math.floor(Date.now() / 1000));
    const res = await POST(
      signedReq(signedPayload, {
        headers: [
          ["webhook-id", id],
          ["webhook-timestamp", ts],
          ["webhook-signature", sign(id, ts, signedPayload)],
        ],
      }),
    );
    expect(res.status).toBe(200);
  });

  it("400s when the body is tampered with after signing", async () => {
    const id = "msg_t";
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = sign(id, ts, signedPayload);
    const tampered = JSON.stringify({ messageId: "msg-1", status: "BOUNCED" });
    const res = await POST(
      new Request("http://localhost/api/email/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "svix-id": id,
          "svix-timestamp": ts,
          "svix-signature": sig,
          "x-forwarded-for": nextIp(),
        },
        body: tampered,
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("signature");
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("400s on a stale timestamp (replay window)", async () => {
    const stale = String(Math.floor(Date.now() / 1000) - 600);
    const res = await POST(signedReq(signedPayload, { timestamp: stale }));
    expect(res.status).toBe(400);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("401s fail-closed when WEBHOOK_SECRET is unset on the signed path", async () => {
    envMock.webhookSecret = "";
    const res = await POST(signedReq(signedPayload));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("400s when the signed payload fails schema validation", async () => {
    const payload = JSON.stringify({ messageId: "msg-1" }); // missing status
    const res = await POST(signedReq(payload));
    expect(res.status).toBe(400);
  });

  it("treats a replayed messageId:status as a duplicate no-op (F-4)", async () => {
    const first = await POST(signedReq(signedPayload, { id: "msg_fixed" }));
    expect(first.status).toBe(200);

    const second = await POST(signedReq(signedPayload, { id: "msg_fixed" }));
    expect(second.status).toBe(200);
    const body = await second.json();
    expect(body.data.updated).toBe(false);
    expect(body.data.duplicate).toBe(true);
    expect(dbMock.emailRecord.findFirst).toHaveBeenCalledOnce();
    expect(dbMock.emailRecord.update).toHaveBeenCalledOnce();
  });

  it("releases the claim when processing fails so the sender's retry can reprocess (WH-01)", async () => {
    dbMock.emailRecord.findFirst.mockRejectedValueOnce(new Error("connection reset"));
    const failed = await POST(signedReq(signedPayload, { id: "msg_fail_1" }));
    expect(failed.status).toBe(500); // surfaced as an error — and the claim was released

    // Retry with the same messageId:status must NOT be swallowed as a duplicate.
    const retry = await POST(signedReq(signedPayload, { id: "msg_fail_1" }));
    expect(retry.status).toBe(200);
    const body = await retry.json();
    expect(body.data.duplicate).toBeUndefined();
    expect(body.data.emailRecord.status).toBe("DELIVERED");
  });
});

describe("POST /api/email/webhook — legacy body-secret path (F-2 fallback)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.processedWebhookEvent.__reset();
    envMock.webhookSecret = "legacy-shared-secret";
    primeDb();
  });

  it("accepts a matching body secret (unchanged behaviour)", async () => {
    const res = await POST(legacyReq({ secret: "legacy-shared-secret", messageId: "msg-1", status: "DELIVERED" }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.emailRecord.status).toBe("DELIVERED");
  });

  it("401s a wrong body secret before any DB read (constant-time compare)", async () => {
    const res = await POST(legacyReq({ secret: "nope", messageId: "msg-1", status: "DELIVERED" }));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("400s when the required secret field is missing", async () => {
    const res = await POST(legacyReq({ messageId: "msg-1", status: "DELIVERED" }));
    expect(res.status).toBe(400);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("401s fail-closed when WEBHOOK_SECRET is unset", async () => {
    envMock.webhookSecret = "";
    const res = await POST(legacyReq({ secret: "any-secret", messageId: "msg-1", status: "DELIVERED" }));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("400s an invalid payload before auth (schema order preserved)", async () => {
    const res = await POST(legacyReq({ secret: "legacy-shared-secret" }));
    expect(res.status).toBe(400);
  });
});
