import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { QuotationPdf } from "@/components/pdf/QuotationPdf";
import type { QuoteDto } from "@/server/quotations";

function sampleQuote(): QuoteDto {
  return {
    id: "q-1",
    businessId: "biz-1",
    clientId: "c-1",
    quoteNumber: "QT-00001-2026",
    status: "DRAFT",
    title: "Rewire and new consumer unit",
    description: "Full house rewire including new consumer unit and certification.",
    tradeType: "Electrical",
    specFields: [
      { key: "newCircuits", label: "New circuits", type: "number", unit: "circuits", value: 3 },
      { key: "socketPoints", label: "Socket / light points", type: "number", unit: "points", value: 12 },
      { key: "testing", label: "Testing & certification", type: "boolean", value: true },
    ],
    siteAddressLine1: "12 High Street",
    siteAddressLine2: null,
    siteCity: "Leeds",
    sitePostcode: "LS1 2AA",
    siteContact: null,
    startDate: "2026-08-20",
    completionDate: "2026-09-10",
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
    paymentTerms: "Payment due within 14 days.",
    validityDays: 30,
    validUntil: "2026-09-12",
    summary: null,
    scopeOfWork: null,
    scheduleJson: null,
    methodStatement: null,
    riskAssessmentJson: null,
    assumptionsJson: JSON.stringify(["Price assumes easy access to all sockets."]),
    exclusionsJson: JSON.stringify(["Decorating is excluded."]),
    aiWarningsJson: null,
    labourSubtotalPence: 150000,
    materialSubtotalPence: 120000,
    equipmentSubtotalPence: 0,
    subcontractorSubtotalPence: 0,
    travelSubtotalPence: 5000,
    disposalSubtotalPence: 20000,
    otherSubtotalPence: 0,
    markupTotalPence: 0,
    overheadPence: 0,
    contingencyPence: 0,
    discountPence: 0,
    netSubtotalPence: 295000,
    vatAmountPence: 59000,
    grandTotalPence: 354000,
    estimatedProfitPence: 0,
    estimateProfitMarginBp: 0,
    isComputed: true,
    revision: 2,
    issuedAt: "2026-08-13",
    sentAt: null,
    acceptedAt: null,
    rejectedAt: null,
    expiredAt: null,
    archivedAt: null,
    createdAt: "2026-08-13",
    updatedAt: "2026-08-13",
    client: { id: "c-1", name: "Jane Doe", companyName: "Doe Properties Ltd", email: "jane@example.com", phone: "020 7946 0958" },
    lineItems: [
      {
        id: "li-1",
        category: "LABOUR",
        description: "Electrician",
        quantity: 60,
        unit: "hrs",
        unitCostPence: null,
        labourHours: 60,
        labourRatePencePerHour: 2500,
        markupBp: null,
        sortOrder: 0,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        subtotalPence: 150000,
        totalPence: 150000,
        attributes: [{ label: "Standard", value: "BS 7671 (18th edition)" }],
      },
      {
        id: "li-2",
        category: "MATERIAL",
        description: "Consumer unit + breakers",
        quantity: 1,
        unit: "no.",
        unitCostPence: 120000,
        labourHours: null,
        labourRatePencePerHour: null,
        markupBp: null,
        sortOrder: 1,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        subtotalPence: 120000,
        totalPence: 120000,
        attributes: [],
      },
    ],
  };
}

describe("QuotationPdf", () => {
  it("renders a valid PDF buffer with totals", async () => {
    const buf = await renderToBuffer(
      <QuotationPdf
        quote={sampleQuote()}
        business={{
          name: "ACME Electrical Ltd",
          contactName: "Jane Smith",
          addressLine1: "1 Industry Way",
          city: "Leeds",
          postcode: "LS1 1AA",
          phone: "0113 000 0000",
          email: "hello@acme.test",
          vatNumber: "GB 123 4567 89",
        }}
        client={{
          name: "Jane Doe",
          companyName: "Doe Properties Ltd",
          addressLine1: "12 High Street",
          city: "Leeds",
          postcode: "LS1 2AA",
        }}
        paymentTerms="Payment due within 14 days."
        termsAndConditions="Standard T&C."
        bankDetailsJson={JSON.stringify([{ label: "Sort code", value: "12-34-56" }, { label: "Account", value: "12345678" }])}
      />,
    );

    const bytes = Buffer.from(buf);
    const header = bytes.subarray(0, 5).toString("latin1");
    expect(header.startsWith("%PDF-")).toBe(true);
    expect(bytes.length).toBeGreaterThan(500);
    expect(bytes.subarray(bytes.length - 20).toString("latin1")).toContain("%%EOF");
  });

  it("handles a quote with no client gracefully", async () => {
    const quote = sampleQuote();
    quote.client = null;
    quote.clientId = null;
    const buf = await renderToBuffer(
      <QuotationPdf
        quote={quote}
        business={{ name: "ACME Electrical Ltd", city: "Leeds" }}
        client={null}
      />,
    );
    const bytes = Buffer.from(buf);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
