import { describe, expect, it, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// §13 WH-02 — Stripe webhook route: signature is the only gate, tenant comes
// from the signed event, and no query parameter is ever read.

const constructEventMock = vi.hoisted(() => vi.fn());

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
    businessSettings: { findFirst: vi.fn() },
    auditEvent: { create: vi.fn() },
    invoicePayment: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    invoice: { findFirst: vi.fn(), update: vi.fn() },
    business: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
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
  env: {
    stripeWebhookSecret: "whsec_test",
    webhookSecret: "wh-secret",
    cronSecret: "cron-secret",
    appUrl: "http://localhost:3000",
    storageDir: "./data/attachments",
  },
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

vi.mock("stripe", () => ({
  default: { webhooks: { constructEvent: constructEventMock } },
}));

vi.mock("@/server/webhooks", () => ({ dispatchWebhookEvent: vi.fn() }));

import { POST } from "@/app/api/stripe/webhook/route";

function makeReq(url = "http://localhost/api/stripe/webhook", withSignature = true): NextRequest {
  const headers: Record<string, string> = {};
  if (withSignature) headers["stripe-signature"] = "t=1,v1=deadbeef";
  return new Request(url, { method: "POST", headers, body: "{}" }) as unknown as NextRequest;
}

describe("POST /api/stripe/webhook — §13", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    constructEventMock.mockReset();
    dbMock.processedWebhookEvent.__reset();
  });

  it("400s when the stripe-signature header is missing, without verifying anything", async () => {
    const res = await POST(makeReq("http://localhost/api/stripe/webhook", false));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("stripe-signature");
    expect(constructEventMock).not.toHaveBeenCalled();
    expect(dbMock.businessSettings.findFirst).not.toHaveBeenCalled();
  });

  it("401s when signature verification fails (fail-closed)", async () => {
    constructEventMock.mockImplementation(() => {
      throw new Error("Unable to extract timestamp and signatures");
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(401);
    expect(dbMock.businessSettings.findFirst).not.toHaveBeenCalled();
  });

  it("ignores a caller-supplied ?businessId and resolves the tenant from the signed event", async () => {
    const eventObj = {
      id: "evt_route_wh02",
      type: "invoice.payment_succeeded",
      account: "acct_123",
      data: { object: { metadata: {} as Record<string, unknown> } },
    };
    constructEventMock.mockReturnValue(eventObj);
    dbMock.businessSettings.findFirst.mockResolvedValue({ businessId: "biz-resolved" });

    const res = await POST(makeReq("http://localhost/api/stripe/webhook?businessId=biz-attacker"));

    expect(res.status).toBe(200);
    const body = await res.json();
    // Signed tenant wins; the query param is never consulted (pre-fix this
    // path skipped findBusinessFromEvent entirely).
    expect(dbMock.businessSettings.findFirst).toHaveBeenCalledWith({
      where: { stripeAccountId: "acct_123" },
      select: { businessId: true },
    });
    expect(eventObj.data.object.metadata.businessId).toBe("biz-resolved");
    expect(body.data.handled).toBe(false);
    expect(body.data.message).toContain("Unhandled event type");
  });

  it("returns 200 handled:false for a Connect event with no matching business (no retry storm)", async () => {
    constructEventMock.mockReturnValue({
      id: "evt_route_nobiz",
      type: "account.updated",
      account: "acct_unknown",
      data: { object: { metadata: {} } },
    });
    dbMock.businessSettings.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.handled).toBe(false);
    expect(body.data.message).toContain("No business found");
  });
});
