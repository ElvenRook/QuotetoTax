import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports
// ---------------------------------------------------------------------------

const dispatchMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@/server/webhooks", () => ({
  dispatchWebhookEvent: dispatchMock,
}));

const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
  quotation: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  quotationLineItem: {
    count: vi.fn().mockResolvedValue(0),
  },
  business: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  client: {
    findFirst: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

vi.mock("@/server/businesses", () => ({
  resolveBusiness: vi.fn().mockResolvedValue({
    businessId: "biz-1",
    organizationId: "org-1",
    settings: {
      currency: "GBP",
      vatRateBp: 2000,
      defaultLabourMarkupBp: 0,
      defaultMaterialMarkupBp: 0,
      defaultOverheadPctBp: 0,
      defaultProfitPctBp: 0,
      defaultContingencyPctBp: 0,
      defaultDiscountType: "PERCENT",
      defaultDiscountValueBp: 0,
      paymentTerms: "Net 30",
      validityDays: 30,
      quoteNumberFormat: "QT-{SEQ:5}-{YYYY}",
    },
  }),
}));

vi.mock("@/lib/calc/numbering", () => ({
  renderQuoteNumber: vi.fn().mockReturnValue("QT-00001-2026"),
}));

vi.mock("@/lib/calc/quote", () => ({
  computeBreakdown: vi.fn().mockReturnValue({}),
}));

vi.mock("@/lib/utils", () => ({
  addDays: vi.fn((d: Date, n: number) => new Date(d.getTime() + n * 86400000)),
}));

vi.mock("@/lib/log", () => ({
  log: vi.fn(),
}));

vi.mock("@/lib/retention", () => ({
  retainUntilFor: vi.fn().mockReturnValue(new Date("2032-01-01")),
}));

vi.mock("@/server/notifications", () => ({
  NOTIFICATION_TYPES: { QUOTATION_STATUS_CHANGED: "QUOTATION_STATUS_CHANGED" },
  notifyAssignedUser: vi.fn(),
}));

vi.mock("@/server/email", () => ({
  sendQuoteAcceptedConfirmation: vi.fn(),
  sendQuoteAcceptedNotification: vi.fn(),
  sendQuoteDeclinedNotification: vi.fn(),
  sendSignedQuoteEmail: vi.fn(),
}));

vi.mock("@/server/pdf", () => ({
  renderSignedQuotePdf: vi.fn(),
}));

vi.mock("@/server/storage", () => ({
  saveAttachmentFile: vi.fn(),
}));

vi.mock("@/server/quotations-types", () => ({
  serializeQuote: vi.fn((q: Record<string, unknown>) => q),
  QUOTE_INCLUDE: {},
}));

vi.mock("@/server/quotations-gdpr", () => ({
  RETAIN_REJECTED_QUOTES_YEARS: 1,
}));

vi.mock("@/server/shares-core", () => ({
  getShareLink: vi.fn(),
}));

vi.mock("@/server/audit", () => ({
  writeAudit: vi.fn(),
}));

vi.mock("@/server/spec", () => ({
  stringifyAttributes: vi.fn(),
}));

import { createQuoteDraft, setQuoteStatus } from "@/server/quotations";

describe("Outbound webhook dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dispatchMock.mockResolvedValue(undefined);
  });

  describe("quotation.created", () => {
    it("dispatches webhook after quote creation", async () => {
      dbMock.business.findUnique.mockResolvedValue({
        id: "biz-1",
        quoteSeq: 0,
      });
      dbMock.quotation.create.mockResolvedValue({
        id: "quote-1",
        quoteNumber: "QT-00001-2026",
        businessId: "biz-1",
      });
      dbMock.business.update.mockResolvedValue({});

      await createQuoteDraft("user-1");

      expect(dispatchMock).toHaveBeenCalledWith(
        "biz-1",
        "quotation.created",
        "quote-1",
      );
    });
  });

  describe("quotation.sent", () => {
    it("dispatches webhook when quote status changes to SENT", async () => {
      dbMock.quotation.findFirst.mockResolvedValue({
        id: "quote-1",
        businessId: "biz-1",
        status: "DRAFT",
        validityDays: 30,
        assignedToId: null,
        quoteNumber: "QT-00001-2026",
        clientId: null,
        client: null,
      });
      dbMock.quotation.update.mockResolvedValue({
        id: "quote-1",
        status: "SENT",
        quoteNumber: "QT-00001-2026",
        client: null,
      });

      await setQuoteStatus("biz-1", "quote-1", "SENT", "user-1");

      expect(dispatchMock).toHaveBeenCalledWith(
        "biz-1",
        "quotation.sent",
        "quote-1",
      );
    });

    it("does not dispatch for non-webhook status changes (ARCHIVED)", async () => {
      dbMock.quotation.findFirst.mockResolvedValue({
        id: "quote-1",
        businessId: "biz-1",
        status: "SENT",
        validityDays: 30,
        assignedToId: null,
        quoteNumber: "QT-00001-2026",
        clientId: null,
        client: null,
      });
      dbMock.quotation.update.mockResolvedValue({
        id: "quote-1",
        status: "ARCHIVED",
        quoteNumber: "QT-00001-2026",
        client: null,
      });

      await setQuoteStatus("biz-1", "quote-1", "ARCHIVED", "user-1");

      expect(dispatchMock).not.toHaveBeenCalled();
    });
  });
});
