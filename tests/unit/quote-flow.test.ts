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
      createMany: vi.fn(),
    },
    client: { findFirst: vi.fn() },
    business: { findUnique: vi.fn(), update: vi.fn() },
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
  resolveBusiness: vi.fn().mockResolvedValue({
    businessId: "biz-1",
    vatNumber: null,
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

vi.mock("@/lib/calc/quote", () => ({
  computeBreakdown: vi.fn(() => ({
    labourSubtotalPence: 0,
    materialSubtotalPence: 0,
    equipmentSubtotalPence: 0,
    subcontractorSubtotalPence: 0,
    travelSubtotalPence: 0,
    disposalSubtotalPence: 0,
    otherSubtotalPence: 0,
    markupTotalPence: 0,
    overheadPence: 0,
    contingencyPence: 0,
    discountPence: 0,
    netSubtotalPence: 0,
    vatAmountPence: 0,
    grandTotalPence: 0,
    profitPence: 0,
    estimateProfitMarginBp: 0,
  })),
}));

import { ApiError } from "@/server/errors";
import { setQuoteStatus, requoteQuote } from "@/server/quotations";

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

describe("setQuoteStatus — lifecycle rules", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a status change on an archived quotation", async () => {
    mockTx.quotation.findFirst.mockResolvedValue({ ...baseQuote, status: "ARCHIVED" });
    await expect(setQuoteStatus("u-1", "q-1", "SENT", "u-1")).rejects.toMatchObject({ status: 409 });
  });

  it("does not allow restoring an archived quotation to draft (archive lock)", async () => {
    mockTx.quotation.findFirst.mockResolvedValue({ ...baseQuote, status: "ARCHIVED" });
    await expect(setQuoteStatus("u-1", "q-1", "DRAFT", "u-1")).rejects.toMatchObject({ status: 409 });
    expect(mockTx.quotation.update).not.toHaveBeenCalled();
  });

  it("blocks SENT while an AI-suggested item is unconfirmed", async () => {
    mockTx.quotation.findFirst.mockResolvedValue(baseQuote);
    mockTx.quotationLineItem.count.mockResolvedValue(1);
    await expect(setQuoteStatus("u-1", "q-1", "SENT", "u-1")).rejects.toMatchObject({ status: 409 });
    expect(mockTx.quotation.update).not.toHaveBeenCalled();
  });

  it("allows SENT once every AI item is confirmed", async () => {
    mockTx.quotation.findFirst.mockResolvedValue(baseQuote);
    mockTx.quotationLineItem.count.mockResolvedValue(0);
    mockTx.quotation.update.mockResolvedValue({ ...baseQuote, status: "SENT", sentAt: new Date(), issuedAt: new Date() });
    const quote = await setQuoteStatus("u-1", "q-1", "SENT", "u-1");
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
    await setQuoteStatus("u-1", "q-1", "SENT", "u-1");

    const acceptedQuote = { ...sentQuote, status: "ACCEPTED", acceptedAt: new Date() };
    mockTx.quotation.findFirst.mockResolvedValueOnce(sentQuote);
    mockTx.quotation.update.mockResolvedValueOnce(acceptedQuote);
    const quote = await setQuoteStatus("u-1", "q-1", "ACCEPTED", "u-1");
    expect(quote.status).toBe("ACCEPTED");
    const [args] = mockTx.quotation.update.mock.calls[1];
    expect(args.data.acceptedAt).toBeInstanceOf(Date);
  });

  it("throws 404 for a quotation outside the tenant", async () => {
    mockTx.quotation.findFirst.mockResolvedValue(null);
    await expect(setQuoteStatus("u-1", "missing", "SENT", "u-1")).rejects.toMatchObject({ status: 404 });
  });
});

describe("quote-flow error contract", () => {
  it("ApiError carries a status code", () => {
    const e = new ApiError("boom", 409);
    expect(e.status).toBe(409);
    expect(e.message).toBe("boom");
  });
});

