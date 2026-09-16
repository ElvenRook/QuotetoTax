import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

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
    attachment: {
      findMany: vi.fn().mockResolvedValue([]),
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

import { handleEmailWebhook } from "@/server/email";

describe("Email webhook idempotency", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("V4: updated flag for audit dedup", () => {
    it("returns updated: false for terminal state (BOUNCED)", async () => {
      const { db } = await import("@/server/db");
      vi.mocked(db.emailRecord.findFirst).mockResolvedValue({
        id: "rec-1",
        status: "BOUNCED",
      } as never);

      const result = await handleEmailWebhook({
        secret: "wh-secret",
        messageId: "m-1",
        status: "DELIVERED",
      });

      expect(result.updated).toBe(false);
      expect(result.status).toBe("BOUNCED");
      expect(db.emailRecord.update).not.toHaveBeenCalled();
    });

    it("returns updated: false for duplicate OPENED", async () => {
      const { db } = await import("@/server/db");
      vi.mocked(db.emailRecord.findFirst).mockResolvedValue({
        id: "rec-1",
        status: "OPENED",
      } as never);

      const result = await handleEmailWebhook({
        secret: "wh-secret",
        messageId: "m-1",
        status: "OPENED",
      });

      expect(result.updated).toBe(false);
      expect(result.status).toBe("OPENED");
      expect(db.emailRecord.update).not.toHaveBeenCalled();
    });

    it("returns updated: false for duplicate DELIVERED", async () => {
      const { db } = await import("@/server/db");
      vi.mocked(db.emailRecord.findFirst).mockResolvedValue({
        id: "rec-1",
        status: "DELIVERED",
      } as never);

      const result = await handleEmailWebhook({
        secret: "wh-secret",
        messageId: "m-1",
        status: "DELIVERED",
      });

      expect(result.updated).toBe(false);
      expect(result.status).toBe("DELIVERED");
      expect(db.emailRecord.update).not.toHaveBeenCalled();
    });

    it("returns updated: false when OPENED after already OPENED", async () => {
      const { db } = await import("@/server/db");
      vi.mocked(db.emailRecord.findFirst).mockResolvedValue({
        id: "rec-1",
        status: "OPENED",
      } as never);

      const result = await handleEmailWebhook({
        secret: "wh-secret",
        messageId: "m-1",
        status: "OPENED",
      });

      expect(result.updated).toBe(false);
    });

    it("returns updated: true for actual status transition", async () => {
      const { db } = await import("@/server/db");
      vi.mocked(db.emailRecord.findFirst).mockResolvedValue({
        id: "rec-1",
        status: "SENT",
      } as never);
      vi.mocked(db.emailRecord.update).mockResolvedValue({
        id: "rec-1",
        status: "DELIVERED",
        deliveredAt: new Date(),
      } as never);

      const result = await handleEmailWebhook({
        secret: "wh-secret",
        messageId: "m-1",
        status: "DELIVERED",
      });

      expect(result.updated).toBe(true);
      expect(result.status).toBe("DELIVERED");
      expect(db.emailRecord.update).toHaveBeenCalledOnce();
    });
  });

  describe("V5: unique constraint on providerMessageId + provider", () => {
    it("looks up record by providerMessageId + provider", async () => {
      const { db } = await import("@/server/db");
      vi.mocked(db.emailRecord.findFirst).mockResolvedValue({
        id: "rec-1",
        status: "SENT",
      } as never);

      const result = await handleEmailWebhook({
        secret: "wh-secret",
        messageId: "m-duplicate",
        status: "DELIVERED",
        provider: "resend",
      });

      // findFirst should have been called with the provider filter
      expect(db.emailRecord.findFirst).toHaveBeenCalledWith({
        where: {
          providerMessageId: "m-duplicate",
          provider: "resend",
        },
      });
      expect(result.id).toBe("rec-1");
    });
  });
});
