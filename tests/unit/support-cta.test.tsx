// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SupportCta } from "@/components/ui/SupportCta";

describe("SupportCta", () => {
  it("renders a mailto link with an encoded subject", () => {
    render(<SupportCta email="support@acme.test" context="this quotation" />);

    const link = screen.getByRole("link", {
      name: "Questions about this quotation? Email support at support@acme.test",
    });
    expect(link.getAttribute("href")).toBe(
      "mailto:support@acme.test?subject=Question%20about%20this%20quotation",
    );
  });

  it("accessible name contains the visible text (SC 2.5.3 Label in Name)", () => {
    render(<SupportCta email="support@acme.test" context="this portal" />);

    const link = screen.getByRole("link");
    const visible = link.textContent ?? "";
    const accessible = link.getAttribute("aria-label") ?? "";
    expect(visible.trim().length).toBeGreaterThan(0);
    expect(accessible).toContain(visible.trim());
    expect(accessible).toContain("support@acme.test");
  });

  it("defaults the context to 'this document'", () => {
    render(<SupportCta email="a@b.test" />);

    const link = screen.getByRole("link");
    expect(link.textContent).toContain("this document");
    expect(link.getAttribute("href")).toContain("Question%20about%20this%20document");
  });

  it("is a 44px tap target by default", () => {
    render(<SupportCta email="a@b.test" />);
    expect(screen.getByRole("link").className).toContain("min-h-11");
  });

  it("accepts a className override (portal sidebar uses a compact variant)", () => {
    render(<SupportCta email="a@b.test" className="text-xs" />);
    const link = screen.getByRole("link");
    expect(link.className).toContain("text-xs");
    expect(link.className).not.toContain("min-h-11");
  });
});
