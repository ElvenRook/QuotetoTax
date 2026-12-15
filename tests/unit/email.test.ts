import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "@/server/errors";

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  isInstallerManaged: () => false,
  assertEnvOk: () => {},
}));

vi.mock("@/server/db", () => ({
  db: {
    emailRecord: {
      create: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
    },
    attachment: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    // No stored per-business account in these unit tests: the senders fall
    // back to the (unconfigured) instance transport.
    businessEmailConfig: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}));

vi.mock("@/server/quotations", () => ({
  getQuoteForOwner: vi.fn(),
}));

vi.mock("@/server/business-id", () => ({
  requireBusinessId: vi.fn().mockResolvedValue("biz-1"),
}));

vi.mock("@/server/pdf", () => ({
  renderQuotePdf: vi.fn(),
}));

import { sendQuoteEmail, handleEmailWebhook } from "@/server/email";

describe("Email service — config gate", () => {
  it("throws 503 when SMTP is not configured", async () => {
    await expect(sendQuoteEmail("user-1", "biz-1", "q-1", {})).rejects.toMatchObject({ status: 503 });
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

  it("no-ops on a duplicate DELIVERED webhook (idempotent)", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValue({ id: "rec-1", status: "DELIVERED" } as never);

    const result = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "DELIVERED" });
    expect(db.emailRecord.update).not.toHaveBeenCalled();
    expect(result.status).toBe("DELIVERED");
  });

  it("no-ops on OPENED after DELIVERED, then records the first OPENED", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValue({ id: "rec-1", status: "DELIVERED" } as never);
    vi.mocked(db.emailRecord.update).mockResolvedValue({ id: "rec-1", status: "OPENED", openedAt: new Date() } as never);

    const result = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "OPENED" });
    expect(db.emailRecord.update).toHaveBeenCalledOnce();
    const [arg] = vi.mocked(db.emailRecord.update).mock.calls[0] as [{ where: unknown; data: { status: string; openedAt: Date } }];
    expect(arg.data.status).toBe("OPENED");
    expect(arg.data.openedAt).toBeInstanceOf(Date);
    expect(result.status).toBe("OPENED");
  });

  it("never regresses an already-OPENED record", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValue({ id: "rec-1", status: "OPENED" } as never);

    const result = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "DELIVERED" });
    expect(db.emailRecord.update).not.toHaveBeenCalled();
    expect(result.status).toBe("OPENED");
  });

  it("treats BOUNCED and FAILED as terminal — nothing updates afterwards", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValue({ id: "rec-1", status: "BOUNCED" } as never);

    const result = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "DELIVERED" });
    expect(db.emailRecord.update).not.toHaveBeenCalled();
    expect(result.status).toBe("BOUNCED");
  });

  it("records BOUNCED with the provider error, then refuses further transitions", async () => {
    const { db } = await import("@/server/db");
    vi.mocked(db.emailRecord.findFirst).mockResolvedValueOnce({ id: "rec-1" } as never);
    vi.mocked(db.emailRecord.update).mockResolvedValue({ id: "rec-1", status: "BOUNCED", error: "550 invalid" } as never);

    const first = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "BOUNCED", error: "550 invalid mailbox" });
    expect(db.emailRecord.update).toHaveBeenCalledOnce();
    const [arg] = vi.mocked(db.emailRecord.update).mock.calls[0] as [{ where: unknown; data: { status: string; error: string } }];
    expect(arg.data.status).toBe("BOUNCED");
    expect(arg.data.error).toBe("550 invalid mailbox");
    expect(first.status).toBe("BOUNCED");

    // The same record is now terminal: an OPENED webhook must not revive it.
    vi.mocked(db.emailRecord.findFirst).mockResolvedValueOnce({ id: "rec-1", status: "BOUNCED", error: "550 invalid mailbox" } as never);
    const later = await handleEmailWebhook({ secret: "wh-secret", messageId: "m-1", status: "OPENED" });
    expect(db.emailRecord.update).toHaveBeenCalledOnce();
    expect(later.status).toBe("BOUNCED");
  });
});
