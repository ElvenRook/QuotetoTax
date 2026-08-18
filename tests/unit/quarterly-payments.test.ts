import { describe, it, expect } from "vitest";
import { quarterOf, quarterLabel, methodLabel, bucketPaymentsByQuarter, topPayersFor, methodSplitFor } from "@/server/invoices";

const NOW = new Date("2026-08-18T12:00:00Z"); // Q3 2026

function payment(amountPence: number, iso: string, extra: Partial<{ clientId: string; clientName: string; method: string }> = {}) {
  return { amountPence, receivedAt: new Date(iso), ...extra };
}

describe("quarterOf", () => {
  it("maps months to quarters", () => {
    expect(quarterOf(new Date("2026-01-01"))).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf(new Date("2026-03-31"))).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf(new Date("2026-04-01"))).toEqual({ year: 2026, quarter: 2 });
    expect(quarterOf(new Date("2026-06-30"))).toEqual({ year: 2026, quarter: 2 });
    expect(quarterOf(new Date("2026-07-01"))).toEqual({ year: 2026, quarter: 3 });
    expect(quarterOf(new Date("2026-09-30"))).toEqual({ year: 2026, quarter: 3 });
    expect(quarterOf(new Date("2026-10-01"))).toEqual({ year: 2026, quarter: 4 });
    expect(quarterOf(new Date("2026-12-31"))).toEqual({ year: 2026, quarter: 4 });
  });

  it("labels quarters", () => {
    expect(quarterLabel({ year: 2026, quarter: 3 })).toBe("Q3 2026");
    expect(quarterLabel({ year: 2025, quarter: 1 })).toBe("Q1 2025");
  });
});

describe("methodLabel", () => {
  it("normalises known methods into display buckets", () => {
    expect(methodLabel("BANK_TRANSFER")).toBe("BACS");
    expect(methodLabel("STANDING_ORDER")).toBe("BACS");
    expect(methodLabel("bacs")).toBe("BACS");
    expect(methodLabel("CASH")).toBe("Cash");
    expect(methodLabel("CARD")).toBe("Card");
    expect(methodLabel("CHEQUE")).toBe("Cheque");
  });

  it("falls back to Other for unknown or missing methods", () => {
    expect(methodLabel("CRYPTO")).toBe("Other");
    expect(methodLabel(null)).toBe("Other");
    expect(methodLabel(undefined)).toBe("Other");
  });
});

describe("bucketPaymentsByQuarter", () => {
  it("buckets payments into the last 4 quarters, oldest first, including empties", () => {
    const buckets = bucketPaymentsByQuarter(
      [
        payment(100_00, "2026-04-10"), // Q2 2026
        payment(200_00, "2026-08-01"), // Q3 2026 (current)
        payment(50_00, "2026-07-20"), // Q3 2026
        payment(300_00, "2025-11-05"), // Q4 2025
      ],
      NOW,
    );
    expect(buckets.map((b) => b.label)).toEqual(["Q4 2025", "Q1 2026", "Q2 2026", "Q3 2026"]);
    expect(buckets.map((b) => b.totalPence)).toEqual([300_00, 0, 100_00, 250_00]);
    expect(buckets.map((b) => b.count)).toEqual([1, 0, 1, 2]);
  });

  it("drops payments outside the window", () => {
    const buckets = bucketPaymentsByQuarter([payment(999_00, "2025-01-01")], NOW);
    expect(buckets.every((b) => b.totalPence === 0)).toBe(true);
  });

  it("handles a year boundary (now in Q1 2026, window reaches into Q1 2025)", () => {
    const buckets = bucketPaymentsByQuarter(
      [payment(10_00, "2025-10-15"), payment(20_00, "2026-01-05")],
      new Date("2026-01-10T10:00:00Z"),
    );
    expect(buckets.map((b) => b.label)).toEqual(["Q1 2025", "Q2 2025", "Q3 2025", "Q4 2025", "Q1 2026"].slice(-4));
    expect(buckets[0].label).toBe("Q2 2025");
    expect(buckets[2].totalPence).toBe(10_00); // Q4 2025
    expect(buckets[3].totalPence).toBe(20_00); // Q1 2026
  });

  it("supports a custom window depth", () => {
    const buckets = bucketPaymentsByQuarter([payment(5_00, "2025-10-15")], NOW, 8);
    expect(buckets).toHaveLength(8);
    expect(buckets[0].label).toBe("Q4 2024");
    expect(buckets[4].label).toBe("Q4 2025");
    expect(buckets[4].totalPence).toBe(5_00);
  });

  it("returns zeroed buckets for empty input", () => {
    const buckets = bucketPaymentsByQuarter([], NOW);
    expect(buckets).toHaveLength(4);
    expect(buckets.every((b) => b.totalPence === 0 && b.count === 0)).toBe(true);
  });
});

describe("topPayersFor", () => {
  it("groups current-quarter payments by client and orders by total", () => {
    const payers = topPayersFor(
      [
        payment(100_00, "2026-08-01", { clientId: "a", clientName: "Acme Ltd" }),
        payment(50_00, "2026-07-05", { clientId: "a", clientName: "Acme Ltd" }),
        payment(400_00, "2026-08-10", { clientId: "b", clientName: "Bob" }),
        payment(30_00, "2026-06-20", { clientId: "c", clientName: "Carol" }), // Q2 — excluded
      ],
      NOW,
    );
    expect(payers.map((p) => p.clientId)).toEqual(["b", "a"]);
    expect(payers[0]).toMatchObject({ name: "Bob", totalPence: 400_00, count: 1 });
    expect(payers[1]).toMatchObject({ name: "Acme Ltd", totalPence: 150_00, count: 2 });
  });

  it("respects the limit and handles unnamed clients", () => {
    const payers = topPayersFor(
      [
        payment(1_00, "2026-08-01", { clientId: "1", clientName: "One" }),
        payment(2_00, "2026-08-02", { clientId: "2", clientName: "Two" }),
        payment(3_00, "2026-08-03", { clientId: "3", clientName: "Three" }),
        payment(4_00, "2026-08-04", { clientId: "4", clientName: "Four" }),
      ],
      NOW,
      2,
    );
    expect(payers).toHaveLength(2);
    expect(payers[0].name).toBe("Four");
    // Payments without a client (deleted client) group under a single entry.
    expect(topPayersFor([payment(1_00, "2026-08-01")], NOW)[0].name).toBe("No client");
  });
});

describe("methodSplitFor", () => {
  it("splits current-quarter takings by method bucket, highest first", () => {
    const split = methodSplitFor(
      [
        payment(100_00, "2026-08-01", { method: "BANK_TRANSFER" }),
        payment(50_00, "2026-07-10", { method: "CASH" }),
        payment(25_00, "2026-06-15", { method: "CASH" }), // Q2 — excluded
        payment(75_00, "2026-08-05", { method: "CARD" }),
      ],
      NOW,
    );
    expect(split).toEqual([
      { method: "BACS", totalPence: 100_00 },
      { method: "Card", totalPence: 75_00 },
      { method: "Cash", totalPence: 50_00 },
    ]);
  });

  it("returns an empty list when nothing was received this quarter", () => {
    expect(methodSplitFor([payment(1_00, "2026-04-01")], NOW)).toEqual([]);
  });
});