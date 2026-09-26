// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QuoteEditor } from "@/components/quote/QuoteEditor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/quotations/q1",
}));

function serverQuote(overrides: Record<string, unknown> = {}) {
  return {
    id: "q1",
    businessId: "b1",
    clientId: "c1",
    quoteNumber: "QT-00001-2026",
    status: "DRAFT",
    title: "Test",
    description: "",
    tradeType: null,
    specFields: [],
    siteAddressLine1: null,
    siteAddressLine2: null,
    siteCity: null,
    sitePostcode: null,
    siteContact: null,
    startDate: null,
    completionDate: null,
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
    paymentTerms: "",
    validityDays: 30,
    validUntil: null,
    summary: null,
    scopeOfWork: null,
    scheduleJson: null,
    methodStatement: null,
    riskAssessmentJson: null,
    assumptionsJson: null,
    exclusionsJson: null,
    aiWarningsJson: null,
    labourSubtotalPence: null,
    materialSubtotalPence: null,
    equipmentSubtotalPence: null,
    subcontractorSubtotalPence: null,
    travelSubtotalPence: null,
    disposalSubtotalPence: null,
    otherSubtotalPence: null,
    markupTotalPence: null,
    overheadPence: null,
    contingencyPence: null,
    discountPence: null,
    netSubtotalPence: null,
    vatAmountPence: null,
    grandTotalPence: null,
    estimatedProfitPence: null,
    estimateProfitMarginBp: null,
    isComputed: false,
    revision: 1,
    issuedAt: null,
    sentAt: null,
    acceptedAt: null,
    rejectedAt: null,
    expiredAt: null,
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    client: { id: "c1", name: "Client", companyName: null, email: "client@example.com", phone: null },
    lineItems: [],
    ...overrides,
  };
}

describe("QuoteEditor AI review gate", () => {
  it("shows the review banner, blocks email send, and clears after review", async () => {
    const user = userEvent.setup();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        if (method === "PATCH" && String(url).includes("/api/quotations/q1")) {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              data: { quote: serverQuote({ aiWarningsJson: JSON.stringify(["AI-drafted content — review before sending."]) }) },
            }),
          };
        }
        if (method === "POST" && String(url).endsWith("/review-ai")) {
          return { ok: true, json: async () => ({ ok: true, data: { quote: serverQuote() } }) };
        }
        throw new Error(`Unexpected fetch: ${url} ${method}`);
      }),
    );

    const initial = serverQuote({ aiWarningsJson: JSON.stringify(["AI-drafted content — review before sending."]) });
    render(<QuoteEditor initial={initial as never} />);

    expect(await screen.findByLabelText("Job title")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "6. Review" }));

    const banner = await screen.findByTestId("ai-review-banner");
    expect(banner.textContent).toMatch(/needs your review/);

    // Email send is disabled while AI content is pending review (recipient is set).
    const sendButton = screen.getByRole("button", { name: "Send email" }) as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: /I've reviewed and verified this content/ }));

    await waitFor(() => expect(screen.queryByTestId("ai-review-banner")).toBeNull());
  });

  it("does not show the review banner when there is no pending AI content", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    render(<QuoteEditor initial={serverQuote() as never} />);

    expect(await screen.findByLabelText("Job title")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "6. Review" }));

    expect(screen.queryByTestId("ai-review-banner")).toBeNull();
  });
});