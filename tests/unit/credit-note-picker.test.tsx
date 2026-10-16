// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { NewCreditNotePicker } from "@/components/credit-notes/NewCreditNotePicker";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function makeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    invoiceNumber: "INV-00042-2026",
    type: "INVOICE",
    status: "PAID",
    title: "Boiler replacement",
    billToName: "Jane Doe",
    grandTotalPence: 125000,
    paidAt: "2026-09-10T00:00:00.000Z",
    issuedAt: "2026-09-01T00:00:00.000Z",
    createdAt: "2026-09-01T00:00:00.000Z",
    client: { id: "c1", name: "Jane Doe", companyName: null },
    ...overrides,
  };
}

function stubFetch(items: unknown[], total = items.length) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, data: { items, total, page: 1, limit: 50 } }),
    })),
  );
}

describe("NewCreditNotePicker", () => {
  it("lists paid invoices linking to the credit-note form with the invoice params", async () => {
    stubFetch([
      makeInvoice(),
      makeInvoice({
        id: "inv-2",
        invoiceNumber: "INV-00043-2026",
        title: "Bathroom refit",
        client: { id: "c2", name: "Acme Ltd", companyName: "Acme Ltd" },
      }),
    ]);

    render(<NewCreditNotePicker />);

    expect(await screen.findByText("INV-00042-2026")).toBeTruthy();
    expect(screen.getByText("INV-00043-2026")).toBeTruthy();

    const link = screen.getByRole("link", { name: /INV-00042-2026/ });
    expect(link.getAttribute("href")).toBe(
      "/credit-notes/new?invoiceId=inv-1&invoiceNumber=INV-00042-2026",
    );
  });

  it("filters the list with the search box", async () => {
    const user = userEvent.setup();
    stubFetch([
      makeInvoice(),
      makeInvoice({
        id: "inv-2",
        invoiceNumber: "INV-00043-2026",
        title: "Bathroom refit",
        client: { id: "c2", name: "Acme Ltd", companyName: "Acme Ltd" },
      }),
    ]);

    render(<NewCreditNotePicker />);
    expect(await screen.findByText("INV-00042-2026")).toBeTruthy();

    await user.type(screen.getByLabelText("Search paid invoices"), "Bathroom");

    await waitFor(() => expect(screen.queryByText("INV-00042-2026")).toBeNull());
    expect(screen.getByText("INV-00043-2026")).toBeTruthy();
  });

  it("shows an explanatory empty state when there are no paid invoices", async () => {
    stubFetch([]);

    render(<NewCreditNotePicker />);

    expect(await screen.findByText("No paid invoices yet")).toBeTruthy();
    expect(
      screen.getByText(/credit notes can only be created against paid invoices/i),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
