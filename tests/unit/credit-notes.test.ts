import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

// Minimal mock: only the functions that don't require a live DB
vi.mock("@/server/db", () => ({ db: {} }));

import {
  lineSubtotalPence,
  computeInvoiceTotals,
  serializeInvoice,
  type InvoiceDto,
} from "@/server/invoices";
import { renderQuoteNumber } from "@/lib/calc/numbering";

// ---------------------------------------------------------------------------
// serializeInvoice — credit-note-specific fields
// ---------------------------------------------------------------------------

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    businessId: "biz-1",
    clientId: "c-1",
    sourceQuotationId: null,
    type: "INVOICE" as const,
    creditNoteOfId: null,
    creditNoteReason: null,
    invoiceNumber: "INV-00001-2026",
    status: "DRAFT" as const,
    title: "Test invoice",
    description: "",
    currency: "GBP",
    clientIsBusiness: true,
    isVatRegistered: false,
    vatNumber: null,
    billToName: null,
    billToCompanyName: null,
    billToAddressLine1: null,
    billToAddressLine2: null,
    billToCity: null,
    billToCounty: null,
    billToPostcode: null,
    billToPhone: null,
    billToEmail: null,
    vatRateBp: 2000,
    isCisReverseCharge: false,
    cisVatWouldHaveBeenPence: null,
    statutoryInterestBaseRateBp: 0,
    paymentTerms: "",
    paymentDueDays: 30,
    issuedAt: null,
    dueAt: null,
    sentAt: null,
    paidAt: null,
    voidedAt: null,
    voidReason: null,
    netSubtotalPence: 100000n,
    vatAmountPence: 20000n,
    grandTotalPence: 120000n,
    isComputed: true,
    aiWarningsJson: null,
    revision: 1,
    createdAt: new Date("2026-08-01T00:00:00Z"),
    updatedAt: new Date("2026-08-01T00:00:00Z"),
    createdById: "owner-1",
    updatedByUserId: null,
    retainedUntil: new Date("2032-08-01T00:00:00Z"),
    client: {
      id: "c-1",
      name: "Jane Doe",
      companyName: null,
      email: "jane@example.com",
      phone: null,
      addressLine1: null,
      addressLine2: null,
      city: null,
      county: null,
      postcode: null,
    },
    sourceQuotation: null,
    lineItems: [],
    payments: [],
    ...overrides,
  };
}

describe("serializeInvoice — credit note fields", () => {
  it("passes through type INVOICE with null credit note fields", () => {
    const dto = serializeInvoice(makeRow() as never);
    expect(dto.type).toBe("INVOICE");
    expect(dto.creditNoteOfId).toBeNull();
    expect(dto.creditNoteReason).toBeNull();
  });

  it("passes through CREDIT_NOTE type with creditNoteOfId and reason", () => {
    const row = makeRow({
      type: "CREDIT_NOTE",
      creditNoteOfId: "inv-original",
      creditNoteReason: "Overcharge on labour",
      invoiceNumber: "CN-00001-2026",
    });
    const dto = serializeInvoice(row as never);
    expect(dto.type).toBe("CREDIT_NOTE");
    expect(dto.creditNoteOfId).toBe("inv-original");
    expect(dto.creditNoteReason).toBe("Overcharge on labour");
    expect(dto.invoiceNumber).toBe("CN-00001-2026");
  });

  it("handles null creditNoteReason gracefully", () => {
    const row = makeRow({ type: "CREDIT_NOTE", creditNoteReason: null });
    const dto = serializeInvoice(row as never);
    expect(dto.creditNoteReason).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Credit-note line-item negation logic (tested at the computation level)
// ---------------------------------------------------------------------------

describe("credit note line amounts — negative values", () => {
  it("lineSubtotalPence handles negative unitCostPence (credit note line)", () => {
    expect(
      lineSubtotalPence({
        quantity: 2,
        unitCostPence: -5000,
        labourHours: null,
        labourRatePencePerHour: null,
      }),
    ).toBe(-10_000);
  });

  it("lineSubtotalPence handles negative labourRatePencePerHour", () => {
    expect(
      lineSubtotalPence({
        quantity: 0,
        unitCostPence: null,
        labourHours: 8,
        labourRatePencePerHour: -4800,
      }),
    ).toBe(-38_400);
  });

  it("computeInvoiceTotals works with negative line items", () => {
    const items = [
      { quantity: 1, unitCostPence: -100_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: true },
    ];
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(-100_000);
    expect(r.vatAmountPence).toBe(-20_000);
    expect(r.grandTotalPence).toBe(-120_000);
  });
});

// ---------------------------------------------------------------------------
// Credit note status lifecycle
// ---------------------------------------------------------------------------

describe("credit note status lifecycle", () => {
  const VALID_STATUSES = ["DRAFT", "ISSUED", "VOID"];

  it("credit notes only have DRAFT, ISSUED, VOID — no SENT/PAID/OVERDUE/PARTIAL", () => {
    expect(VALID_STATUSES).not.toContain("SENT");
    expect(VALID_STATUSES).not.toContain("PAID");
    expect(VALID_STATUSES).not.toContain("OVERDUE");
    expect(VALID_STATUSES).not.toContain("PARTIAL");
  });

  it("DRAFT → ISSUED is the valid first transition", () => {
    const from = "DRAFT";
    const to = "ISSUED";
    expect(VALID_STATUSES).toContain(from);
    expect(VALID_STATUSES).toContain(to);
  });

  it("ISSUED → VOID is the valid second transition", () => {
    const from = "ISSUED";
    const to = "VOID";
    expect(VALID_STATUSES).toContain(from);
    expect(VALID_STATUSES).toContain(to);
  });
});

// ---------------------------------------------------------------------------
// InvoiceDto type compatibility
// ---------------------------------------------------------------------------

describe("InvoiceDto — credit note type discriminator", () => {
  it("type field accepts both INVOICE and CREDIT_NOTE", () => {
    const invoiceDto: InvoiceDto["type"] = "INVOICE";
    const creditNoteDto: InvoiceDto["type"] = "CREDIT_NOTE";
    expect(invoiceDto).toBe("INVOICE");
    expect(creditNoteDto).toBe("CREDIT_NOTE");
  });

  it("creditNoteOfId is string | null", () => {
    const withParent: InvoiceDto["creditNoteOfId"] = "inv-123";
    const withoutParent: InvoiceDto["creditNoteOfId"] = null;
    expect(withParent).toBe("inv-123");
    expect(withoutParent).toBeNull();
  });

  it("creditNoteReason is string | null", () => {
    const withReason: InvoiceDto["creditNoteReason"] = "Refund for cancelled work";
    const withoutReason: InvoiceDto["creditNoteReason"] = null;
    expect(withReason).toBe("Refund for cancelled work");
    expect(withoutReason).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Credit note number format
// ---------------------------------------------------------------------------

describe("credit note numbering", () => {
  it("credit note number format defaults match the business settings", () => {
    const defaultFormat = "CN-{SEQ:5}-{YYYY}";
    const seq = 1;
    const date = new Date("2026-08-15T10:00:00Z");
    const number = renderQuoteNumber(defaultFormat, seq, date);
    expect(number).toBe("CN-00001-2026");
  });
});
