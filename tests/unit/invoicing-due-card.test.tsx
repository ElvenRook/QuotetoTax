// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvoicingDueCard, type InvoicingDueItem } from "@/components/dashboard/InvoicingDueCard";

function item(overrides: Partial<InvoicingDueItem> = {}): InvoicingDueItem {
  return {
    quoteId: "q1",
    quoteNumber: "QT-00001-2026",
    title: "Kitchen rewire",
    clientName: "Doe Properties Ltd",
    grandTotalPence: 354000,
    completionDate: "2026-08-10",
    ...overrides,
  };
}

function jsonEnvelope(data: unknown, ok = true) {
  return {
    ok,
    headers: { get: () => null },
    json: async () => (ok ? { ok: true, data } : { ok: false, error: "Boom" }),
  };
}

describe("InvoicingDueCard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing when there is nothing due", () => {
    const { container } = render(<InvoicingDueCard items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders the due jobs with number, client, amount and completion date", () => {
    render(<InvoicingDueCard items={[item(), item({ quoteId: "q2", quoteNumber: "QT-00002-2026", title: "Bathroom refit", clientName: "Jane Doe", grandTotalPence: 150000, completionDate: "2026-08-12" })]} />);
    expect(screen.getByText(/Time to invoice/)).toBeTruthy();
    expect(screen.getByText(/Kitchen rewire/)).toBeTruthy();
    expect(screen.getByText(/QT-00001-2026.*Doe Properties Ltd.*completed 10 Aug 2026/)).toBeTruthy();
    expect(screen.getByText("£3,540.00")).toBeTruthy();
    expect(screen.getByText("£1,500.00")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Create invoice/ })).toHaveLength(2);
  });

  it("creates a job from the quote then invoices the job, and reports success", async () => {
    const user = userEvent.setup();
    const onInvoiced = vi.fn();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url) === "/api/quotations/q1/accept-to-job") {
        expect(init?.method).toBe("POST");
        return jsonEnvelope({ job: { id: "job-1" } });
      }
      if (String(url) === "/api/jobs/job-1/create-invoice") {
        expect(init?.method).toBe("POST");
        return jsonEnvelope({ invoiceId: "inv-1", invoiceNumber: "INV-00001-2026" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvoicingDueCard items={[item()]} onInvoiced={onInvoiced} />);

    await user.click(screen.getByRole("button", { name: /Create invoice/ }));
    await waitFor(() => expect(onInvoiced).toHaveBeenCalledWith("q1"));
    expect(screen.getByRole("button", { name: /Invoice created/ })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows an error and leaves the row actionable when creation fails", async () => {
    const user = userEvent.setup();
    const onInvoiced = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonEnvelope(null, false) as unknown as Response),
    );

    render(<InvoicingDueCard items={[item()]} onInvoiced={onInvoiced} />);

    await user.click(screen.getByRole("button", { name: /Create invoice/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(onInvoiced).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Create invoice/ })).toBeTruthy();
  });
});