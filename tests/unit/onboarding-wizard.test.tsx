// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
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

  it("submits the business details and navigates to the dashboard", async () => {
    const user = userEvent.setup();
    vi.mocked(clientApi).mockResolvedValue({ ok: true, data: {} } as never);

    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));

    await user.type(screen.getByLabelText("Business name"), "ACME Electrical Ltd");
    await user.click(screen.getByRole("button", { name: "Create business" }));

    expect(clientApi).toHaveBeenCalledWith(
      "/api/business",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("ACME Electrical Ltd"),
      }),
    );
    expect(router.push).toHaveBeenCalledWith("/dashboard");
  });

  it("back button returns to the splash", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await user.click(screen.getByRole("button", { name: /Get started/ }));
    await user.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByRole("heading", { name: "Welcome to Quotation Master" })).toBeTruthy();
  });
});