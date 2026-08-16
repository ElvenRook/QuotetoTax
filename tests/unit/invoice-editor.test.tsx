// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), back: vi.fn(), push: vi.fn() }),
}));

function ok(body: unknown) {
  return { ok: true, json: async () => ({ ok: true, data: body }) };
}

function serverInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "i1",
    businessId: "b1",
    clientId: null,
    sourceQuotationId: null,
    invoiceNumber: "INV-00001",
    status: "DRAFT",
    title: "Invoice title",
    description: "",
    currency: "GBP",
    clientIsBusiness: true,
    isVatRegistered: true,
    vatNumber: null,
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
    netSubtotalPence: 0,
    vatAmountPence: 0,
    grandTotalPence: 0,
    isComputed: false,
    aiWarningsJson: null,
    revision: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    paidPence: 0,
    outstandingPence: 0,
    client: null,
    sourceQuotation: null,
    lineItems: [],
    payments: [],
    ...overrides,
  };
}

describe("InvoiceEditor AI review gate", () => {
  it("shows the review banner, blocks sending, and clears after review", async () => {
    const user = userEvent.setup();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        if (method === "GET" && String(url).endsWith("/api/invoices/i1")) {
          return ok({
            invoice: serverInvoice({ aiWarningsJson: JSON.stringify(["AI-drafted content — review before sending."]) }),
          });
        }
        if (method === "POST" && String(url).endsWith("/review-ai")) {
          return ok({ invoice: serverInvoice() });
        }
        throw new Error(`Unexpected fetch: ${url} ${method}`);
      }),
    );

    render(<InvoiceEditor invoiceId="i1" />);

    await screen.findByRole("button", { name: "Send invoice" });

    const banner = await screen.findByTestId("ai-review-banner");
    expect(banner.textContent).toMatch(/needs your review/);

    const sendButton = screen.getByRole("button", { name: "Send invoice" }) as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);
    expect(screen.getByTestId("invoice-ai-pending-note")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /I've reviewed and verified this content/ }));

    await waitFor(() => expect(screen.queryByTestId("ai-review-banner")).toBeNull());
    expect((screen.getByRole("button", { name: "Send invoice" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("does not show the review banner or block sending when there is no pending AI content", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/api/invoices/i1")) return ok({ invoice: serverInvoice() });
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    render(<InvoiceEditor invoiceId="i1" />);

    await screen.findByRole("button", { name: "Send invoice" });

    expect(screen.queryByTestId("ai-review-banner")).toBeNull();
    expect(screen.queryByTestId("invoice-ai-pending-note")).toBeNull();
    expect((screen.getByRole("button", { name: "Send invoice" }) as HTMLButtonElement).disabled).toBe(false);
  });
});