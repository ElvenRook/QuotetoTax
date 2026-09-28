import { describe, expect, it, vi, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// F-1: Resend route verifies the Svix signature (Standard Webhooks) over the
// raw body before parsing — valid/tampered/stale/duplicate/missing-secret.
// F-5: malformed payloads are 400, not 200.
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    emailRecord: { findFirst: vi.fn(), update: vi.fn() },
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
  webhookSecret: "wh-secret",
  resendWebhookSecret: "",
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

import { POST } from "@/app/api/email/webhook/resend/route";

// whsec_-prefixed test secret (svix requires the prefix + base64 key material)
const SIGNING_SECRET = `whsec_${Buffer.from("resend-svix-unit-test-secret-32bytes!").toString("base64")}`;

/** Compute a Svix v1 signature per the Standard Webhooks spec (test-side signing). */
function svixSign(secret: string, id: string, timestamp: string, payload: string): string {
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const mac = createHmac("sha256", key).update(`${id}.${timestamp}.${payload}`).digest("base64");
  return `v1,${mac}`;
}

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

function signedReq(
  payload: string,
  opts: { id?: string; timestamp?: string; signWith?: string } = {},
): NextRequest {
  const id = opts.id ?? `msg_${Math.random().toString(36).slice(2, 10)}`;
  const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature = svixSign(opts.signWith ?? SIGNING_SECRET, id, timestamp, payload);
  return new Request("http://localhost/api/email/webhook/resend", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": signature,
      "x-forwarded-for": nextIp(),
    },
    body: payload,
  }) as unknown as NextRequest;
}

const deliveredPayload = JSON.stringify({ type: "email.delivered", data: { email_id: "msg-1" } });

function primeDb() {
  dbMock.emailRecord.findFirst.mockResolvedValue({
    id: "er-1",
    status: "SENT",
    businessId: "biz-1",
    organizationId: "org-1",
    providerMessageId: "msg-1",
  });
  dbMock.emailRecord.update.mockResolvedValue({
    id: "er-1",
    status: "DELIVERED",
    businessId: "biz-1",
    organizationId: "org-1",
  });
}

describe("POST /api/email/webhook/resend — Svix signature verification (F-1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.processedWebhookEvent.__reset();
    envMock.webhookSecret = "wh-secret";
    envMock.resendWebhookSecret = SIGNING_SECRET;
    primeDb();
  });

  it("accepts a valid Svix signature over the raw body (RESEND_WEBHOOK_SECRET)", async () => {
    const res = await POST(signedReq(deliveredPayload));
    expect(res.status).toBe(200);
    expect((await res.json()).data.handled).toBe(1);
    expect(dbMock.emailRecord.update).toHaveBeenCalledOnce();
  });

  it("falls back to WEBHOOK_SECRET when RESEND_WEBHOOK_SECRET is unset", async () => {
    envMock.resendWebhookSecret = "";
    envMock.webhookSecret = SIGNING_SECRET;
    const res = await POST(signedReq(deliveredPayload));
    expect(res.status).toBe(200);
  });

  it("400s when the payload is tampered with after signing", async () => {
    const id = "msg_tamper_1";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = svixSign(SIGNING_SECRET, id, timestamp, deliveredPayload);
    const tampered = JSON.stringify({ type: "email.bounced", data: { email_id: "msg-1" } });
    const res = await POST(
      new Request("http://localhost/api/email/webhook/resend", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "svix-id": id,
          "svix-timestamp": timestamp,
          "svix-signature": signature,
          "x-forwarded-for": nextIp(),
        },
        body: tampered,
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("signature");
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("400s when signed with the wrong secret", async () => {
    const res = await POST(
      signedReq(deliveredPayload, { signWith: `whsec_${Buffer.from("an-attacker-key-32-bytes-zzzzzzzz").toString("base64")}` }),
    );
    expect(res.status).toBe(400);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("400s when the svix timestamp is stale (outside the ±5 min replay window)", async () => {
    const stale = String(Math.floor(Date.now() / 1000) - 600);
    const res = await POST(signedReq(deliveredPayload, { timestamp: stale }));
    expect(res.status).toBe(400);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("401s fail-closed when no webhook secret is configured", async () => {
    envMock.resendWebhookSecret = "";
    envMock.webhookSecret = "";
    const res = await POST(signedReq(deliveredPayload));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("treats a replayed svix-id (same delivery) as a duplicate no-op (F-4)", async () => {
    const first = await POST(signedReq(deliveredPayload, { id: "msg_replay_1" }));
    expect(first.status).toBe(200);
    expect((await first.json()).data.handled).toBe(1);

    const second = await POST(signedReq(deliveredPayload, { id: "msg_replay_1" }));
    expect(second.status).toBe(200);
    const body = await second.json();
    expect(body.data.handled).toBe(0);
    expect(body.data.duplicate).toBe(true);
    // No second DB write — the replay never reached the handler.
    expect(dbMock.emailRecord.findFirst).toHaveBeenCalledOnce();
    expect(dbMock.emailRecord.update).toHaveBeenCalledOnce();
  });

  it("400s on malformed JSON even when the signature is valid (F-5)", async () => {
    const res = await POST(signedReq("this is not json"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("payload");
  });

  it("400s on a schema-invalid payload instead of a silent 200 (F-5)", async () => {
    const res = await POST(signedReq(JSON.stringify({ type: "email.delivered", data: {} })));
    expect(res.status).toBe(400);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("still accepts the legacy Basic auth path when no svix headers are sent", async () => {
    const res = await POST(
      new Request("http://localhost/api/email/webhook/resend", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Basic ${Buffer.from("webhook:wh-secret").toString("base64")}`,
          "x-forwarded-for": nextIp(),
        },
        body: deliveredPayload,
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.handled).toBe(1);
  });

  it("401s requests with neither signature headers nor valid legacy auth", async () => {
    const res = await POST(
      new Request("http://localhost/api/email/webhook/resend", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": nextIp() },
        body: deliveredPayload,
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });
});
