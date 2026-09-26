// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QuoteEditor } from "@/components/quote/QuoteEditor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  // Not on /quotations/new: the editor is interactive (post-create navigation).
  usePathname: () => "/",
}));

function serverQuote(overrides: Record<string, unknown> = {}) {
  return {
    id: "q1",
    businessId: "b1",
    clientId: null,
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
    client: null,
    lineItems: [],
    ...overrides,
  };
}

describe("QuoteEditor + SpecFieldsEditor integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("apply spec sheet -> fields editable -> edits round-trip through patch", async () => {
    const user = userEvent.setup();
    const patchCalls: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "PATCH" && String(url).includes("/api/quotations/q1")) {
        const body = JSON.parse(String(init?.body));
        // Server echoes back specJson/tradeType as parsed specFields.
        let specFields: unknown[] = [];
        if (typeof body.fields?.specJson === "string") {
          specFields = JSON.parse(body.fields.specJson);
        }
        return {
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              quote: serverQuote({
                tradeType: body.fields?.tradeType ?? null,
                specFields,
                specJson: body.fields?.specJson ?? null,
              }),
            },
          }),
        };
      }
      if (url === "/api/ai") {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              output: {
                tradeType: "Roofing & guttering",
                fields: [
                  { key: "roofAreaM2", label: "Roof area", type: "number", unit: "m²" },
                  { key: "scaffoldRequired", label: "Scaffold required", type: "boolean" },
                ],
              },
            },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const initial = serverQuote();
    render(<QuoteEditor initial={initial as never} />);

    // Wait for the editor to render (no create fetch needed since initial is set).
    expect(await screen.findByLabelText("Trade / category")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("Trade / category"), "roofing");
    await user.click(screen.getByRole("button", { name: "Draft spec sheet with AI" }));
    await waitFor(() => expect(screen.getByText("AI spec sheet — Roofing & guttering")).toBeTruthy());

    await user.click(screen.getByRole("button", { name: "Apply spec sheet" }));

    // The spec sheet section with editable rows should appear immediately.
    await waitFor(() => expect(screen.getByDisplayValue("Roof area")).toBeTruthy());

    // Type a value into the number field and blur.
    const valueInput = screen.getByLabelText("Roof area");
    await user.click(valueInput);
    await user.keyboard("40");
    fireEvent.blur(valueInput);

    await waitFor(() => {
      const calls = (fetchMock.mock.calls as Array<[string, RequestInit?]>).filter((c) => c[0] === "/api/quotations/q1");
      expect(calls.length).toBeGreaterThan(0);
      const lastPatch = JSON.parse(String(calls[calls.length - 1][1]?.body)) as { fields: { specJson: string } };
      const fields = JSON.parse(lastPatch.fields.specJson);
      expect(fields[0].value).toBe(40);
    });
    void patchCalls;
  });

  it("existing quote with missing details can navigate freely to Line items", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, data: { quote: serverQuote() } }) })));

    const initial = serverQuote({ description: "", siteAddressLine1: null, siteCity: null, sitePostcode: null });
    render(<QuoteEditor initial={initial as never} />);

    expect(await screen.findByLabelText("Job title")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "3. Line items" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("line-items-editor")).toBeTruthy();
  });

  it("new quote still enforces the mandatory details gate before leaving Details", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/quotations") return { ok: true, json: async () => ({ ok: true, data: { quote: serverQuote() } }) };
        return { ok: true, json: async () => ({ ok: true, data: {} }) };
      }),
    );

    render(<QuoteEditor />);

    expect(await screen.findByLabelText("Job title")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "3. Line items" }));

    expect(screen.getByRole("alert").textContent).toMatch(/Complete these required fields before continuing/);
    expect(screen.queryByTestId("line-items-editor")).toBeNull();
  });
});