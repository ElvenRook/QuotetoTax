// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LineItemsEditor, newItem } from "@/components/quote/LineItemsEditor";
import type { LineItemDto } from "@/server/quotations";

function mileageItem(overrides: Partial<LineItemDto> = {}): LineItemDto {
  return { ...newItem("MILEAGE", 0), ...overrides };
}

describe("LineItemsEditor — mileage rows", () => {
  it("newItem defaults mileage lines to miles + 45p rate", () => {
    const it = newItem("MILEAGE", 0);
    expect(it.unit).toBe("miles");
    expect(it.unitCostPence).toBe(45);
    expect(it.quantity).toBe(1);
  });

  it("renders Miles and Rate-per-mile inputs instead of the generic trio", () => {
    render(<LineItemsEditor items={[mileageItem()]} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Miles")).toBeInTheDocument();
    expect(screen.getByLabelText("Rate per mile")).toBeInTheDocument();
    expect(screen.queryByLabelText("Quantity")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Unit cost")).not.toBeInTheDocument();
  });

  it("explains miles × rate and points travel time to Labour", () => {
    render(<LineItemsEditor items={[mileageItem()]} onChange={vi.fn()} />);
    expect(screen.getByText(/Miles × rate per mile/)).toBeInTheDocument();
    expect(screen.getByText(/Labour hours/)).toBeInTheDocument();
  });

  it("keeps the generic fields for non-mileage categories", () => {
    render(<LineItemsEditor items={[newItem("MATERIAL", 0)]} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Quantity")).toBeInTheDocument();
    expect(screen.getByLabelText("Unit cost")).toBeInTheDocument();
    expect(screen.queryByLabelText("Miles")).not.toBeInTheDocument();
  });
});
