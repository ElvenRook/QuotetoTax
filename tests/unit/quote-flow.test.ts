import { describe, expect, it, vi, beforeEach } from "vitest";

const { mockTx } = vi.hoisted(() => ({
  mockTx: {
    quotation: {
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      groupBy: vi.fn(),
      aggregate: vi.fn(),
      findMany: vi.fn(),
    },
    quotationLineItem: {
      count: vi.fn(),
    },
    client: { findFirst: vi.fn() },
    business: { findUnique: vi.fn() },
  },
}));

vi.mock("@/server/db", () => ({
  db: {
    $transaction: vi.fn((fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
    quotation: mockTx.quotation,
  },
}));

vi.mock("@/server/businesses", () => ({
  getBusinessWithSettings: vi.fn().mockResolvedValue({
    id: "biz-1",
    settings: { quoteNumberFormat: "QT-{SEQ:5}-{YYYY}", vatRateBp: 2000 },
  }),
}));

vi.mock("@/lib/env", () => ({
  env: { appUrl: "http://localhost:3000", authSecret: "test", aiApiKey: "", aiBaseUrl: "", aiModel: "", emailUser: "", emailPass: "" },
  assertEnvOk: () => undefined,
  hasMissingSecrets: () => [],
  isAiConfigured: () => false,
  isEmailConfigured: () => false,
}));

vi.mock("@/lib/calc/numbering", () => ({
  renderQuoteNumber: vi.fn((fmt: string, seq: number) => `QT-${String(seq).padStart(5, "0")}-2026`),
}));

import { ApiError } from "@/server/errors";
import { setQuoteStatus } from "@/server/quotations";

describe("setQuoteStatus — lifecycle rules", () => {
  beforeEach(() => vi.clearAllMocks());

  const baseQuote = {
    id: "q-1",
    businessId: "biz-1",
    clientId: null,
    quoteNumber: "QT-00001-2026",
    status: "DRAFT",
    title: "Test",
    description: "",
    siteAddressLine1: null,
    siteAddressLine2: null,
    siteCity: null,
    sitePostcode: null,
    siteContact: null,
    startDate: null,
    completionDate: null,
    numWorkers: null,
    estimatedManHours: null,
    workingHours: null,
    scheduleNotes: null,
    currency: "GBP",
    vatRateBp: 2000,
    labourMarkupBp: 0,
    materialMarkupBp: 0,
    overheadPctBp: 0,
    profitPctBp: 0,
    contingencyPctBp: 0,
    discountType: "PERCENT",
    discountValueBp: 0,
    paymentTerms: "",
    validityDays: 30,
    validUntil: null,
    summary: null,
    scopeOfWork: null,
    scheduleJson: null,
    methodStatement: null,
    riskAssessmentJson: null,
    assumptionsJson: null,
    exclusionsJson: null,
    aiWarningsJson: null,
    labourSubtotalPence: 0n,
    materialSubtotalPence: 0n,
    equipmentSubtotalPence: 0n,
    subcontractorSubtotalPence: 0n,
    travelSubtotalPence: 0n,
    disposalSubtotalPence: 0n,
    otherSubtotalPence: 0n,
    markupTotalPence: 0n,
    overheadPence: 0n,
    contingencyPence: 0n,
    discountPence: 0n,
    netSubtotalPence: 0n,
    vatAmountPence: 0n,
    grandTotalPence: 0n,
    estimatedProfitPence: 0n,
    estimateProfitMarginBp: 0,
    isComputed: false,
    revision: 1,
    issuedAt: null,
    sentAt: null,
    acceptedAt: null,
    rejectedAt: null,
    expiredAt: null,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    updatedByUserId: null,
    client: null,
    lineItems: [],
  };

  it("rejects a status change on an archived quotation", async () => {
    mockTx.quotation.findFirst.mockResolvedValue({ ...baseQuote, status: "ARCHIVED" });
    await expect(setQuoteStatus("u-1", "q-1", "SENT")).rejects.toMatchObject({ status: 409 });
  });

  it("does not allow restoring an archived quotation to draft (archive lock)", async () => {
    mockTx.quotation.findFirst.mockResolvedValue({ ...baseQuote, status: "ARCHIVED" });
    await expect(setQuoteStatus("u-1", "q-1", "DRAFT")).rejects.toMatchObject({ status: 409 });
    expect(mockTx.quotation.update).not.toHaveBeenCalled();
  });

  it("blocks SENT while an AI-suggested item is unconfirmed", async () => {
    mockTx.quotation.findFirst.mockResolvedValue(baseQuote);
    mockTx.quotationLineItem.count.mockResolvedValue(1);
    await expect(setQuoteStatus("u-1", "q-1", "SENT")).rejects.toMatchObject({ status: 409 });
    expect(mockTx.quotation.update).not.toHaveBeenCalled();
  });

  it("allows SENT once every AI item is confirmed", async () => {
    mockTx.quotation.findFirst.mockResolvedValue(baseQuote);
    mockTx.quotationLineItem.count.mockResolvedValue(0);
    mockTx.quotation.update.mockResolvedValue({ ...baseQuote, status: "SENT", sentAt: new Date(), issuedAt: new Date() });
    const quote = await setQuoteStatus("u-1", "q-1", "SENT");
    expect(quote.status).toBe("SENT");
    const [args] = mockTx.quotation.update.mock.calls[0];
    expect(args.data.status).toBe("SENT");
    expect(args.data.sentAt).toBeInstanceOf(Date);
    expect(args.data.validUntil).toBeInstanceOf(Date);
    const days = Math.round((args.data.validUntil.getTime() - args.data.sentAt.getTime()) / 86_400_000);
    expect(days).toBe(30);
  });

  it("records acceptedAt when accepted", async () => {
    // Must go through SENT first: DRAFT -> SENT -> ACCEPTED
    const sentQuote = { ...baseQuote, status: "SENT", sentAt: new Date(), issuedAt: new Date() };
    mockTx.quotation.findFirst.mockResolvedValueOnce(baseQuote);
    mockTx.quotationLineItem.count.mockResolvedValue(0);
    mockTx.quotation.update.mockResolvedValueOnce(sentQuote);
    await setQuoteStatus("u-1", "q-1", "SENT");

    const acceptedQuote = { ...sentQuote, status: "ACCEPTED", acceptedAt: new Date() };
    mockTx.quotation.findFirst.mockResolvedValueOnce(sentQuote);
    mockTx.quotation.update.mockResolvedValueOnce(acceptedQuote);
    const quote = await setQuoteStatus("u-1", "q-1", "ACCEPTED");
    expect(quote.status).toBe("ACCEPTED");
    const [args] = mockTx.quotation.update.mock.calls[1];
    expect(args.data.acceptedAt).toBeInstanceOf(Date);
  });

  it("throws 404 for a quotation outside the tenant", async () => {
    mockTx.quotation.findFirst.mockResolvedValue(null);
    await expect(setQuoteStatus("u-1", "missing", "SENT")).rejects.toMatchObject({ status: 404 });
  });
});

describe("quote-flow error contract", () => {
  it("ApiError carries a status code", () => {
    const e = new ApiError("boom", 409);
    expect(e.status).toBe(409);
    expect(e.message).toBe("boom");
  });
});
