// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { QuoteDto } from "@/server/quotations";
import { QuoteStatusActions } from "@/components/quote/QuoteStatusActions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

function quote(overrides: Record<string, unknown> = {}) {
  return {
    id: "q1",
    businessId: "b1",
    status: "ACCEPTED",
    startDate: null,
    completionDate: null,
    aiWarningsJson: null,
    sentAt: null,
    ...overrides,
  } as unknown as QuoteDto;
}

describe("QuoteStatusActions - Accept to job", () => {
  it("blocks Accept to job when no estimated start date is set", () => {
    render(<QuoteStatusActions quote={quote({ startDate: null })} />);

    expect(screen.getByRole("button", { name: /accept to job/i })).toBeDisabled();
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "An estimated start date in Details is required before you can accept this quotation to a job.",
    );
  });

  it("allows Accept to job when an estimated start date is set", () => {
    render(<QuoteStatusActions quote={quote({ startDate: "2026-09-01" })} />);

    expect(screen.getByRole("button", { name: /accept to job/i })).toBeEnabled();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("does not offer Accept to job before the quotation is accepted", () => {
    render(<QuoteStatusActions quote={quote({ status: "SENT", startDate: null })} />);

    expect(screen.queryByRole("button", { name: /accept to job/i })).not.toBeInTheDocument();
  });
});
