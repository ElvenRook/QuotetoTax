import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const envMock = vi.hoisted(() => ({
  env: { appUrl: "http://localhost:3000" } as { appUrl: string; stripeSecretKey?: string },
  isEmailConfigured: () => false,
}));

const dbMock = vi.hoisted(() => ({
  shareLink: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  quotation: { findFirst: vi.fn() },
  invoice: { findFirst: vi.fn() },
}));

vi.mock("@/lib/env", () => envMock);
vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/server/business-id", () => ({ requireBusinessId: vi.fn().mockResolvedValue("biz-1") }));

import {
  createShareLink,
  getShare,
  getShareLink,
  getOrCreateInvoiceShareLink,
  invoicePaymentTtlDays,
  SHARE_LINK_TTL_DAYS,
} from "@/server/shares";

const NOW = new Date("2026-08-19T12:00:00.000Z");
const TOKEN = "abcdefghijklmnopqrstuvwx_ABCDEFGHIJKLMNOPQRSTUVWX";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.mocked(dbMock.shareLink.update).mockResolvedValue({ id: "s-1" } as never);
});

afterEach(() => {
  vi.useRealTimers();
  delete envMock.env.stripeSecretKey;
});

describe("createShareLink", () => {
  it("creates a QUOTATION share with a 30-day expiry and an app URL", async () => {
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({ id: "q-1", aiWarningsJson: null } as never);
    vi.mocked(dbMock.shareLink.create).mockResolvedValue({
      id: "s-1",
      token: TOKEN,
      expiresAt: new Date(NOW.getTime() + SHARE_LINK_TTL_DAYS * 86_400_000),
    } as never);

    const share = await createShareLink("biz-1", { quotationId: "q-1" });

    expect(dbMock.quotation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "q-1", businessId: "biz-1" } }),
    );
    expect(dbMock.shareLink.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          businessId: "biz-1",
          documentType: "QUOTATION",
          quotationId: "q-1",
          expiresAt: new Date(NOW.getTime() + SHARE_LINK_TTL_DAYS * 86_400_000),
        }),
      }),
    );
    expect(share.url).toBe(`http://localhost:3000/s/${TOKEN}`);
    expect(share.token).toBe(TOKEN);
  });

  it("creates an INVOICE share", async () => {
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({ id: "i-1", aiWarningsJson: null } as never);
    vi.mocked(dbMock.shareLink.create).mockResolvedValue({ id: "s-1", token: TOKEN, expiresAt: new Date() } as never);

    await createShareLink("biz-1", { invoiceId: "i-1" });
    expect(dbMock.shareLink.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ documentType: "INVOICE", invoiceId: "i-1" }) }),
    );
  });

  it("requires exactly one of quotationId or invoiceId", async () => {
    await expect(createShareLink("biz-1", {})).rejects.toMatchObject({ status: 400 });
    await expect(createShareLink("biz-1", { quotationId: "q-1", invoiceId: "i-1" })).rejects.toMatchObject({ status: 400 });
  });

  it("404s for a document the owner does not own", async () => {
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null);
    await expect(createShareLink("biz-1", { quotationId: "other-tenant" })).rejects.toMatchObject({ status: 404 });
  });

  it("blocks sharing while AI-drafted content is unreviewed", async () => {
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({ id: "q-1", aiWarningsJson: "{\"x\":1}" } as never);
    await expect(createShareLink("biz-1", { quotationId: "q-1" })).rejects.toMatchObject({ status: 409 });
    expect(dbMock.shareLink.create).not.toHaveBeenCalled();
  });
});

describe("getShareLink — token validation", () => {
  it("404s for an unknown token", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue(null);
    await expect(getShareLink("nope")).rejects.toMatchObject({ status: 404 });
  });

  it("404s for a revoked link", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue({
      id: "s-1",
      revokedAt: new Date(),
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    } as never);
    await expect(getShareLink(TOKEN)).rejects.toMatchObject({ status: 404 });
  });

  it("404s for an expired link and stamps no access", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue({
      id: "s-1",
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() - 1000),
    } as never);
    await expect(getShareLink(TOKEN)).rejects.toMatchObject({ status: 404 });
    expect(dbMock.shareLink.update).not.toHaveBeenCalled();
  });

  it("accepts a live link and stamps lastAccessedAt", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue({
      id: "s-1",
      businessId: "biz-1",
      documentType: "QUOTATION",
      quotationId: "q-1",
      invoiceId: null,
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    } as never);
    const link = await getShareLink(TOKEN);
    expect(link.id).toBe("s-1");
    expect(dbMock.shareLink.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "s-1" }, data: { lastAccessedAt: expect.any(Date) } }),
    );
  });
});

