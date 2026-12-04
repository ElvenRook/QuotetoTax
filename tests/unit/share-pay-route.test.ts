import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getShareLink: vi.fn(),
  findFirst: vi.fn(),
  rateLimitHeaders: vi.fn(),
  getClientIp: vi.fn(),
  startInvoicePayment: vi.fn(),
  assertInvoicePayable: vi.fn(),
}));

vi.mock("@/server/shares-core", () => ({ getShareLink: mocks.getShareLink }));
vi.mock("@/server/db", () => ({ db: { invoice: { findFirst: mocks.findFirst } } }));
vi.mock("@/lib/env", () => ({ env: { appUrl: "https://app.test" } }));
vi.mock("@/server/rate-limit", () => ({
  rateLimitHeaders: mocks.rateLimitHeaders,
  getClientIp: mocks.getClientIp,
}));
vi.mock("@/server/stripe/invoice-payment", () => ({
  startInvoicePayment: mocks.startInvoicePayment,
  assertInvoicePayable: mocks.assertInvoicePayable,
}));

// The real handleApiError reads next/headers, which needs a live request
// scope; stub the envelope helpers for a unit-level route test.
vi.mock("@/server/api-utils", async () => {
  const { NextResponse } = await import("next/server");
  return {
    jsonOk: (data: unknown, status = 200) => NextResponse.json({ ok: true, data }, { status }),
    jsonError: (message: string, status = 400, details?: unknown) =>
      NextResponse.json({ ok: false, error: message, details }, { status }),
    handleApiError: async (e: { status?: number; message?: string }) =>
      NextResponse.json({ ok: false, error: e?.message ?? "error" }, { status: e?.status ?? 500 }),
    readJson: async (req: Request) => {
      try {
        return (await req.json()) as Record<string, unknown>;
      } catch {
        return {};
      }
    },
  };
});

import { POST } from "@/app/api/share/[token]/pay/route";
import { ApiError } from "@/server/errors";

const TOKEN = "tok_abc";
const INVOICE_LINK = {
  businessId: "biz-1",
  documentType: "INVOICE",
  invoiceId: "inv-1",
};

function payRequest(body: unknown = { paymentMethod: "card" }) {
  return new NextRequest(`http://localhost/api/share/${TOKEN}/pay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const params = (token = TOKEN) => ({ params: Promise.resolve({ token }) });

function invoiceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    invoiceNumber: "INV-00001",
    currency: "GBP",
    status: "SENT",
    grandTotalPence: 120000n,
    clientId: "c-1",
    billToEmail: null,
    payments: [],
    client: { email: "client@example.com", name: "Jane" },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rateLimitHeaders.mockReturnValue(null);
  mocks.getClientIp.mockReturnValue("127.0.0.1");
  mocks.getShareLink.mockResolvedValue(INVOICE_LINK);
  mocks.findFirst.mockResolvedValue(invoiceRow());
  mocks.assertInvoicePayable.mockReturnValue(120000);
  mocks.startInvoicePayment.mockResolvedValue({
    url: "https://checkout.stripe.test/cs_1",
    sessionId: "cs_1",
    expiresAt: new Date(),
    amountPence: 120000,
  });
});

describe("POST /api/share/[token]/pay", () => {
  it("starts a card checkout for a payable invoice and ignores any client amount", async () => {
    const response = await POST(
      // A hostile amount in the body must never reach Stripe.
      payRequest({ paymentMethod: "card", amountPence: 1 }),
      params(),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.data.url).toBe("https://checkout.stripe.test/cs_1");
    expect(body.data.amountPence).toBe(120000);

    expect(mocks.startInvoicePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: "biz-1",
        clientId: "c-1",
        clientEmail: "client@example.com",
        successUrl: `https://app.test/s/${TOKEN}?paid=1#pay`,
        cancelUrl: `https://app.test/s/${TOKEN}?cancelled=1#pay`,
      }),
    );
    // No body-supplied amount is forwarded.
    expect(mocks.startInvoicePayment.mock.calls[0][0]).not.toHaveProperty("amountPence", 1);
  });

  it("prefers the invoice bill-to email over the client email", async () => {
    mocks.findFirst.mockResolvedValue(invoiceRow({ billToEmail: "accounts@example.com" }));
    await POST(payRequest(), params());
    expect(mocks.startInvoicePayment).toHaveBeenCalledWith(
      expect.objectContaining({ clientEmail: "accounts@example.com" }),
    );
  });

  it("rejects a share link that is not an invoice", async () => {
    mocks.getShareLink.mockResolvedValue({ ...INVOICE_LINK, documentType: "QUOTATION", invoiceId: null });
    const response = await POST(payRequest(), params());
    expect(response.status).toBe(404);
    expect(mocks.startInvoicePayment).not.toHaveBeenCalled();
  });

  it("404s when the invoice has since been deleted", async () => {
    mocks.findFirst.mockResolvedValue(null);
    const response = await POST(payRequest(), params());
    expect(response.status).toBe(404);
  });

  it("propagates the not-payable guard (paid/void/draft)", async () => {
    mocks.assertInvoicePayable.mockImplementation(() => {
      throw new ApiError("This invoice is already fully paid", 400);
    });
    const response = await POST(payRequest(), params());
    expect(response.status).toBe(400);
    expect(mocks.startInvoicePayment).not.toHaveBeenCalled();
  });

  it("rejects a non-card payment method on the public page", async () => {
    const response = await POST(payRequest({ paymentMethod: "bacs_debit" }), params());
    expect(response.status).toBe(400);
    expect(mocks.startInvoicePayment).not.toHaveBeenCalled();
  });

  it("returns the rate-limit response when throttled", async () => {
    const limited = new Response(JSON.stringify({ ok: false, error: "Too many requests" }), { status: 429 });
    mocks.rateLimitHeaders.mockReturnValue(limited);
    const response = await POST(payRequest(), params());
    expect(response.status).toBe(429);
    expect(mocks.getShareLink).not.toHaveBeenCalled();
  });
});
