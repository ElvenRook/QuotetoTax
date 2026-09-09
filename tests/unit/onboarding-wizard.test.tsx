// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OnboardingPage from "@/app/onboarding/page";
import { clientApi } from "@/lib/client-api";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

vi.mock("@/lib/client-api", () => ({
  clientApi: vi.fn(),
  errorMessage: () => "Something went wrong creating your business.",
}));

beforeEach(() => {
  vi.mocked(clientApi).mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
});

describe("OnboardingPage wizard", () => {
  it("shows the welcome splash first, then the business-details form", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);

    expect(screen.getByRole("heading", { name: "Welcome to Quotation Master" })).toBeTruthy();
    expect(screen.queryByLabelText("Business name")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Get started/ }));
    expect(screen.getByRole("heading", { name: "Your business details" })).toBeTruthy();
    expect(screen.getByLabelText("Business name")).toBeTruthy();
  });

  it("submits the business details, then offers the first-client step", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));

    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));

    expect(clientApi).toHaveBeenCalledWith(
      "/api/onboarding/setup",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("ACME Electrical Ltd"),
      }),
    );
    expect(await screen.findByRole("heading", { name: "Add your first client" })).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("saves the first client and navigates to the dashboard", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));
    await screen.findByRole("heading", { name: "Add your first client" });

    await user.type(screen.getByLabelText("Client name"), "Jane Doe");
    await user.type(screen.getByLabelText(/^Phone/), "+44 7700 900123");
    await user.type(screen.getByLabelText(/^Email/), "jane@example.co.uk");
    await user.click(screen.getByRole("button", { name: "Save client" }));

    expect(clientApi).toHaveBeenCalledWith(
      "/api/clients",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("Jane Doe"),
      }),
    );
    expect(router.push).toHaveBeenCalledWith("/dashboard");
  });

  it("skips the first-client step and navigates to the dashboard", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));
    await screen.findByRole("heading", { name: "Add your first client" });

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(router.push).toHaveBeenCalledWith("/dashboard");
    expect(clientApi).not.toHaveBeenCalledWith("/api/clients", expect.anything());
  });

  it("back button returns to the splash", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByRole("heading", { name: "Welcome to Quotation Master" })).toBeTruthy();
  });

  it("back button from the first-client step returns to business details", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));
    await screen.findByRole("heading", { name: "Add your first client" });
    await user.click(screen.getByRole("button", { name: /Back/ }));

    expect(screen.getByRole("heading", { name: "Your business details" })).toBeTruthy();
  });
});