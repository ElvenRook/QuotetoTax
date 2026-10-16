// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { ShareAcceptancePanel } from "@/components/share/ShareAcceptancePanel";

const baseProps = {
  documentType: "QUOTATION" as const,
  status: "SENT",
  customerAcceptedAt: null,
  customerDeclinedAt: null,
  customerDeclineReason: null,
  acceptedByName: null,
  termsAndConditions: null,
  showCancellationNotice: false,
  businessName: "Acme Plumbing",
  businessEmail: "acme@plumbing.test",
  businessAddress: "1 High Street, Bristol",
};

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, data: { status: "REJECTED" } }),
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("ShareAcceptancePanel", () => {
  it("shows the idle sign and decline actions", () => {
    render(<ShareAcceptancePanel token="tok123" {...baseProps} />);

    expect(screen.getByRole("button", { name: /sign & accept/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^decline$/i })).toBeInTheDocument();
  });

  it("shows the accepted banner with signer name and date", () => {
    render(
      <ShareAcceptancePanel
        token="tok123"
        {...baseProps}
        status="ACCEPTED"
        customerAcceptedAt="2026-09-17T10:00:00.000Z"
        acceptedByName="Alice Carter"
      />,
    );

    expect(screen.getByText(/this quotation has been accepted/i)).toBeInTheDocument();
    expect(screen.getByText(/accepted by Alice Carter/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sign & accept/i })).not.toBeInTheDocument();
  });

  it("shows the declined banner with the reason", () => {
    render(
      <ShareAcceptancePanel
        token="tok123"
        {...baseProps}
        status="REJECTED"
        customerDeclinedAt="2026-09-18T10:00:00.000Z"
        customerDeclineReason="Out of budget"
      />,
    );

    expect(screen.getByText(/this quotation has been declined/i)).toBeInTheDocument();
    expect(screen.getByText(/Reason: Out of budget/)).toBeInTheDocument();
  });

  it("declines through an overridden endpoint and reports success", async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();

    render(
      <ShareAcceptancePanel
        documentType="QUOTATION"
        status="SENT"
        customerAcceptedAt={null}
        customerDeclinedAt={null}
        customerDeclineReason={null}
        acceptedByName={null}
        termsAndConditions={null}
        showCancellationNotice={false}
        businessName="Acme Plumbing"
        businessEmail={null}
        businessAddress={null}
        signEndpoint="/api/portal/quotes/q1/sign"
        declineEndpoint="/api/portal/quotes/q1/decline"
        onSuccess={onSuccess}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^decline$/i }));
    await user.type(screen.getByPlaceholderText(/reason for declining/i), "Too expensive");
    await user.click(screen.getByRole("button", { name: /confirm decline/i }));

    await waitFor(() => expect(screen.getByText(/quotation declined/i)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/portal/quotes/q1/decline",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as { reason?: string };
    expect(body.reason).toBe("Too expensive");
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("defaults to the share-link endpoint built from the token", async () => {
    const user = userEvent.setup();

    render(<ShareAcceptancePanel token="tok123" {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /^decline$/i }));
    await user.click(screen.getByRole("button", { name: /confirm decline/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/share/tok123/decline");
  });

  it("opens the sign form and validates a missing signature before posting", async () => {
    const user = userEvent.setup();

    render(
      <ShareAcceptancePanel
        documentType="QUOTATION"
        status="SENT"
        customerAcceptedAt={null}
        customerDeclinedAt={null}
        customerDeclineReason={null}
        acceptedByName={null}
        termsAndConditions={null}
        showCancellationNotice={false}
        businessName="Acme Plumbing"
        businessEmail={null}
        businessAddress={null}
        signEndpoint="/api/portal/quotes/q1/sign"
        declineEndpoint="/api/portal/quotes/q1/decline"
      />,
    );

    await user.click(screen.getByRole("button", { name: /sign & accept/i }));
    await user.type(screen.getByPlaceholderText(/type your full name/i), "Alice Carter");
    await user.click(screen.getByRole("button", { name: /sign & confirm/i }));

    expect(await screen.findByText(/please draw your signature to accept/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders identical first-pass HTML with and without a #sign hash (hydration safety)", () => {
    window.location.hash = "#sign";
    const withHash = renderToString(<ShareAcceptancePanel token="tok123" {...baseProps} />);
    window.location.hash = "";
    const withoutHash = renderToString(<ShareAcceptancePanel token="tok123" {...baseProps} />);

    expect(withHash).toBe(withoutHash);
    expect(withHash).toContain("flex flex-col gap-3 sm:flex-row");
  });

  it("opens the accept form after mount when the link carries a #sign hash", async () => {
    window.location.hash = "#sign";
    render(<ShareAcceptancePanel token="tok123" {...baseProps} />);

    expect(await screen.findByPlaceholderText(/type your full name/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sign & accept/i })).not.toBeInTheDocument();
  });
});
