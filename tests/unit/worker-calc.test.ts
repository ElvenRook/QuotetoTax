import { describe, expect, it } from "vitest";
import {
  CIS_RATE_BAND_BP,
  cisRateBandToBp,
  cisTaxMonth,
  cisMonthLabel,
  computeCisDeduction,
  canTransitionPayment,
  defaultRegimeFor,
  defaultCisBandFor,
  suggestStatus,
  shiftGrossPence,
  CEST_URL,
  type StatusAnswers,
} from "@/lib/worker-calc";

describe("cisRateBandToBp", () => {
  it("maps bands to basis points", () => {
    expect(cisRateBandToBp("STANDARD")).toBe(2000);
    expect(cisRateBandToBp("HIGHER")).toBe(3000);
    expect(cisRateBandToBp("GROSS")).toBe(0);
    expect(CIS_RATE_BAND_BP.STANDARD).toBe(2000);
  });
});

describe("cisTaxMonth", () => {
  // Month 1 = 6 Apr – 5 May (of the tax year ending the following calendar year).
  it("6 April starts month 1", () => {
    expect(cisTaxMonth(new Date(2025, 3, 6))).toEqual({ taxYear: 2026, month: 1 });
  });

  it("5 April belongs to month 12 of the tax year ending that calendar year", () => {
    expect(cisTaxMonth(new Date(2026, 3, 5))).toEqual({ taxYear: 2026, month: 12 });
  });

  it("5 May is still month 1; 6 May is month 2", () => {
    expect(cisTaxMonth(new Date(2025, 4, 5))).toEqual({ taxYear: 2026, month: 1 });
    expect(cisTaxMonth(new Date(2025, 4, 6))).toEqual({ taxYear: 2026, month: 2 });
  });

  it("5 January is month 9; 6 January is month 10", () => {
    expect(cisTaxMonth(new Date(2026, 0, 5))).toEqual({ taxYear: 2026, month: 9 });
    expect(cisTaxMonth(new Date(2026, 0, 6))).toEqual({ taxYear: 2026, month: 10 });
  });

  it("5 March is month 11 (6 Feb–5 Mar); 6 March is month 12", () => {
    expect(cisTaxMonth(new Date(2026, 2, 5))).toEqual({ taxYear: 2026, month: 11 });
    expect(cisTaxMonth(new Date(2026, 2, 6))).toEqual({ taxYear: 2026, month: 12 });
  });

  it("labels months with the calendar year they fall in", () => {
    expect(cisMonthLabel(2026, 1)).toBe("Month 1 (Apr 2025)");
    expect(cisMonthLabel(2026, 10)).toBe("Month 10 (Jan 2026)");
    expect(cisMonthLabel(2026, 12)).toBe("Month 12 (Mar 2026)");
  });
});

describe("computeCisDeduction", () => {
  it("applies 20% standard band", () => {
    const r = computeCisDeduction({ grossPence: 100_000, disregardsPence: 0, rateBp: 2000 });
    expect(r.liablePence).toBe(100_000);
    expect(r.deductionPence).toBe(20_000);
    expect(r.netPence).toBe(80_000);
  });

  it("applies 30% higher band", () => {
    const r = computeCisDeduction({ grossPence: 100_000, disregardsPence: 0, rateBp: 3000 });
    expect(r.deductionPence).toBe(30_000);
    expect(r.netPence).toBe(70_000);
  });

  it("deducts nothing on the gross band", () => {
    const r = computeCisDeduction({ grossPence: 100_000, disregardsPence: 0, rateBp: 0 });
    expect(r.deductionPence).toBe(0);
    expect(r.netPence).toBe(100_000);
  });

  it("reduces the CIS base by disregards but pays them in cash", () => {
    const r = computeCisDeduction({ grossPence: 100_000, disregardsPence: 40_000, rateBp: 2000 });
    expect(r.liablePence).toBe(60_000);
    expect(r.deductionPence).toBe(12_000);
    expect(r.netPence).toBe(88_000); // gross − deduction (disregards still paid)
  });

  it("floors the deduction to the penny (never over-deducts)", () => {
    // 999p × 20% = 199.8p → 199p floored
    const r = computeCisDeduction({ grossPence: 999, disregardsPence: 0, rateBp: 2000 });
    expect(r.deductionPence).toBe(199);
    expect(r.netPence).toBe(800);
  });

  it("clamps negatives to zero", () => {
    const r = computeCisDeduction({ grossPence: -500, disregardsPence: -100, rateBp: 2000 });
    expect(r.liablePence).toBe(0);
    expect(r.deductionPence).toBe(0);
    expect(r.netPence).toBe(0);
  });

  it("disregards larger than gross floor the liable base at zero", () => {
    const r = computeCisDeduction({ grossPence: 10_000, disregardsPence: 50_000, rateBp: 2000 });
    expect(r.liablePence).toBe(0);
    expect(r.deductionPence).toBe(0);
    expect(r.netPence).toBe(10_000);
  });
});