describe("requoteQuote", () => {
  beforeEach(() => vi.clearAllMocks());

  const rejectedQuote = {
    ...baseQuote,
    status: "REJECTED",
    title: "Old Roof Repair",
    sourceQuotationId: null,
    lineItems: [
      {
        id: "li-1",
        category: "LABOUR",
        description: "Roof labour",
        quantity: 1,
        unit: "day",
        unitCostPence: 20000n,
        labourHours: null,
        labourRatePencePerHour: null,
        markupBp: 0,
        sortOrder: 0,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        attributesJson: null,
      },
    ],
  };

  const createdQuote = {
    ...rejectedQuote,
    id: "q-new",
    quoteNumber: "QT-00006-2026",
    status: "DRAFT",
    title: "Re: Old Roof Repair",
    sourceQuotationId: "q-1",
    revision: 1,
    lineItems: [],
    client: null,
  };

  it("creates a new DRAFT linked to the rejected quote", async () => {
    mockTx.business.findUnique.mockResolvedValue({ id: "biz-1", quoteSeq: 5 });
    mockTx.business.update.mockResolvedValue({ id: "biz-1", quoteSeq: 6 });
    mockTx.quotation.findFirst
      .mockResolvedValueOnce(rejectedQuote)   // source lookup
      .mockResolvedValueOnce(createdQuote)    // after create (line 836)
      .mockResolvedValueOnce(createdQuote)    // applyTotals fresh (line 561)
      .mockResolvedValueOnce(createdQuote);   // applyTotals final (line 585)
    mockTx.quotation.create.mockResolvedValue(createdQuote);

    const result = await requoteQuote("u-1", "q-1");

    expect(result.status).toBe("DRAFT");
    expect(result.sourceQuotationId).toBe("q-1");
    expect(result.title).toBe("Re: Old Roof Repair");
    expect(result.quoteNumber).toBe("QT-00006-2026");
    expect(mockTx.quotationLineItem.createMany).toHaveBeenCalledOnce();
    expect(mockTx.business.update).toHaveBeenCalledWith({
      where: { id: "biz-1" },
      data: { quoteSeq: 6 },
    });
  });

  it("does not double-prefix title with Re:", async () => {
    const alreadyRequoted = { ...rejectedQuote, title: "Re: Old Roof Repair" };
    mockTx.business.findUnique.mockResolvedValue({ id: "biz-1", quoteSeq: 5 });
    mockTx.business.update.mockResolvedValue({ id: "biz-1", quoteSeq: 6 });
    mockTx.quotation.findFirst
      .mockResolvedValueOnce(alreadyRequoted)
      .mockResolvedValueOnce({ ...createdQuote, title: "Re: Old Roof Repair" })
      .mockResolvedValueOnce({ ...createdQuote, title: "Re: Old Roof Repair" })
      .mockResolvedValueOnce({ ...createdQuote, title: "Re: Old Roof Repair" });
    mockTx.quotation.create.mockResolvedValue({ ...createdQuote, title: "Re: Old Roof Repair" });

    const result = await requoteQuote("u-1", "q-1");
    expect(result.title).toBe("Re: Old Roof Repair");
  });

  it("rejects re-quoting an archived quotation", async () => {
    mockTx.business.findUnique.mockResolvedValue({ id: "biz-1", quoteSeq: 5 });
    mockTx.quotation.findFirst.mockResolvedValueOnce({ ...rejectedQuote, status: "ARCHIVED" });

    await expect(requoteQuote("u-1", "q-1")).rejects.toMatchObject({ status: 409 });
  });

  it("throws 404 for a missing quotation", async () => {
    mockTx.business.findUnique.mockResolvedValue({ id: "biz-1", quoteSeq: 5 });
    mockTx.quotation.findFirst.mockResolvedValueOnce(null);

    await expect(requoteQuote("u-1", "missing")).rejects.toMatchObject({ status: 404 });
  });

  it("copies line items from the source", async () => {
    mockTx.business.findUnique.mockResolvedValue({ id: "biz-1", quoteSeq: 5 });
    mockTx.business.update.mockResolvedValue({ id: "biz-1", quoteSeq: 6 });
    mockTx.quotation.findFirst
      .mockResolvedValueOnce(rejectedQuote)
      .mockResolvedValueOnce(createdQuote)
      .mockResolvedValueOnce(createdQuote)
      .mockResolvedValueOnce(createdQuote);
    mockTx.quotation.create.mockResolvedValue(createdQuote);

    await requoteQuote("u-1", "q-1");

    expect(mockTx.quotationLineItem.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          description: "Roof labour",
          category: "LABOUR",
          isAiSuggested: false,
        }),
      ]),
    });
  });
});
