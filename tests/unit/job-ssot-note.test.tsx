// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, expect, it, beforeEach } from "vitest";
import { JobSsotNote } from "@/components/invoices/JobSsotNote";

describe("JobSsotNote", () => {
  beforeEach(() => {
    localStorage.clear();
    cleanup();
  });

  it("explains that invoices are created from the Jobs section", () => {
    render(<JobSsotNote />);

    expect(screen.getByRole("heading", { name: "Invoice from the Jobs section" })).toBeInTheDocument();
    expect(screen.getByText(/labour, materials, purchase orders/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /go to jobs/i })).toHaveAttribute("href", "/jobs");
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  });

  it("hides once dismissed and remembers the choice", () => {
    const { container, rerender } = render(<JobSsotNote />);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(container.firstChild).toBeNull();
    expect(localStorage.getItem("invoice-ssot-dismissed")).toBe("true");

    rerender(<JobSsotNote />);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("stays hidden on a later visit after dismissal", () => {
    localStorage.setItem("invoice-ssot-dismissed", "true");
    render(<JobSsotNote />);

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});
