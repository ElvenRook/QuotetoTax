// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { clientApi } from "@/lib/client-api";

vi.mock("@/lib/client-api", () => ({
  clientApi: vi.fn(),
  errorMessage: (e: Error) => e.message,
}));

const onSelect = vi.fn();
const onClear = vi.fn();

beforeEach(() => {
  onSelect.mockReset();
  onClear.mockReset();
  vi.mocked(clientApi).mockReset();
});

describe("ClientPicker phone handling", () => {
  it("quick-adds a client with a phone number and selects it", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({
      client: { id: "c1", name: "Jane Doe", companyName: null, email: null, phone: "+44 7700 900123" },
    } as never);

    render(<ClientPicker value={null} onSelect={onSelect} onClear={onClear} />);
    await user.click(screen.getByRole("button", { name: "Select a client" }));
    await user.click(screen.getByRole("button", { name: /Add a new client/ }));

    await user.type(screen.getByLabelText("Client name"), "Jane Doe");
    await user.type(screen.getByLabelText("Client phone"), "+44 7700 900123");
    await user.click(screen.getByRole("button", { name: "Add and select" }));

    expect(clientApi).toHaveBeenCalledWith(
      "/api/clients",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("+44 7700 900123"),
      }),
    );
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", phone: "+44 7700 900123" }));
  });

  it("quick-add without a phone selects the client with a null phone", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({
      client: { id: "c2", name: "Bob", companyName: null, email: null, phone: null },
    } as never);

    render(<ClientPicker value={null} onSelect={onSelect} onClear={onClear} />);
    await user.click(screen.getByRole("button", { name: "Select a client" }));
    await user.click(screen.getByRole("button", { name: /Add a new client/ }));
    await user.type(screen.getByLabelText("Client name"), "Bob");
    await user.click(screen.getByRole("button", { name: "Add and select" }));

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "c2", phone: null }));
  });

  it("shows an inline add-phone field for a selected client without a phone", async () => {
    const user = userEvent.setup();
    const value: PickableClient = { id: "c1", name: "Jane Doe", companyName: null, email: null, phone: null };
    vi.mocked(clientApi).mockResolvedValue({
      client: { ...value, phone: "+44 7700 900123" },
    } as never);

    render(<ClientPicker value={value} onSelect={onSelect} onClear={onClear} />);
    await user.type(screen.getByLabelText("Client phone"), "+44 7700 900123");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(clientApi).toHaveBeenCalledWith(
      "/api/clients/c1",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining("+44 7700 900123"),
      }),
    );
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", phone: "+44 7700 900123" }));
  });

  it("shows the phone (not the add field) for a selected client that has one", () => {
    const value: PickableClient = { id: "c1", name: "Jane Doe", companyName: null, email: null, phone: "+44 7700 900123" };
    render(<ClientPicker value={value} onSelect={onSelect} onClear={onClear} />);

    expect(screen.getByText("+44 7700 900123")).toBeTruthy();
    expect(screen.queryByLabelText("Client phone")).toBeNull();
  });

  it("does not call the API when saving an empty phone", async () => {
    const user = userEvent.setup();
    const value: PickableClient = { id: "c1", name: "Jane Doe", companyName: null, email: null, phone: null };

    render(<ClientPicker value={value} onSelect={onSelect} onClear={onClear} />);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter a phone number.")).toBeTruthy();
    expect(clientApi).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });
});