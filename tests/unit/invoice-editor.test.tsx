// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), back: vi.fn(), push: vi.fn() }),
}));

const mockToast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock("@/lib/use-toast", () => ({
  useToast: () => mockToast,
}));

beforeEach(() => {
  mockToast.success.mockClear();
  mockToast.error.mockClear();
});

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

describe("InvoiceEditor revise flow", () => {
  it("revises a sent invoice: enters edit mode, patches with revise, and emails the updated PDF", async () => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        calls.push({ url: String(url), method, body: init?.body ? String(init.body) : undefined });
        if (method === "GET" && String(url).endsWith("/api/invoices/i1")) {
          return ok({ invoice: serverInvoice({ status: "SENT", revision: 1 }) });
        }
        if (method === "PATCH" && String(url).endsWith("/api/invoices/i1")) {
          return ok({ invoice: serverInvoice({ status: "SENT", revision: 2 }) });
        }
        if (method === "POST" && String(url).endsWith("/email")) {
          return ok({ emailRecord: { status: "SENT", id: "e1" } });
        }
        throw new Error(`Unexpected fetch: ${url} ${method}`);
      }),
    );

    render(<InvoiceEditor invoiceId="i1" />);

    await user.click(await screen.findByRole("button", { name: "Revise invoice" }));

    expect(await screen.findByTestId("revise-banner")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send invoice" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save & send updated invoice" }));

    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.body).toContain('"revise":true');
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/email"))).toBe(true);
    const email = calls.find((c) => c.method === "POST" && c.url.endsWith("/email"))!;
    expect(email.body).toContain("revised amount");
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Updated invoice emailed to the client."));
  });

  it("does not offer a revise action on a draft invoice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/api/invoices/i1")) return ok({ invoice: serverInvoice() });
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    render(<InvoiceEditor invoiceId="i1" />);

    await screen.findByRole("button", { name: "Send invoice" });
    expect(screen.queryByRole("button", { name: "Revise invoice" })).toBeNull();
  });
});