import { describe, expect, it, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// §13 WH-04 — outbound webhook signing-secret rotation.

const dbMock = vi.hoisted(() => ({
  webhookSubscription: { findFirst: vi.fn(), update: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/lib/env", () => ({
  env: { appUrl: "http://localhost:3000", webhookSecret: "wh-secret" },
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));
vi.mock("@/lib/log", () => ({ log: vi.fn() }));

const orgMocks = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  authorizeOrg: vi.fn(),
  writeAudit: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/server/org", () => ({ requireOrg: orgMocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: orgMocks.authorizeOrg }));
vi.mock("@/server/audit", () => ({ writeAudit: orgMocks.writeAudit }));

import { rotateWebhookSecret } from "@/server/webhooks";
import { POST } from "@/app/api/webhooks/[id]/rotate/route";

const orgCtx = {
  session: { user: { id: "u1" } },
  orgId: "org-1",
  role: "OWNER",
  memberId: "m1",
  businessId: "biz-1",
  business: {},
  customPermissions: [],
  activeTeamId: null,
  uaChanged: false,
};

describe("rotateWebhookSecret (WH-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orgMocks.writeAudit.mockResolvedValue(undefined);
  });

  it("generates a fresh 64-hex secret and persists it", async () => {
    dbMock.webhookSubscription.findFirst.mockResolvedValue({
      id: "hook-1",
      businessId: "biz-1",
      secret: "old-secret",
    });
    dbMock.webhookSubscription.update.mockResolvedValue({ id: "hook-1" });

    const secret = await rotateWebhookSecret("biz-1", "hook-1");

    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(secret).not.toBe("old-secret");
    expect(dbMock.webhookSubscription.update).toHaveBeenCalledWith({
      where: { id: "hook-1" },
      data: { secret },
    });
  });

  it("404s when the subscription does not belong to the business", async () => {
    dbMock.webhookSubscription.findFirst.mockResolvedValue(null);

    await expect(rotateWebhookSecret("biz-other", "hook-1")).rejects.toThrow(
      "Webhook subscription not found",
    );
    expect(dbMock.webhookSubscription.update).not.toHaveBeenCalled();
  });
});

describe("POST /api/webhooks/[id]/rotate (WH-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orgMocks.requireOrg.mockResolvedValue(orgCtx);
    orgMocks.authorizeOrg.mockReturnValue(undefined);
    orgMocks.writeAudit.mockResolvedValue(undefined);
    dbMock.webhookSubscription.findFirst.mockResolvedValue({
      id: "hook-1",
      businessId: "biz-1",
      secret: "old-secret",
    });
    dbMock.webhookSubscription.update.mockResolvedValue({ id: "hook-1" });
  });

  it("requires settings:update, rotates, audits and returns the new secret once", async () => {
    const req = new Request("http://localhost/api/webhooks/hook-1/rotate", {
      method: "POST",
    }) as unknown as NextRequest;

    const res = await POST(req, { params: Promise.resolve({ id: "hook-1" }) });

    expect(res.status).toBe(200);
    expect(orgMocks.authorizeOrg).toHaveBeenCalledWith(orgCtx, "settings:update");
    const body = await res.json();
    expect(body.data.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(body.data.secret).not.toBe("old-secret");
    expect(orgMocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "webhook.secret_rotated",
        businessId: "biz-1",
        metadata: { entity: "WebhookSubscription", entityId: "hook-1" },
      }),
    );
    expect(dbMock.webhookSubscription.update).toHaveBeenCalledOnce();
  });
});
