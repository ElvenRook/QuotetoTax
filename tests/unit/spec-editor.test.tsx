// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SpecFieldsEditor } from "@/components/quote/SpecFieldsEditor";
import type { QuoteDto } from "@/server/quotations";

function makeQuote(overrides: Partial<QuoteDto> = {}): QuoteDto {
  return {
    id: "q1",
    businessId: "b1",
    clientId: null,
    quoteNumber: "QT-00001-2026",
    status: "DRAFT",
    sourceQuotationId: null,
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
    createdById: "u1",
    createdBy: { id: "u1", name: "Test User", email: "test@example.com" },
    updatedByUserId: null,
    updatedByUser: null,
    assignedToId: null,
    assignedTo: null,
    client: null,
    lineItems: [],
    earlyStartConsent: false,
    earlyStartConsentAt: null,
    earlyStartConsentIp: null,
    depositPercentBp: null,
    paymentScheduleJson: null,
    ...overrides,
  };
}

describe("SpecFieldsEditor interaction", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the trade select and can draft a spec sheet from AI", async () => {
    const onPatch = vi.fn();
    render(<SpecFieldsEditor quote={makeQuote()} onPatch={onPatch} />);

    const select = screen.getByLabelText("Trade / category");
    await userEvent.selectOptions(select, "roofing");
    expect(select).toHaveValue("roofing");

    const fetchMock = vi.fn().mockResolvedValue({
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
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Draft spec sheet with AI" }));

    await waitFor(() => expect(screen.getByText("AI spec sheet — Roofing & guttering")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/ai", expect.anything());
  });

  it("applies the draft and renders editable fields that persist through onPatch", async () => {
    const onPatch = vi.fn();
    render(<SpecFieldsEditor quote={makeQuote()} onPatch={onPatch} />);

    await userEvent.selectOptions(screen.getByLabelText("Trade / category"), "roofing");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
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
      }),
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Draft spec sheet with AI" }));
    await waitFor(() => expect(screen.getByText("AI spec sheet — Roofing & guttering")).toBeTruthy());

    await user.click(screen.getByRole("button", { name: "Apply spec sheet" }));
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({ tradeType: "roofing" }),
    );

    const appliedCall = onPatch.mock.calls[onPatch.mock.calls.length - 1][0] as Record<string, unknown>;
    expect(typeof appliedCall.specJson).toBe("string");
    const fields = JSON.parse(appliedCall.specJson as string);
    expect(fields).toHaveLength(2);

    // Now simulate the parent applying the patch: re-render with specFields set.
    onPatch.mockClear();
    const { rerender } = render(
      <SpecFieldsEditor
        quote={makeQuote({
          tradeType: "roofing",
          specFields: JSON.parse(appliedCall.specJson as string),
        })}
        onPatch={onPatch}
      />,
    );
    rerender(
      <SpecFieldsEditor
        quote={makeQuote({
          tradeType: "roofing",
          specFields: JSON.parse(appliedCall.specJson as string),
        })}
        onPatch={onPatch}
      />,
    );

    expect(screen.getByDisplayValue("Roof area")).toBeTruthy();

    const labelInput = screen.getByDisplayValue("Roof area");
    await user.click(labelInput);
    await user.keyboard("X");
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({ tradeType: "roofing" }),
    );
  });

  it("value edits on a number field are editable via the buffered input", async () => {
    const onPatch = vi.fn();
    render(
      <SpecFieldsEditor
        quote={makeQuote({
          tradeType: "roofing",
          specFields: [
            { key: "roofAreaM2", label: "Roof area", type: "number", unit: "m²" },
          ],
        })}
        onPatch={onPatch}
      />,
    );

    const valueInput = screen.getByLabelText("Roof area");
    await userEvent.click(valueInput);
    await userEvent.keyboard("40");
    fireEvent.blur(valueInput);

    expect(onPatch).toHaveBeenCalled();
    const lastCall = onPatch.mock.calls[onPatch.mock.calls.length - 1][0] as Record<string, unknown>;
    const fields = JSON.parse(lastCall.specJson as string);
    expect(fields[0].value).toBe(40);
  });
});
