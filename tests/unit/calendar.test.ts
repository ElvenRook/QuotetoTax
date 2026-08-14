import { describe, it, expect } from "vitest";
import {
  getMonthGrid,
  itemSpansDate,
  toISODate,
  parseISODate,
  WEEKDAY_LABELS,
} from "@/components/calendar/helpers";

describe("getMonthGrid", () => {
  it("always returns 42 days", () => {
    expect(getMonthGrid(2026, 7).length).toBe(42); // August 2026
  });

  it("starts on a Monday", () => {
    const grid = getMonthGrid(2026, 7);
    expect(grid[0].date).toBe("2026-07-27"); // Monday 27 Jul 2026
    expect(WEEKDAY_LABELS.length).toBe(7);
  });

  it("marks days outside the month", () => {
    const grid = getMonthGrid(2026, 7);
    expect(grid[0].inCurrentMonth).toBe(false);
    const aug1 = grid.find((d) => d.date === "2026-08-01");
    expect(aug1?.inCurrentMonth).toBe(true);
  });

  it("marks today", () => {
    const today = new Date(2026, 7, 14);
    const grid = getMonthGrid(2026, 7, today);
    const t = grid.find((d) => d.date === "2026-08-14");
    expect(t?.isToday).toBe(true);
  });

  it("handles year boundaries", () => {
    const grid = getMonthGrid(2026, 0); // January
    expect(grid[0].date).toBe("2025-12-29");
    const jan = grid.filter((d) => d.date.startsWith("2026-01"));
    expect(jan.length).toBeGreaterThan(0);
  });
});

describe("itemSpansDate", () => {
  it("matches single-day items exactly", () => {
    expect(itemSpansDate("2026-08-14", "2026-08-14")).toBe(true);
    expect(itemSpansDate("2026-08-13", "2026-08-14")).toBe(false);
  });

  it("matches multi-day ranges inclusive", () => {
    expect(itemSpansDate("2026-08-14", "2026-08-13", "2026-08-16")).toBe(true);
    expect(itemSpansDate("2026-08-17", "2026-08-13", "2026-08-16")).toBe(false);
  });

  it("tolerates a reversed range", () => {
    expect(itemSpansDate("2026-08-15", "2026-08-16", "2026-08-14")).toBe(true);
  });
});

describe("date helpers", () => {
  it("round-trips toISODate / parseISODate", () => {
    const d = new Date(2026, 7, 14);
    const iso = toISODate(d);
    expect(iso).toBe("2026-08-14");
    expect(parseISODate(iso)?.getDate()).toBe(14);
  });

  it("returns null for invalid input", () => {
    expect(parseISODate("not-a-date")).toBeNull();
    expect(parseISODate(null)).toBeNull();
    expect(parseISODate("2026-13-40")).toBeNull();
  });
});