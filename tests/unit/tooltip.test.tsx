// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tooltip, ButtonTooltip } from "@/components/ui/Tooltip";

describe("Tooltip", () => {
  it("renders a labelled trigger that describes the tooltip content", () => {
    render(<Tooltip label="Adds 20% on top of labour costs" />);

    const trigger = screen.getByRole("button", { name: "More information" });
    expect(trigger).toBeTruthy();
    const tooltip = screen.getByRole("tooltip", { name: "Adds 20% on top of labour costs" });
    expect(tooltip).toBeTruthy();
    expect(trigger.getAttribute("aria-describedby")).toBe(tooltip.id);
  });

  it("positions the panel below when side=bottom", () => {
    render(<Tooltip label="Helpful text" side="bottom" />);
    const tooltip = screen.getByRole("tooltip", { name: "Helpful text" });
    expect(tooltip.className).toContain("top-full");
  });

  it("trigger is a 44px tap target", () => {
    render(<Tooltip label="Helpful text" />);
    const trigger = screen.getByRole("button", { name: "More information" });
    expect(trigger.className).toContain("size-11");
  });

  it("centers the panel by default", () => {
    render(<Tooltip label="Centered" />);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.className).toContain("left-1/2");
    expect(tooltip.className).toContain("-translate-x-1/2");
  });

  it("anchors the panel to the trigger edge when align is start or end", () => {
    const { rerender } = render(<Tooltip label="At end" align="end" />);
    const end = screen.getByRole("tooltip");
    expect(end.className).toContain("right-0");
    expect(end.className).not.toContain("left-1/2");

    rerender(<Tooltip label="At end" align="start" />);
    const start = screen.getByRole("tooltip");
    expect(start.className).toContain("left-0");
    expect(start.className).not.toContain("left-1/2");
  });
});

describe("ButtonTooltip", () => {
  it("anchors the panel to the trigger edge so it stays inside narrow viewports", () => {
    render(
      <ButtonTooltip label="Invoices come from jobs" align="end" side="bottom">
        <button type="button">New invoice</button>
      </ButtonTooltip>,
    );
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.className).toContain("right-0");
    expect(tooltip.className).toContain("top-full");
    expect(screen.getByRole("button", { name: "New invoice" })).toBeInTheDocument();
  });
});