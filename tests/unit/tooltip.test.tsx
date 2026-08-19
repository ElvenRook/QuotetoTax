// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tooltip } from "@/components/ui/Tooltip";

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
});