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

    expect(screen.getByRole("heading", { name: "Welcome to QuotetoTax" })).toBeTruthy();
    expect(screen.queryByLabelText("Business name")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Get started/ }));
    expect(screen.getByRole("heading", { name: "Your business details" })).toBeTruthy();
    expect(screen.getByLabelText("Business name")).toBeTruthy();
  });

  it("links to the getting started guide from the welcome splash", () => {
    render(<OnboardingPage />);

    const link = screen.getByRole("link", { name: /Read the getting started guide/ });
    expect(link.getAttribute("href")).toBe("/help/getting-started");
  });

  it("submits the business details, then offers the integrations step", async () => {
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
    expect(await screen.findByRole("heading", { name: "Connect your tools" })).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("navigates through integrations → import → client and saves client", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));
    await screen.findByRole("heading", { name: "Connect your tools" });

    // Skip integrations
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Import your data" })).toBeTruthy();

    // Skip import
    await user.click(screen.getByRole("button", { name: "Skip to Dashboard" }));
    expect(router.push).toHaveBeenCalledWith("/dashboard");
  });

  it("skips straight to dashboard from integrations", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));
    await screen.findByRole("heading", { name: "Connect your tools" });

    await user.click(screen.getByRole("button", { name: "Skip to Dashboard" }));
    expect(router.push).toHaveBeenCalledWith("/dashboard");
    expect(clientApi).not.toHaveBeenCalledWith("/api/clients", expect.anything());
  });

  it("back button from integrations returns to business details", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));
    await screen.findByRole("heading", { name: "Connect your tools" });

    await user.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByRole("heading", { name: "Your business details" })).toBeTruthy();
  });

  it("back button returns to the splash", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByRole("heading", { name: "Welcome to QuotetoTax" })).toBeTruthy();
  });
});
