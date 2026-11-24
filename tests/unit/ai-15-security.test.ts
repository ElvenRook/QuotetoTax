/**
 * §15 AI / LLM security regression guards.
 *
 * AI-01 privacy mode on receipt OCR, AI-02 per-tenant daily AI quota,
 * AI-03 vision calls recorded on AiGeneration, AI-05 prompt retention purge,
 * AI-06 untrusted OCR output bounds.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  aiGenerationCount: vi.fn(),
  aiGenerationUpdateMany: vi.fn(),
  aiGenerationCreate: vi.fn(),
  receiptFindFirst: vi.fn(),
  receiptUpdate: vi.fn(),
  businessSettingsFindUnique: vi.fn(),
  writeAudit: vi.fn(),
  runReceiptOcr: vi.fn(),
  chatCompletion: vi.fn(),
  isAiConfigured: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    aiGeneration: {
      count: mocks.aiGenerationCount,
      updateMany: mocks.aiGenerationUpdateMany,
      create: mocks.aiGenerationCreate,
    },
    receipt: { findFirst: mocks.receiptFindFirst, update: mocks.receiptUpdate },
    businessSettings: { findUnique: mocks.businessSettingsFindUnique },
  },
}));

vi.mock("@/server/audit", () => ({ writeAudit: mocks.writeAudit }));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, isAiConfigured: mocks.isAiConfigured };
});

vi.mock("@/server/ai/provider", () => ({ chatCompletion: mocks.chatCompletion }));

vi.mock("@/server/ai/receipt-ocr", () => ({ runReceiptOcr: mocks.runReceiptOcr }));

import { assertAiDailyQuota, purgeAiGenerationPrompts, aiPermissionForAction, OFFLINE_MODEL } from "@/server/ai/service";
import { processReceiptOcr } from "@/server/receipts";
import { aiReceiptOcrSchema } from "@/server/ai/schemas";
import { ApiError } from "@/server/errors";
import { can } from "@/server/rbac";
import { env } from "@/lib/env";

const receiptRow = {
  id: "rcp-1",
  businessId: "biz-1",
  expenseId: null,
  imagePath: "receipts/x.jpg",
  originalFilename: "x.jpg",
  mimeType: "image/jpeg",
  sizeBytes: 100,
  ocrStatus: "PENDING",
  ocrResultJson: null,
  ocrError: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.aiGenerationCount.mockResolvedValue(0);
  mocks.aiGenerationUpdateMany.mockResolvedValue({ count: 3 });
  mocks.aiGenerationCreate.mockResolvedValue(undefined);
  mocks.writeAudit.mockResolvedValue(undefined);
  mocks.runReceiptOcr.mockReset();
  mocks.chatCompletion.mockReset();
  mocks.isAiConfigured.mockReset().mockReturnValue(true);
  mocks.businessSettingsFindUnique.mockResolvedValue({ aiPrivacyMode: false });
  mocks.receiptFindFirst.mockResolvedValue({ ...receiptRow });
  mocks.receiptUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    ...receiptRow,
    ...data,
  }));
});

// ---------------------------------------------------------------------------
// AI-04 — permission follows the AI action
// ---------------------------------------------------------------------------

describe("AI-04 action permissions", () => {
  it("maps invoice-flavoured actions to invoice:read and the rest to quotation:create", () => {
    expect(aiPermissionForAction("draftChaser")).toBe("invoice:read");
    expect(aiPermissionForAction("draftInvoice")).toBe("invoice:read");
    expect(aiPermissionForAction("summarizeReceivables")).toBe("invoice:read");
    expect(aiPermissionForAction("generateQuote")).toBe("quotation:create");
    expect(aiPermissionForAction("suggestLineItems")).toBe("quotation:create");
    expect(aiPermissionForAction("draftSpec")).toBe("quotation:create");
  });

  it("locks out no existing role — every mapped permission is held by owner, admin and member", () => {
    const actions = [
      "draftChaser", "draftInvoice", "summarizeReceivables",
      "generateQuote", "suggestLineItems", "improveDescription",
      "draftScope", "draftSchedule", "draftMethodStatement",
      "draftRiskAssessment", "draftSpec",
    ] as const;
    for (const action of actions) {
      const perm = aiPermissionForAction(action);
      expect(can("member", perm), `member must hold ${perm}`).toBe(true);
      expect(can("admin", perm), `admin must hold ${perm}`).toBe(true);
      expect(can("owner", perm), `owner must hold ${perm}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// AI-02 — per-tenant daily AI budget
// ---------------------------------------------------------------------------

describe("AI-02 daily AI quota", () => {
  it("counts only provider-backed rows for both scopes (offline generations are free)", async () => {
    await assertAiDailyQuota("biz-1", { userId: "u1", ip: "1.2.3.4" });

    expect(mocks.aiGenerationCount).toHaveBeenCalledTimes(2);
    const businessWhere = mocks.aiGenerationCount.mock.calls[0][0].where;
    expect(businessWhere.businessId).toBe("biz-1");
    expect(businessWhere).not.toHaveProperty("userId");
    expect(businessWhere.createdAt.gte).toBeInstanceOf(Date);
    expect(businessWhere.OR).toEqual([
      { model: { not: OFFLINE_MODEL } },
      { errorCode: "fallback_offline" },
    ]);

    const userWhere = mocks.aiGenerationCount.mock.calls[1][0].where;
    expect(userWhere.userId).toBe("u1");
    expect(userWhere).not.toHaveProperty("businessId");
    expect(userWhere.createdAt.gte).toBeInstanceOf(Date);
    expect(userWhere.OR).toEqual(businessWhere.OR);
  });

  it("allows the call while both scopes are under their limits, and skips the user query without a userId", async () => {
    mocks.aiGenerationCount.mockResolvedValue(env.aiDailyLimit - 1);
    await expect(assertAiDailyQuota("biz-1")).resolves.toBeUndefined();
    expect(mocks.aiGenerationCount).toHaveBeenCalledTimes(1);
    expect(mocks.writeAudit).not.toHaveBeenCalled();
  });

  it("rejects with 429 and audits ai.quota_exceeded at/over the business limit", async () => {
    mocks.aiGenerationCount.mockResolvedValue(env.aiDailyLimit);

    const err = await assertAiDailyQuota("biz-1", { userId: "u1", ip: "9.9.9.9" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
    expect((err as ApiError).message).toContain("Daily AI limit reached");
    expect((err as ApiError).message).not.toContain("for this user");
    // Business quota trips first, so the per-user count is never needed.
    expect(mocks.aiGenerationCount).toHaveBeenCalledTimes(1);
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ai.quota_exceeded",
        businessId: "biz-1",
        userId: "u1",
        ip: "9.9.9.9",
        metadata: expect.objectContaining({ scope: "business", used: env.aiDailyLimit, limit: env.aiDailyLimit }),
      }),
    );
  });

  it("rejects with 429 even when the business is under budget but the user is at their limit", async () => {
    mocks.aiGenerationCount
      .mockResolvedValueOnce(env.aiDailyLimit - 1) // business under budget
      .mockResolvedValueOnce(env.aiUserDailyLimit); // user at limit

    const err = await assertAiDailyQuota("biz-1", { userId: "u2", ip: "8.8.8.8" }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
    expect((err as ApiError).message).toContain("Daily AI limit reached for this user");
    expect(mocks.aiGenerationCount).toHaveBeenCalledTimes(2);
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ai.quota_exceeded",
        businessId: "biz-1",
        userId: "u2",
        ip: "8.8.8.8",
        metadata: expect.objectContaining({
          scope: "user",
          used: env.aiUserDailyLimit,
          limit: env.aiUserDailyLimit,
        }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// AI-05 — AI prompt/output retention
// ---------------------------------------------------------------------------

describe("AI-05 prompt purge", () => {
  it("dry-run counts stale rows without writing", async () => {
    mocks.aiGenerationCount.mockResolvedValue(7);

    const res = await purgeAiGenerationPrompts(365, { dryRun: true });

    expect(res.rows).toBe(7);
    expect(mocks.aiGenerationCount).toHaveBeenCalledTimes(1);
    expect(mocks.aiGenerationUpdateMany).not.toHaveBeenCalled();
  });

  it("blanks prompt/rawResponse/validated on stale rows, keeping the audit columns", async () => {
    const res = await purgeAiGenerationPrompts(365);

    expect(res.rows).toBe(3);
    expect(mocks.aiGenerationUpdateMany).toHaveBeenCalledTimes(1);
    const call = mocks.aiGenerationUpdateMany.mock.calls[0][0];
    expect(call.where.createdAt.lt).toBeInstanceOf(Date);
    expect(call.where.prompt).toEqual({ not: "" });
    expect(call.data).toEqual({ prompt: "", rawResponse: null, validated: null });
    expect(call.data).not.toHaveProperty("type");
    expect(call.data).not.toHaveProperty("status");
  });
});

// ---------------------------------------------------------------------------
// AI-01 — privacy mode keeps receipt images on the machine
// ---------------------------------------------------------------------------

describe("AI-01 receipt OCR privacy mode", () => {
  it("returns a local stub without importing/calling the vision OCR module", async () => {
    mocks.businessSettingsFindUnique.mockResolvedValue({ aiPrivacyMode: true });

    const dto = await processReceiptOcr("biz-1", "rcp-1", { userId: "u1" });

    expect(dto.ocrStatus).toBe("COMPLETE");
    expect(mocks.runReceiptOcr).not.toHaveBeenCalled();
    expect(mocks.aiGenerationCreate).not.toHaveBeenCalled();
    expect(String(mocks.receiptUpdate.mock.calls[0][0].data.ocrResultJson)).toContain("Privacy mode");
  });

  it("rejects with 429 over the daily budget BEFORE flipping the receipt out of PENDING", async () => {
    mocks.businessSettingsFindUnique.mockResolvedValue({ aiPrivacyMode: false });
    mocks.isAiConfigured.mockReturnValue(true);
    mocks.aiGenerationCount.mockResolvedValue(env.aiDailyLimit); // at the limit

    const err = await processReceiptOcr("biz-1", "rcp-1", { userId: "u1" }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
    expect(mocks.receiptUpdate).not.toHaveBeenCalled(); // still PENDING, retryable
    expect(mocks.runReceiptOcr).not.toHaveBeenCalled();
  });

  it("records provider OCR attempts on AiGeneration (success + failure)", async () => {
    mocks.businessSettingsFindUnique.mockResolvedValue({ aiPrivacyMode: false });
    mocks.isAiConfigured.mockReturnValue(true);
    mocks.runReceiptOcr.mockResolvedValue({ vendorName: "Acme", totalPence: 1250 });
    // Both quota checks must pass: business under its cap, user under theirs.
    mocks.aiGenerationCount
      .mockResolvedValueOnce(env.aiDailyLimit - 1)
      .mockResolvedValueOnce(env.aiUserDailyLimit - 1);

    const dto = await processReceiptOcr("biz-1", "rcp-1", { userId: "u1" });
    expect(dto.ocrStatus).toBe("COMPLETE");
    expect(mocks.aiGenerationCreate).toHaveBeenCalledTimes(1);
    const created = mocks.aiGenerationCreate.mock.calls[0][0].data;
    expect(created).toEqual(
      expect.objectContaining({
        businessId: "biz-1",
        userId: "u1",
        type: "RECEIPT_OCR",
        status: "SUCCESS",
        prompt: expect.stringContaining("receipt-ocr"),
      }),
    );
    // The prompt descriptor must never carry image bytes.
    expect(created.prompt.length).toBeLessThan(500);

    mocks.runReceiptOcr.mockRejectedValue(new Error("provider down"));
    mocks.aiGenerationCount
      .mockResolvedValueOnce(env.aiDailyLimit - 1)
      .mockResolvedValueOnce(env.aiUserDailyLimit - 1);
    const failed = await processReceiptOcr("biz-1", "rcp-1", { userId: "u1" });
    expect(failed.ocrStatus).toBe("FAILED");
    expect(mocks.aiGenerationCreate).toHaveBeenCalledTimes(2);
    expect(mocks.aiGenerationCreate.mock.calls[1][0].data).toEqual(
      expect.objectContaining({ type: "RECEIPT_OCR", status: "MODEL_ERROR", errorCode: "ocr_failed" }),
    );
  });
});

// ---------------------------------------------------------------------------
// AI-06 — OCR model output is untrusted input
// ---------------------------------------------------------------------------

describe("AI-06 receipt OCR output bounds", () => {
  it("rejects absurd or negative model-supplied amounts", () => {
    expect(aiReceiptOcrSchema.safeParse({ totalPence: 100_000_001 }).success).toBe(false);
    expect(aiReceiptOcrSchema.safeParse({ vatPence: 1e12 }).success).toBe(false);
    expect(aiReceiptOcrSchema.safeParse({ totalPence: -1 }).success).toBe(false);
    expect(aiReceiptOcrSchema.safeParse({ totalPence: 1.5 }).success).toBe(false);
    expect(
      aiReceiptOcrSchema.safeParse({ items: [{ description: "x", amountPence: 99_999_999_999 }] }).success,
    ).toBe(false);
  });

  it("accepts realistic extractions", () => {
    const ok = aiReceiptOcrSchema.safeParse({
      vendorName: "Screwfix",
      date: "2026-09-25",
      totalPence: 12_500,
      vatPence: 2_083,
      items: [{ description: "Cable 2.5mm", amountPence: 12_500 }],
      rawText: "TOTAL £125.00",
    });
    expect(ok.success).toBe(true);
  });
});
