import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "@/server/errors";

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

vi.mock("@/server/db", () => ({
  db: {
    emailRecord: {
      create: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/server/quotations", () => ({
  getQuoteForOwner: vi.fn(),
  tenantId: vi.fn().mockResolvedValue("biz-1"),
}));

vi.mock("@/server/pdf", () => ({
  renderQuotePdf: vi.fn(),
}));

import { sendQuoteEmail, handleEmailWebhook } from "@/server/email";

describe("Email service — config gate", () => {
  it("throws 503 when SMTP is not configured", async () => {
    await expect(sendQuoteEmail("user-1", "q-1", {})).rejects.toMatchObject({ status: 503 });
  });
});

describe("Email service — webhook status updates", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a request with a mismatched secret", async () => {
    await expect(
      handleEmailWebhook({ secret: "wrong", messageId: "m-1", status: "DELIVERED" }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("rejects an unsupported status", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValue({ id: "rec-1" } as never);
    await expect(
      handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "PENDING" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("records DELIVERED with a deliveredAt timestamp", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValue({ id: "rec-1" } as never);
    vi.mocked(db.emailRecord.update).mockResolvedValue({ id: "rec-1", status: "DELIVERED", deliveredAt: new Date() } as never);

    const result = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "DELIVERED" });
    expect(db.emailRecord.update).toHaveBeenCalledOnce();
    const [arg] = vi.mocked(db.emailRecord.update).mock.calls[0] as [{ where: unknown; data: { status: string; deliveredAt: Date } }];
    expect(arg.where).toEqual({ id: "rec-1" });
    expect(arg.data.status).toBe("DELIVERED");
    expect(arg.data.deliveredAt).toBeInstanceOf(Date);
    expect(result.status).toBe("DELIVERED");
  });
});
