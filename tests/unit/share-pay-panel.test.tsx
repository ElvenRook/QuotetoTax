// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SharePayPanel } from "@/components/share/SharePayPanel";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SharePayPanel", () => {
  it("shows the amount on the card button", () => {
    render(<SharePayPanel token="tok_abc" amountPence={123456} invoiceNumber="INV-00001" />);
    expect(screen.getByRole("button", { name: /pay £1,234.56 by card/i })).toBeInTheDocument();
    expect(screen.getByText(/INV-00001/)).toBeInTheDocument();
  });

  it("posts to the token-scoped pay endpoint", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, data: { url: "https://checkout.stripe.test/cs_1" } }),
    });

    const replaceSpy = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, href: original.href, assign: replaceSpy },
    });

    render(<SharePayPanel token="tok_abc" amountPence={1000} invoiceNumber="INV-1" />);
    await userEvent.click(screen.getByRole("button", { name: /pay £10.00 by card/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/share/tok_abc/pay");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ paymentMethod: "card" });

    Object.defineProperty(window, "location", { configurable: true, value: original });
  });

  it("surfaces a server error without navigating", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      headers: new Headers(),
      json: async () => ({ ok: false, error: "This invoice is already fully paid" }),
    });

    render(<SharePayPanel token="tok_abc" amountPence={1000} invoiceNumber="INV-1" />);
    await userEvent.click(screen.getByRole("button", { name: /pay £10.00 by card/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/already fully paid/i);
    expect(screen.getByRole("button", { name: /pay £10.00 by card/i })).toBeEnabled();
  });
});
