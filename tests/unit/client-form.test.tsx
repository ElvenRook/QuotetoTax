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
  mockToast.success.mockClear();
  mockToast.error.mockClear();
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

describe("ClientForm", () => {
  it("creates a client via POST and calls onSaved with the new id", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toBe("/api/clients");
      expect(init?.method).toBe("POST");
      const body = JSON.parse(String(init?.body));
      expect(body.name).toBe("Ada Lovelace");
      expect(body.emailChaserOptOut).toBe(false);
      return ok({ client: { id: "c9" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ClientForm initial={empty} onSaved={onSaved} />);

    await user.type(screen.getByLabelText("Client name"), "Ada Lovelace");
    await user.click(screen.getByRole("button", { name: "Add client" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("c9"));
  });

  it("rejects an empty name without calling the API", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => {
      throw new Error("should not fetch");
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ClientForm initial={empty} onSaved={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Add client" }));

    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("Please enter the client's name."));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("updates an existing client via PATCH and redirects to the list", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toBe("/api/clients/c1");
      expect(init?.method).toBe("PATCH");
      const body = JSON.parse(String(init?.body));
      expect(body.name).toBe("Bob Builder");
      return ok({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ClientForm clientId="c1" initial={{ ...empty, name: "Bob Builder" }} />);

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/clients"));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("renders custom fields and sends their values", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toBe("/api/clients");
      const body = JSON.parse(String(init?.body));
      expect(body.name).toBe("Ada Lovelace");
      expect(body.customValues).toEqual({ "cf-facebook": "facebook.com/ada" });
      return ok({ client: { id: "c9" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ClientForm
        initial={empty}
        customFields={[{ id: "cf-facebook", name: "Facebook page", type: "LINK" }]}
        onSaved={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("Client name"), "Ada Lovelace");
    await user.type(screen.getByLabelText(/Facebook page/), "facebook.com/ada");
    await user.click(screen.getByRole("button", { name: "Add client" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});