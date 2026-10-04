// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { QuoteDto } from "@/server/quotations";
import { QuoteStatusActions } from "@/components/quote/QuoteStatusActions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

const clientApiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client-api", () => ({
  clientApi: clientApiMock,
  errorMessage: (_e: unknown, fallback: string) => fallback,
  NETWORK_ERROR_MESSAGE: "Could not reach the server. Check your connection.",
  ClientApiError: class ClientApiError extends Error {
    status: number;
    constructor(message: string, status = 0) {
      super(message);
      this.status = status;
    }
  },
  logClientError: vi.fn(),
  fieldErrors: () => null,
}));

beforeEach(() => {
  vi.clearAllMocks();
  clientApiMock.mockResolvedValue({ reminders: [] });
});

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

  it("does not fetch follow-up schedules unless the quote is SENT", async () => {
    render(<QuoteStatusActions quote={quote({ status: "ACCEPTED" })} />);

    await waitFor(() => expect(clientApiMock).not.toHaveBeenCalled());
  });

  it("shows the automated follow-up schedule for SENT quotes", async () => {
    clientApiMock.mockResolvedValue({
      reminders: [
        { status: "COMPLETED", nextSendAt: "2026-09-10T00:00:00.000Z", sentCount: 3, maxReminders: 3 },
        { status: "ACTIVE", nextSendAt: "2026-09-17T00:00:00.000Z", sentCount: 1, maxReminders: 3 },
      ],
    });

    render(<QuoteStatusActions quote={quote({ status: "SENT" })} />);

    expect(clientApiMock).toHaveBeenCalledWith("/api/quotations/q1/reminders");
    await waitFor(() =>
      expect(screen.getByTestId("followup-schedule-note")).toHaveTextContent(
        "Automatic follow-up 1/3 scheduled for 17 Sept 2026.",
      ),
    );
  });
});