describe("canTransitionPayment", () => {
  it("allows the defined state machine", () => {
    expect(canTransitionPayment("DRAFT", "APPROVED")).toBe(true);
    expect(canTransitionPayment("DRAFT", "CANCELLED")).toBe(true);
    expect(canTransitionPayment("APPROVED", "PAID")).toBe(true);
    expect(canTransitionPayment("APPROVED", "CANCELLED")).toBe(true);
  });

  it("blocks invalid transitions", () => {
    expect(canTransitionPayment("DRAFT", "PAID")).toBe(false);
    expect(canTransitionPayment("APPROVED", "DRAFT")).toBe(false);
    expect(canTransitionPayment("PAID", "APPROVED")).toBe(false);
    expect(canTransitionPayment("PAID", "CANCELLED")).toBe(false);
    expect(canTransitionPayment("CANCELLED", "DRAFT")).toBe(false);
    expect(canTransitionPayment("CANCELLED", "PAID")).toBe(false);
  });
});

describe("defaultRegimeFor", () => {
  it("employee → PAYE casual", () => {
    expect(defaultRegimeFor("EMPLOYEE")).toBe("PAYE_CASUAL");
  });

  it("self-employed → CIS", () => {
    expect(defaultRegimeFor("SELF_EMPLOYED")).toBe("CIS_SUBCONTRACTOR");
  });

  it("undetermined with UTR leans CIS; without UTR leans PAYE", () => {
    expect(defaultRegimeFor("UNDETERMINED", { utr: "1234567890" })).toBe("CIS_SUBCONTRACTOR");
    expect(defaultRegimeFor("UNDETERMINED", {})).toBe("PAYE_CASUAL");
  });
});

describe("defaultCisBandFor", () => {
  it("honours an explicit band", () => {
    expect(defaultCisBandFor({ cisRateBand: "HIGHER", utr: "123" })).toBe("HIGHER");
  });

  it("UTR without a band → STANDARD; no UTR → GROSS", () => {
    expect(defaultCisBandFor({ utr: "1234567890" })).toBe("STANDARD");
    expect(defaultCisBandFor({})).toBe("GROSS");
  });
});

describe("suggestStatus", () => {
  const base: StatusAnswers = {
    control: false,
    substitution: false,
    ownTools: false,
    hirerPlant: false,
    financialRisk: false,
    paymentByResults: false,
    integrated: false,
  };

  it("all self-employed indicators → SELF_EMPLOYED", () => {
    expect(suggestStatus({ ...base, control: true, substitution: true, financialRisk: true })).toBe("SELF_EMPLOYED");
  });

  it("employee indicators outweigh → EMPLOYEE", () => {
    expect(suggestStatus({ ...base, hirerPlant: true, integrated: true })).toBe("EMPLOYEE");
  });

  it("nothing checked → UNDETERMINED", () => {
    expect(suggestStatus(base)).toBe("UNDETERMINED");
  });

  it("tie (control + ownTools vs hirerPlant) → UNDETERMINED", () => {
    // control(+2) + ownTools(+1) = +3 vs hirerPlant(−2) + ownTools already counted…
    // control(+2) vs hirerPlant(−2) = 0
    expect(suggestStatus({ ...base, control: true, hirerPlant: true })).toBe("UNDETERMINED");
  });
});

describe("shiftGrossPence", () => {
  it("hours × rate, rounded to whole pence", () => {
    expect(shiftGrossPence(8, 2000)).toBe(16_000);
    expect(shiftGrossPence(7.5, 1500)).toBe(11_250);
  });

  it("handles fractional pence and invalid input", () => {
    expect(shiftGrossPence(1, 99.6)).toBe(100); // rounds half-up
    expect(shiftGrossPence(0, 2000)).toBe(0);
    expect(shiftGrossPence(NaN, 2000)).toBe(0);
    expect(shiftGrossPence(8, -100)).toBe(0);
  });
});

describe("CEST_URL", () => {
  it("points at HMRC's official tool", () => {
    expect(CEST_URL).toBe("https://www.gov.uk/check-employment-status-for-tax");
  });
});