describe("getShare — read-only DTO", () => {
  it("returns the quotation view with BigInts converted", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue({
      id: "s-1",
      businessId: "biz-1",
      documentType: "QUOTATION",
      quotationId: "q-1",
      invoiceId: null,
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    } as never);
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
      quoteNumber: "QT-00001-2026",
      title: "Kitchen refurb",
      status: "SENT",
      currency: "GBP",
      issuedAt: new Date("2026-08-18T00:00:00.000Z"),
      validUntil: new Date("2026-09-17T00:00:00.000Z"),
      paymentTerms: "Payment due within 14 days.",
      netSubtotalPence: 100000n,
      vatAmountPence: 20000n,
      grandTotalPence: 120000n,
      customerAcceptedAt: null,
      customerDeclinedAt: null,
      customerDeclineReason: null,
      business: { name: "ACME Builds", phone: "0117 496 0000", email: "a@b.co.uk", settings: null },
      lineItems: [{ description: "Labour", quantity: 10, unit: "hours", totalPence: 100000n }],
      shareLinks: [],
    } as never);

    const view = await getShare(TOKEN);
    expect(view.documentType).toBe("QUOTATION");
    expect(view.number).toBe("QT-00001-2026");
    expect(view.grandTotalPence).toBe(120000);
    expect(view.lineItems[0].totalPence).toBe(100000);
    expect(view.business.name).toBe("ACME Builds");
  });

  it("returns the invoice view with outstanding = grand − paid", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue({
      id: "s-1",
      businessId: "biz-1",
      documentType: "INVOICE",
      quotationId: null,
      invoiceId: "i-1",
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    } as never);
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({
      invoiceNumber: "INV-00001-2026",
      type: "INVOICE",
      clientId: "c-1",
      billToEmail: null,
      title: "Kitchen refurb",
      status: "PARTIAL",
      currency: "GBP",
      issuedAt: new Date("2026-08-18T00:00:00.000Z"),
      dueAt: new Date("2026-09-17T00:00:00.000Z"),
      paymentTerms: "30 days",
      netSubtotalPence: 100000n,
      vatAmountPence: 20000n,
      grandTotalPence: 120000n,
      payments: [{ amountPence: 50000n, status: null }],
      client: { name: "Jane", companyName: null, email: "jane@example.com", addressLine1: null, city: null, postcode: null },
      business: { name: "ACME Builds", phone: null, email: null, settings: null },
      lineItems: [{ description: "Materials", quantity: 1, unit: "job", subtotalPence: 100000n }],
    } as never);

    const view = await getShare(TOKEN);
    expect(view.documentType).toBe("INVOICE");
    expect(view.outstandingPence).toBe(70000);
    expect(view.lineItems[0].totalPence).toBe(100000);
    // No configured prefix → the reference is the invoice number.
    expect(view.paymentReference).toBe("INV-00001-2026");
  });

  it("uses the configured bank reference prefix and ignores bounced payments", async () => {
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue({
      id: "s-1",
      businessId: "biz-1",
      documentType: "INVOICE",
      quotationId: null,
      invoiceId: "i-1",
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    } as never);
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({
      invoiceNumber: "INV-00002-2026",
      type: "INVOICE",
      clientId: "c-1",
      billToEmail: null,
      title: "Bathroom",
      status: "SENT",
      currency: "GBP",
      issuedAt: new Date("2026-08-18T00:00:00.000Z"),
      dueAt: new Date("2026-09-17T00:00:00.000Z"),
      paymentTerms: "30 days",
      netSubtotalPence: 100000n,
      vatAmountPence: 20000n,
      grandTotalPence: 120000n,
      // The bounced payment must never reduce the balance.
      payments: [
        { amountPence: 50000n, status: "BOUNCED" },
        { amountPence: 20000n, status: "CLEARED" },
      ],
      client: null,
      business: { name: "ACME Builds", phone: null, email: null, settings: { bankPaymentReference: "QTT" } },
      lineItems: [],
    } as never);

    const view = await getShare(TOKEN);
    expect(view.outstandingPence).toBe(100000);
    expect(view.paymentReference).toBe("QTT/INV-00002-2026");
  });

  it("only advertises card payment for a connected, charges-enabled Stripe account", async () => {
    const link = {
      id: "s-1",
      businessId: "biz-1",
      documentType: "INVOICE",
      quotationId: null,
      invoiceId: "i-1",
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    };
    vi.mocked(dbMock.shareLink.findUnique).mockResolvedValue(link as never);
    const invoiceRow = (settings: Record<string, unknown> | null) => ({
      invoiceNumber: "INV-00003-2026",
      type: "INVOICE",
      clientId: "c-1",
      billToEmail: null,
      title: "Extension",
      status: "SENT",
      currency: "GBP",
      issuedAt: new Date("2026-08-18T00:00:00.000Z"),
      dueAt: new Date("2026-09-17T00:00:00.000Z"),
      paymentTerms: "30 days",
      netSubtotalPence: 100000n,
      vatAmountPence: 20000n,
      grandTotalPence: 120000n,
      payments: [],
      client: null,
      business: { name: "ACME Builds", phone: null, email: null, settings },
      lineItems: [],
    });
    const enabledSettings = {
      stripeEnabled: true,
      stripeAccountId: "acct_1",
      stripeChargesEnabled: true,
      stripeOnboardingStatus: "active",
      paymentLinkUrl: "https://pay.example.test/acme",
    };

    // No platform key → the page must not offer a checkout it cannot start.
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue(invoiceRow(enabledSettings) as never);
    expect((await getShare(TOKEN)).cardPaymentAvailable).toBe(false);

    envMock.env.stripeSecretKey = "sk_test_123";
    const view = await getShare(TOKEN);
    expect(view.cardPaymentAvailable).toBe(true);
    expect(view.paymentLinkUrl).toBe("https://pay.example.test/acme");

    // Charges not enabled (onboarding incomplete) → no card option.
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue(
      invoiceRow({ ...enabledSettings, stripeChargesEnabled: false }) as never,
    );
    expect((await getShare(TOKEN)).cardPaymentAvailable).toBe(false);
  });
});

