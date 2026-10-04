// @vitest-environment jsdom
/**
 * XeroSyncBadge (Phase C.1) — renders nothing until push is configured,
 * shows the right pill/action per sync state, and never lets a transport
 * failure take the page down.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { XeroSyncBadge } from "@/components/integrations/XeroSyncBadge";

let fetchMock: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;

function stateOf(
  status: "NOT_CONFIGURED" | "PENDING" | "SYNCED" | "ERROR",
  extra: Record<string, unknown> = {},
) {
  return {
    status,
    remoteId: null,
    lastError: null,
    lastPushedAt: null,
    updatedAt: null,
    ...extra,
  };
}

function envelope(data: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({ ok: true, data }),
  };
}

beforeEach(() => {
  fetchMock = vi.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

describe("XeroSyncBadge", () => {
  it("renders nothing while the flag/connection is off (ready: false)", async () => {
    fetchMock.mockResolvedValue(envelope({ ready: false, state: stateOf("NOT_CONFIGURED") }));
    render(<XeroSyncBadge entity="invoice" id="inv-1" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("xero-sync-badge")).toBeNull();
    expect(screen.queryByTestId("xero-sync-action")).toBeNull();
  });

  it("renders nothing when the status GET fails (transport failure = silent)", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    render(<XeroSyncBadge entity="invoice" id="inv-1" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("xero-sync-badge")).toBeNull();
  });

  it("offers Push to Xero when configured but never pushed, then shows SYNCED", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(envelope({ ready: true, state: stateOf("NOT_CONFIGURED") }))
      .mockResolvedValueOnce(
        envelope({
          ready: true,
          pushed: true,
          state: stateOf("SYNCED", {
            remoteId: "r-1",
            lastPushedAt: "2026-10-04T10:00:00.000Z",
          }),
        }),
      );

    render(<XeroSyncBadge entity="invoice" id="inv-1" />);
    expect(await screen.findByText("Not pushed to Xero")).toBeInTheDocument();

    const push = screen.getByRole("button", { name: "Push to Xero" });
    await user.click(push);

    expect(await screen.findByText("Synced to Xero")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Push to Xero" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, postInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(postInit.method).toBe("POST");
  });

  it("shows the ERROR pill with its message and a Retry action", async () => {
    fetchMock.mockResolvedValue(
      envelope({
        ready: true,
        state: stateOf("ERROR", { lastError: "Xero API error 422: validation failed" }),
      }),
    );
    render(<XeroSyncBadge entity="client" id="cli-1" />);

    const pill = await screen.findByText("Xero sync failed");
    expect(pill).toHaveAttribute("title", "Xero API error 422: validation failed");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("surfaces a transport failure on push as an inline alert (no crash)", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(envelope({ ready: true, state: stateOf("NOT_CONFIGURED") }))
      .mockRejectedValueOnce(new Error("boom"));

    render(<XeroSyncBadge entity="invoice" id="inv-1" />);
    const push = await screen.findByRole("button", { name: "Push to Xero" });
    await user.click(push);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server. Check your connection.",
    );
    expect(screen.getByTestId("xero-sync-badge")).toBeInTheDocument();
  });

  it("hides the push button on SYNCED (view-only state)", async () => {
    fetchMock.mockResolvedValue(
      envelope({ ready: true, state: stateOf("SYNCED", { remoteId: "r-9" }) }),
    );
    render(<XeroSyncBadge entity="invoice" id="inv-1" />);
    expect(await screen.findByText("Synced to Xero")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps a Retry button on PENDING (interrupted push)", async () => {
    fetchMock.mockResolvedValue(envelope({ ready: true, state: stateOf("PENDING") }));
    render(<XeroSyncBadge entity="invoice" id="inv-1" />);
    expect(await screen.findByText("Syncing to Xero…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
