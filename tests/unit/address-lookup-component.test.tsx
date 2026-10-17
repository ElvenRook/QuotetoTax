// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClientForm } from "@/components/clients/ClientForm";
import type { ClientFormValues } from "@/lib/client-form-values";

const router = { push: vi.fn(), back: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

const mockToast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock("@/lib/use-toast", () => ({
  useToast: () => mockToast,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function ok(body: unknown) {
  return { ok: true, json: async () => ({ ok: true, data: body }) };
}

const empty: ClientFormValues = {
  name: "",
  companyName: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  county: "",
  postcode: "",
  phone: "",
  mobile: "",
  email: "",
  website: "",
  vatNumber: "",
  notes: "",
  portalEnabled: false,
  emailChaserOptOut: false,
  smsChaserOptOut: false,
  customValues: {},
  teamIds: [],
};

const candidate = {
  line1: "10 Downing Street",
  line2: "Westminster",
  city: "London",
  county: "Greater London",
  postcode: "SW1A 2AA",
  label: "10 Downing Street, Westminster, London, SW1A 2AA",
  source: "nominatim",
};

describe("ClientForm address autofill", () => {
  it("searches, shows attribution, and fills address fields from a picked candidate", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) => {
      expect(String(url)).toContain("/api/address-search?q=10%20Downing");
      return ok({ results: [candidate] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ClientForm initial={empty} onSaved={vi.fn()} />);

    await user.type(screen.getByLabelText("Search address or postcode"), "10 Downing");
    await user.click(screen.getByRole("button", { name: "Find address" }));

    await user.click(await screen.findByRole("button", { name: /10 Downing Street/ }));

    expect(screen.getByLabelText(/Address line 1/)).toHaveValue("10 Downing Street");
    expect(screen.getByLabelText(/^City/)).toHaveValue("London");
    expect(screen.getByLabelText(/^County/)).toHaveValue("Greater London");
    expect(screen.getByLabelText(/^Postcode/)).toHaveValue("SW1A 2AA");
    expect(mockToast.success).toHaveBeenCalledWith("Address filled in — check it before saving.");
    expect(screen.getByText(/© OpenStreetMap contributors/i)).toBeInTheDocument();
    // Nothing saved until submit
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows a graceful empty state for no matches", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ok({ results: [] })),
    );

    render(<ClientForm initial={empty} onSaved={vi.fn()} />);

    await user.type(screen.getByLabelText("Search address or postcode"), "nowhere");
    await user.click(screen.getByRole("button", { name: "Find address" }));

    expect(
      await screen.findByText("No matches — keep typing the address manually."),
    ).toBeInTheDocument();
  });

  it("keeps manual typing available when the search fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    render(<ClientForm initial={empty} onSaved={vi.fn()} />);

    await user.type(screen.getByLabelText("Search address or postcode"), "10 Downing");
    await user.click(screen.getByRole("button", { name: "Find address" }));

    expect(await screen.findByText(/keep typing/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Address line 1/)).toBeEnabled();
  });

  it("Enter in the search box searches instead of submitting the form", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ok({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const onSaved = vi.fn();
    render(<ClientForm initial={empty} onSaved={onSaved} />);

    await user.type(screen.getByLabelText("Search address or postcode"), "10 Downing{Enter}");

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("fills city/county on postcode blur without overwriting typed values", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) => {
      expect(String(url)).toContain("/api/address-search?q=BS1%204DJ");
      return ok({
        results: [
          {
            line1: "",
            line2: null,
            city: "Bristol, City of",
            county: null,
            postcode: "BS1 4DJ",
            label: "BS1 4DJ, Bristol, City of",
            source: "postcodes-io",
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ClientForm initial={empty} onSaved={vi.fn()} />);

    await user.type(screen.getByLabelText(/Address line 1/), "Manual street");
    await user.type(screen.getByLabelText(/^Postcode/), "BS1 4DJ");
    await user.tab(); // blur postcode

    await waitFor(() => expect(screen.getByLabelText(/^City/)).toHaveValue("Bristol, City of"));
    expect(screen.getByLabelText(/Address line 1/)).toHaveValue("Manual street");
    expect(screen.getByLabelText(/^Postcode/)).toHaveValue("BS1 4DJ");
  });

  it("does not call the API on postcode blur for a partial postcode", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ok({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);

    render(<ClientForm initial={empty} onSaved={vi.fn()} />);

    await user.type(screen.getByLabelText(/^Postcode/), "SW1A");
    await user.tab();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