describe("invoicePaymentTtlDays", () => {
  it("uses the 30-day floor when the invoice is already due", () => {
    expect(invoicePaymentTtlDays(new Date(NOW.getTime() - 5 * 86_400_000))).toBe(30);
    expect(invoicePaymentTtlDays(null)).toBe(30);
  });

  it("extends past the due date and caps at 180 days", () => {
    expect(invoicePaymentTtlDays(new Date(NOW.getTime() + 14 * 86_400_000))).toBe(44);
    expect(invoicePaymentTtlDays(new Date(NOW.getTime() + 365 * 86_400_000))).toBe(180);
  });
});

describe("getOrCreateInvoiceShareLink", () => {
  it("reuses a live link with enough remaining lifetime", async () => {
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({ id: "i-1", dueAt: null, aiWarningsJson: null } as never);
    vi.mocked(dbMock.shareLink.findFirst).mockResolvedValue({
      token: TOKEN,
      expiresAt: new Date(NOW.getTime() + 60 * 86_400_000),
    } as never);

    const link = await getOrCreateInvoiceShareLink("biz-1", "i-1");
    expect(link.reused).toBe(true);
    expect(link.token).toBe(TOKEN);
    expect(link.url).toBe(`http://localhost:3000/s/${TOKEN}`);
    expect(dbMock.shareLink.create).not.toHaveBeenCalled();
  });

  it("mints a fresh link when none has enough time left", async () => {
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({
      id: "i-1",
      dueAt: new Date(NOW.getTime() + 10 * 86_400_000),
      aiWarningsJson: null,
    } as never);
    vi.mocked(dbMock.shareLink.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.invoice.findFirst)
      .mockResolvedValueOnce({ id: "i-1", dueAt: new Date(NOW.getTime() + 10 * 86_400_000), aiWarningsJson: null } as never)
      .mockResolvedValue({ id: "i-1", aiWarningsJson: null } as never);
    vi.mocked(dbMock.shareLink.create).mockResolvedValue({ id: "s-2", token: TOKEN, expiresAt: new Date() } as never);

    const link = await getOrCreateInvoiceShareLink("biz-1", "i-1");
    expect(link.reused).toBe(false);
    expect(dbMock.shareLink.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          documentType: "INVOICE",
          invoiceId: "i-1",
          // due in 10 days → 40-day link
          expiresAt: new Date(NOW.getTime() + 40 * 86_400_000),
        }),
      }),
    );
  });

  it("404s for another tenant's invoice and 409s on unreviewed AI content", async () => {
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue(null);
    await expect(getOrCreateInvoiceShareLink("biz-1", "i-x")).rejects.toMatchObject({ status: 404 });

    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({ id: "i-1", dueAt: null, aiWarningsJson: "{}" } as never);
    await expect(getOrCreateInvoiceShareLink("biz-1", "i-1")).rejects.toMatchObject({ status: 409 });
  });
});