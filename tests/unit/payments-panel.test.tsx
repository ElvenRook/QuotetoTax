// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaymentsPanel } from "@/components/invoices/PaymentsPanel";
import type { InvoiceDto } from "@/server/invoices";

function ok(body: unknown) {
  return { ok: true, json: async () => ({ ok: true, data: body }) };
}

function serverInvoice(overrides: Record<string, unknown> = {}): InvoiceDto {
  return {
    id: "i1",
    businessId: "b1",
    clientId: "c1",
    sourceQuotationId: null,
    type: "INVOICE",
    creditNoteOfId: null,
    creditNoteReason: null,
    invoiceNumber: "INV-00001",
    status: "SENT",
    title: "Invoice title",
    description: "",
    currency: "GBP",
    clientIsBusiness: true,
    isVatRegistered: true,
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
    cisDeductionRate: 2000,
    cisVatWouldHaveBeenPence: null,
    statutoryInterestBaseRateBp: 0,
    paymentTerms: "",
    paymentDueDays: 30,
    issuedAt: "2026-01-05",
    dueAt: "2026-02-04",
    sentAt: "2026-01-05T10:00:00.000Z",
    paidAt: null,
    voidedAt: null,
    voidReason: null,
    netSubtotalPence: 40000,
    vatAmountPence: 8000,
    grandTotalPence: 48000,
    isComputed: false,
    aiWarningsJson: null,
    revision: 1,
    createdAt: "2026-01-05T10:00:00.000Z",
    updatedAt: "2026-01-05T10:00:00.000Z",
    createdById: "u1",
    createdBy: { id: "u1", name: "Test User", email: "test@example.com" },
    updatedByUserId: null,
    updatedByUser: null,
    assignedToId: null,
    assignedTo: null,
    paidPence: 0,
    outstandingPence: 48000,
    client: {
      id: "c1",
      name: "Client",
      companyName: null,
      email: "client@example.com",
      phone: null,
      addressLine1: null,
      addressLine2: null,
      city: null,
      county: null,
      postcode: null,
    },
    sourceQuotation: null,
    creditNoteOfNumber: null,
    creditNotes: [],
    lineItems: [],
    payments: [],
    ...overrides,
  } as InvoiceDto;
}

describe("PaymentsPanel", () => {
  it("disables Record payment until an amount is entered", () => {
    render(<PaymentsPanel invoice={serverInvoice()} onUpdated={vi.fn()} />);

    const btn = screen.getByRole("button", { name: "Record payment" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(screen.getByText(/£480\.00 still outstanding/)).toBeTruthy();
  });

  it("records a payment via POST and reports the updated invoice", async () => {
    const user = userEvent.setup();
    const onUpdated = vi.fn();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toBe("/api/invoices/i1/payments");
      expect(init?.method).toBe("POST");
      const body = JSON.parse(String(init?.body));
      expect(body.amountPence).toBe(10000);
      expect(body.method).toBe("BANK_TRANSFER");
      return ok({
        invoice: serverInvoice({
          payments: [
            {
              id: "p1",
              amountPence: 10000,
              method: "BANK_TRANSFER",
              reference: null,
              notes: null,
              receivedAt: "2026-01-06T10:00:00.000Z",
            },
          ],
          outstandingPence: 38000,
        }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PaymentsPanel invoice={serverInvoice()} onUpdated={onUpdated} />);

    const amount = screen.getByLabelText("Payment amount");
    await user.click(amount);
    await user.type(amount, "100");
    fireEvent.blur(amount);

    const btn = screen.getByRole("button", { name: "Record payment" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    await user.click(btn);

    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(onUpdated.mock.calls[0][0].payments).toHaveLength(1);
  });

  it("deletes a payment after confirmation", async () => {
    const user = userEvent.setup();
    const onUpdated = vi.fn();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toBe("/api/invoices/i1/payments");
      expect(init?.method).toBe("DELETE");
      const body = JSON.parse(String(init?.body));
      expect(body.paymentId).toBe("p1");
      return ok({ invoice: serverInvoice({ payments: [], outstandingPence: 48000 }) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <PaymentsPanel
        invoice={serverInvoice({
          payments: [
            {
              id: "p1",
              amountPence: 10000,
              method: "BANK_TRANSFER",
              reference: null,
              notes: null,
              receivedAt: "2026-01-06T10:00:00.000Z",
            },
          ],
          outstandingPence: 38000,
        })}
        onUpdated={onUpdated}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete payment" }));

    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(onUpdated.mock.calls[0][0].payments).toHaveLength(0);
  });
});