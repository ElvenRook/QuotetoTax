// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { clientApiMock } = vi.hoisted(() => ({ clientApiMock: vi.fn() }));

vi.mock("@/lib/client-api", () => ({
  clientApi: clientApiMock,
  errorMessage: (e: Error, fallback: string) => e?.message || fallback,
}));

import { ReceiptsPage } from "@/components/receipts/ReceiptsPage";

/**
 * Regression guard for "pick a file on /receipts and nothing happens".
 *
 * `useAsyncData` flips `loading` on every refetch and `useRefreshOnFocus`
 * refetches when the window regains focus — which is exactly what happens when
 * the OS file dialog closes. The page used to swap its whole tree for a
 * spinner while loading, detaching both hidden <input type="file"> elements
 * before the browser dispatched `change`, so the selected file was dropped
 * without any error. The upload UI must survive a background refetch.
 */
function pngFile() {
  return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "receipt.png", { type: "image/png" });
}

/** First GET resolves (initial data), later GETs hang until `release()`. */
function installHangingRefetch() {
  let release!: (value: { receipts: [] }) => void;
  const pending = new Promise<{ receipts: [] }>((resolve) => {
    release = resolve;
  });
  let getCalls = 0;

  clientApiMock.mockImplementation((url: string, init?: { method?: string }) => {
    if (init?.method === "POST") return Promise.resolve({ receipt: { id: "r1" } });
    if (url !== "/api/receipts") throw new Error(`Unexpected call: ${url}`);
    getCalls += 1;
    return getCalls === 1 ? Promise.resolve({ receipts: [] }) : pending;
  });

  return { release: () => release({ receipts: [] }), getCalls: () => getCalls };
}

describe("ReceiptsPage upload across background refetches", () => {
  beforeEach(() => {
    clientApiMock.mockReset();
  });

  it("keeps both file inputs mounted while a focus refetch is in flight", async () => {
    const { release, getCalls } = installHangingRefetch();

    render(<ReceiptsPage />);
    expect(await screen.findByRole("button", { name: "Choose file" })).toBeTruthy();

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(getCalls()).toBe(2));

    // Before the fix the spinner-only tree replaced the card here.
    expect(screen.getByRole("button", { name: "Choose file" })).toBeTruthy();
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(2);

    await act(async () => release());
    expect(screen.getByRole("button", { name: "Choose file" })).toBeTruthy();
  });

  it("still uploads a file chosen while a background refetch is in flight", async () => {
    const user = userEvent.setup();
    const { release, getCalls } = installHangingRefetch();

    render(<ReceiptsPage />);
    await screen.findByRole("button", { name: "Choose file" });

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(getCalls()).toBe(2));

    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept*="pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pngFile());

    await waitFor(() =>
      expect(clientApiMock).toHaveBeenCalledWith(
        "/api/receipts",
        expect.objectContaining({ method: "POST", body: expect.any(FormData) }),
      ),
    );

    await act(async () => release());
  });
});
