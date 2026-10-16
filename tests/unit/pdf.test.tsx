import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { QuotationPdf } from "@/components/pdf/QuotationPdf";
import { InvoicePdf } from "@/components/pdf/InvoicePdf";
import { CreditNotePdf } from "@/components/pdf/CreditNotePdf";
import type { QuoteDto } from "@/server/quotations";
import type { InvoiceDto } from "@/server/invoices";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function extractText(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) extractText(child, out);
    return out;
  }
  if (typeof node === "object") {
    const children = (node as { props?: { children?: unknown } }).props?.children;
    if (children !== undefined) extractText(children, out);
  }
  return out;
}

function sampleQuote(): QuoteDto {
  return {
    id: "q-1",
    businessId: "biz-1",
    clientId: "c-1",
    quoteNumber: "QT-00001-2026",
    status: "DRAFT",
    sourceQuotationId: null,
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
    createdById: "u1",
    createdBy: { id: "u1", name: "Test User", email: "test@example.com" },
    updatedByUserId: null,
    updatedByUser: null,
    assignedToId: null,
    assignedTo: null,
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
    earlyStartConsent: false,
    earlyStartConsentAt: null,
    earlyStartConsentIp: null,
    depositPercentBp: null,
    paymentScheduleJson: null,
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
        bankSortCode="12-34-56"
        bankAccountNumber="12345678"
        bankAccountName="Acme Roofing Ltd"
        bankName="Barclays"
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

  it("embeds the business logo when provided", async () => {
    const noLogo = Buffer.from(
      await renderToBuffer(
        <QuotationPdf quote={sampleQuote()} business={{ name: "ACME Electrical Ltd" }} client={null} />,
      ),
    );
    const withLogo = Buffer.from(
      await renderToBuffer(
        <QuotationPdf
          quote={sampleQuote()}
          business={{ name: "ACME Electrical Ltd", logoDataUri: TINY_PNG }}
          client={null}
        />,
      ),
    );
    expect(withLogo.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(withLogo.length).toBeGreaterThan(noLogo.length);
  });
});

describe("InvoicePdf", () => {
  function makeInvoice(): InvoiceDto {
    return {
      id: "inv-1",
      businessId: "biz-1",
      clientId: "c-1",
      sourceQuotationId: null,
      type: "INVOICE",
      creditNoteOfId: null,
      creditNoteReason: null,
      invoiceNumber: "INV-00001-2026",
      status: "SENT",
      title: "Kitchen rewire",
      description: "Second fix and consumer unit replacement.",
      currency: "GBP",
      clientIsBusiness: true,
      isVatRegistered: true,
      vatNumber: "GB 123 4567 89",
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
      cisDeductionRate: 2000,
      cisVatWouldHaveBeenPence: null,
      statutoryInterestBaseRateBp: 425,
      paymentTerms: "Payment due within 14 days.",
      paymentDueDays: 14,
      issuedAt: "2026-08-13",
      dueAt: "2026-08-27",
      sentAt: "2026-08-13T10:00:00.000Z",
      paidAt: null,
      voidedAt: null,
      voidReason: null,
      netSubtotalPence: 200000,
      vatAmountPence: 40000,
      grandTotalPence: 240000,
      isComputed: true,
      aiWarningsJson: null,
      revision: 1,
      createdAt: "2026-08-13T10:00:00.000Z",
      updatedAt: "2026-08-13T10:00:00.000Z",
      createdById: "u1",
      createdBy: { id: "u1", name: "Test User", email: "test@example.com" },
      updatedByUserId: null,
      updatedByUser: null,
      assignedToId: null,
      assignedTo: null,
      paidPence: 0,
      outstandingPence: 240000,
client: {
        id: "c-1",
        name: "Jane Doe",
        companyName: "Doe Properties Ltd",
        email: "jane@example.com",
        phone: "020 7946 0958",
        addressLine1: null,
        addressLine2: null,
        city: null,
        county: null,
        postcode: null,
      },
      sourceQuotation: null,
      creditNoteOfNumber: null,
      creditNotes: [],
      lineItems: [
        {
          id: "li-1",
          description: "Electrician",
          quantity: 8,
          unit: "hrs",
          unitCostPence: null,
          labourHours: 8,
          labourRatePencePerHour: 2500,
          vatRateBp: 2000,
          sortOrder: 0,
          isManual: true,
          isAiSuggested: false,
          isConfirmed: true,
          subtotalPence: 20000,
          jobCostEntryId: null,
        },
        {
          id: "li-2",
          description: "Consumer unit",
          quantity: 1,
          unit: "no.",
          unitCostPence: 180000,
          labourHours: null,
          labourRatePencePerHour: null,
          vatRateBp: 2000,
          sortOrder: 1,
          isManual: true,
          isAiSuggested: false,
          isConfirmed: true,
          subtotalPence: 180000,
          jobCostEntryId: null,
        },
      ],
      payments: [],
    };
  }

  it("renders a valid PDF buffer and embeds the business logo", async () => {
    const invoice = makeInvoice();

    const noLogo = Buffer.from(
      await renderToBuffer(
        <InvoicePdf invoice={invoice} business={{ name: "ACME Electrical Ltd" }} client={null} />,
      ),
    );
    const withLogo = Buffer.from(
      await renderToBuffer(
        <InvoicePdf
          invoice={invoice}
          business={{ name: "ACME Electrical Ltd", logoDataUri: TINY_PNG }}
          client={null}
        />,
      ),
    );
    expect(withLogo.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(withLogo.subarray(withLogo.length - 20).toString("latin1")).toContain("%%EOF");
    expect(withLogo.length).toBeGreaterThan(noLogo.length);
  });

  it("shows the VAT totals row when VAT was charged on an unregistered invoice", () => {
    const invoice = makeInvoice();
    invoice.isVatRegistered = false;
    const text = extractText(
      InvoicePdf({ invoice, business: { name: "ACME Electrical Ltd" }, client: null }),
    ).join("");
    expect(text).toContain("Net total");
    expect(text).toContain("VAT (20%)");
    expect(text).toContain("£400.00");
    expect(text).toContain("Total (incl. VAT)");
    expect(text).toContain("£2,400.00");
  });

  it("omits the VAT row and labels the total 'due' when unregistered with no VAT charged", () => {
    const invoice = makeInvoice();
    invoice.isVatRegistered = false;
    invoice.vatAmountPence = 0;
    invoice.grandTotalPence = invoice.netSubtotalPence;
    const text = extractText(
      InvoicePdf({ invoice, business: { name: "ACME Electrical Ltd" }, client: null }),
    ).join("");
    expect(text).not.toContain("VAT (20%)");
    expect(text).toContain("Total due");
  });

  it("keeps showing the VAT row and inclusive label for registered invoices", () => {
    const text = extractText(
      InvoicePdf({ invoice: makeInvoice(), business: { name: "ACME Electrical Ltd" }, client: null }),
    ).join("");
    expect(text).toContain("VAT (20%)");
    expect(text).toContain("Total (incl. VAT)");
  });
});

describe("CreditNotePdf", () => {
  function makeCreditNote(): InvoiceDto {
    return {
      id: "cn-1",
      businessId: "biz-1",
      clientId: "c-1",
      sourceQuotationId: null,
      type: "CREDIT_NOTE",
      creditNoteOfId: "inv-1",
      creditNoteReason: "Overcharge on materials",
      invoiceNumber: "CN-00001-2026",
      status: "ISSUED",
      title: "Credit note for INV-00001-2026",
      description: "Partial refund for overcharged consumer unit.",
      currency: "GBP",
      clientIsBusiness: true,
      isVatRegistered: true,
      vatNumber: "GB 123 4567 89",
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
      cisDeductionRate: 2000,
      cisVatWouldHaveBeenPence: null,
      statutoryInterestBaseRateBp: 0,
      paymentTerms: "",
      paymentDueDays: 0,
      issuedAt: "2026-08-20",
      dueAt: null,
      sentAt: "2026-08-20T10:00:00.000Z",
      paidAt: null,
      voidedAt: null,
      voidReason: null,
      netSubtotalPence: -180000,
      vatAmountPence: -36000,
      grandTotalPence: -216000,
      isComputed: true,
      aiWarningsJson: null,
      revision: 1,
      createdAt: "2026-08-20T10:00:00.000Z",
      updatedAt: "2026-08-20T10:00:00.000Z",
      createdById: "u1",
      createdBy: { id: "u1", name: "Test User", email: "test@example.com" },
      updatedByUserId: null,
      updatedByUser: null,
      assignedToId: null,
      assignedTo: null,
      paidPence: 0,
      outstandingPence: 0,
      client: {
        id: "c-1",
        name: "Jane Doe",
        companyName: "Doe Properties Ltd",
        email: "jane@example.com",
        phone: "020 7946 0958",
        addressLine1: null,
        addressLine2: null,
        city: null,
        county: null,
        postcode: null,
      },
      sourceQuotation: null,
      creditNoteOfNumber: "INV-00001-2026",
      creditNotes: [],
      lineItems: [
        {
          id: "cn-li-1",
          description: "Consumer unit — overcharge correction",
          quantity: 1,
          unit: "no.",
          unitCostPence: -180000,
          labourHours: null,
          labourRatePencePerHour: null,
          vatRateBp: 2000,
          sortOrder: 0,
          isManual: true,
          isAiSuggested: false,
          isConfirmed: true,
          subtotalPence: -180000,
          jobCostEntryId: null,
        },
      ],
      payments: [],
    };
  }

  it("renders a valid PDF buffer with credit note totals", async () => {
    const buf = await renderToBuffer(
      <CreditNotePdf
        creditNote={makeCreditNote()}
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
        originalInvoiceNumber="INV-00001-2026"
        originalIssuedAt="2026-08-10"
      />,
    );

    const bytes = Buffer.from(buf);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(500);
    expect(bytes.subarray(bytes.length - 20).toString("latin1")).toContain("%%EOF");
  });

  it("renders without original invoice reference when omitted", async () => {
    const buf = await renderToBuffer(
      <CreditNotePdf
        creditNote={makeCreditNote()}
        business={{ name: "ACME Electrical Ltd" }}
        client={null}
      />,
    );
    const bytes = Buffer.from(buf);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("renders with CIS reverse charge clause", async () => {
    const cn = makeCreditNote();
    cn.isCisReverseCharge = true;
    cn.vatAmountPence = 0;
    cn.grandTotalPence = -180000;
    cn.lineItems = [
      {
        ...cn.lineItems[0],
        vatRateBp: 0,
        subtotalPence: -180000,
      },
    ];

    const buf = await renderToBuffer(
      <CreditNotePdf
        creditNote={cn}
        business={{ name: "ACME Electrical Ltd" }}
        client={null}
      />,
    );
    const bytes = Buffer.from(buf);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("renders reason box when creditNoteReason is provided", async () => {
    const cn = makeCreditNote();
    cn.creditNoteReason = "Customer returned damaged goods";

    const buf = await renderToBuffer(
      <CreditNotePdf
        creditNote={cn}
        business={{ name: "ACME Electrical Ltd" }}
        client={null}
      />,
    );
    const bytes = Buffer.from(buf);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(500);
  });

  it("shows the VAT totals row on an unregistered credit note that carries VAT", () => {
    const cn = makeCreditNote();
    cn.isVatRegistered = false;
    const text = extractText(
      CreditNotePdf({ creditNote: cn, business: { name: "ACME Electrical Ltd" }, client: null }),
    ).join("");
    expect(text).toContain("VAT (20%)");
    expect(text).toContain("Total credit (incl. VAT)");
  });

  it("omits VAT and the inclusive label on an unregistered credit note without VAT", () => {
    const cn = makeCreditNote();
    cn.isVatRegistered = false;
    cn.vatAmountPence = 0;
    cn.grandTotalPence = cn.netSubtotalPence;
    const text = extractText(
      CreditNotePdf({ creditNote: cn, business: { name: "ACME Electrical Ltd" }, client: null }),
    ).join("");
    expect(text).not.toContain("VAT (20%)");
    expect(text).not.toContain("Total credit (incl. VAT)");
  });
});
