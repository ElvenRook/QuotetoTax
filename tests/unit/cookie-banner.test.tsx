// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { CookieBanner } from "@/components/layout/CookieBanner";

const KEY = "qtt.cookie-banner-dismissed";

describe("CookieBanner", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the notice when nothing has been dismissed before", async () => {
    render(<CookieBanner />);
    expect(await screen.findByRole("region", { name: "Cookie notice" })).toBeTruthy();
    expect(screen.getByText(/essential cookies/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Terms" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toBeTruthy();
  });

  it("hides after dismissal and remembers it", async () => {
    const user = userEvent.setup();
    render(<CookieBanner />);
    await user.click(await screen.findByRole("button", { name: "Got it" }));
    expect(localStorage.getItem(KEY)).toBe("1");
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });

  it("does not render when already dismissed", async () => {
    localStorage.setItem(KEY, "1");
    render(<CookieBanner />);
    expect(screen.queryByRole("region", { name: "Cookie notice" })).toBeNull();
  });
});