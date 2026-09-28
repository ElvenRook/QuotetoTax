import { describe, expect, it, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// §13 — inbound webhook authentication: Resend route (Bearer/Basic) and the
// shared handleEmailWebhook secret gate (fail-closed, constant-time, before
// any DB lookup).

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    emailRecord: { findFirst: vi.fn(), update: vi.fn() },
    // F-4: stateful stand-in for the ProcessedWebhookEvent table (claim/release)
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

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

vi.mock("@/lib/log", () => ({ log: vi.fn() }));
vi.mock("@/server/audit", () => ({ writeAudit: vi.fn().mockResolvedValue(undefined) }));

import { env } from "@/lib/env";
import { POST } from "@/app/api/email/webhook/resend/route";
import { handleEmailWebhook } from "@/server/email-webhook";

const deliveredEvent = {
  type: "email.delivered",
  data: { email_id: "msg-1" },
};

function makeReq(auth?: { kind: "Bearer" | "Basic"; value: string }, body: unknown = deliveredEvent): NextRequest {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth) headers["authorization"] = `${auth.kind} ${auth.value}`;
  return new Request("http://localhost/api/email/webhook/resend", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

const basicCreds = Buffer.from("webhook:wh-secret").toString("base64");

describe("POST /api/email/webhook/resend — §13", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (env as { webhookSecret?: string }).webhookSecret = "wh-secret";
    dbMock.processedWebhookEvent.__reset();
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
  });

  it("401s when no Authorization header is present", async () => {
    const res = await POST(makeReq(undefined));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("401s on a wrong Bearer token, before any lookup", async () => {
    const res = await POST(makeReq({ kind: "Bearer", value: "wrong" }));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("401s fail-closed when WEBHOOK_SECRET is not configured", async () => {
    (env as { webhookSecret?: string }).webhookSecret = "";
    const res = await POST(makeReq({ kind: "Bearer", value: "" }));
    expect(res.status).toBe(401);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("accepts the documented Resend Basic-auth credentials", async () => {
    const res = await POST(makeReq({ kind: "Basic", value: basicCreds }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.handled).toBe(1);
    expect(dbMock.emailRecord.update).toHaveBeenCalledOnce();
  });

  it("accepts a valid Bearer token and skips untracked event types", async () => {
    const res = await POST(
      makeReq({ kind: "Bearer", value: "wh-secret" }, { type: "email.sent", data: { email_id: "msg-1" } }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.handled).toBe(0);
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid payload instead of silently accepting it (F-5)", async () => {
    const res = await POST(makeReq({ kind: "Bearer", value: "wh-secret" }, { nope: true }));
    expect(res.status).toBe(400);
    expect((await res.json()).ok).toBe(false);
  });
});

describe("handleEmailWebhook secret gate — §13", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (env as { webhookSecret?: string }).webhookSecret = "wh-secret";
  });

  it("rejects a wrong secret with 401 before touching the DB", async () => {
    await expect(
      handleEmailWebhook({ secret: "not-the-secret", messageId: "m", status: "DELIVERED" }),
    ).rejects.toThrow("Unauthorized");
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });

  it("fails closed with 401 when WEBHOOK_SECRET is unset", async () => {
    (env as { webhookSecret?: string }).webhookSecret = "";
    await expect(
      handleEmailWebhook({ secret: "", messageId: "m", status: "DELIVERED" }),
    ).rejects.toThrow("Unauthorized");
    expect(dbMock.emailRecord.findFirst).not.toHaveBeenCalled();
  });
});
