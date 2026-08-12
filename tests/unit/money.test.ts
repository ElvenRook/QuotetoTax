import { describe, expect, it } from "vitest";
import {
  BP_PER_ONE,
  mulBp,
  addBp,
  mulQtyPrice,
  mulHoursPrice,
  parsePence,
  parsePercentToBp,
  formatPenceAsGBP,
  formatBpAsPercent,
  bpToPercentString,
  roundPence,
} from "@/lib/money";

describe("mulBp — integer basis-point multiplication (deterministic)", () => {
  it("handles common percentage maths exactly", () => {
    expect(mulBp(1250, 2000)).toBe(250); // £12.50 at 20%
    expect(mulBp(1500, 500)).toBe(75); // £15 at 5%
    expect(mulBp(100, 1500)).toBe(15);
    expect(mulBp(100_000_000, 2000)).toBe(20_000_000);
  });

  it("rounds half up on the remainder", () => {
    expect(mulBp(2, 2500)).toBe(1); // 0.5 -> 1
    expect(mulBp(1, 2500)).toBe(0); // 0.25 -> 0
    expect(mulBp(-2, 2500)).toBe(-1);
    expect(mulBp(3, 1666)).toBe(0); // 0.4998 -> 0
    expect(mulBp(3, 1667)).toBe(1); // 0.5001 -> 1
  });

  it("returns zero for zero base or zero percentage", () => {
    expect(mulBp(0, 5000)).toBe(0);
    expect(mulBp(5000, 0)).toBe(0);
  });

  it("is exact versus a hand-computed chain", () => {
    // 1.1 hrs at £35/hr with £1,250 boiler at 10% material markup
    const labour = mulHoursPrice(1.1, 3500); // £38.50
    expect(labour).toBe(3850);
    const material = mulBp(125_000, 1000); // £125 markup
    expect(material).toBe(12_500);
  });
});

describe("addBp", () => {
  it("adds a percentage onto a base", () => {
    expect(addBp(10_000, BP_PER_ONE)).toBe(20_000);
    expect(addBp(10_000, 2000)).toBe(12_000);
  });
});

describe("mulQtyPrice — exact fractional quantity × integer price", () => {
  it("avoids float drift", () => {
    expect(mulQtyPrice(1.1, 3500)).toBe(3850); // not 3849.999...
    expect(mulQtyPrice(1.25, 100)).toBe(125);
    expect(mulQtyPrice(2.5, 1200)).toBe(3000);
    expect(mulQtyPrice(0.5, 100)).toBe(50);
    expect(mulQtyPrice(0, 5000)).toBe(0);
    expect(mulQtyPrice(5, 0)).toBe(0);
  });
});

describe("parsePence", () => {
  it("parses UK money strings", () => {
    expect(parsePence("1,250")).toBe(125_000);
    expect(parsePence("£1,250.50")).toBe(125_050);
    expect(parsePence("1250.5")).toBe(125_050);
    expect(parsePence(" 42 ")).toBe(4200);
    expect(parsePence("1 250")).toBe(125_000);
    expect(parsePence("-5")).toBe(-500);
  });

  it("rejects invalid input", () => {
    expect(parsePence("abc")).toBeNull();
    expect(parsePence("12.345")).toBeNull();
    expect(parsePence("")).toBeNull();
    expect(parsePence("£")).toBeNull();
  });
});

describe("percent parsing", () => {
  it("parses percent strings to basis points", () => {
    expect(parsePercentToBp("20")).toBe(2000);
    expect(parsePercentToBp("12.5")).toBe(1250);
    expect(parsePercentToBp("20%")).toBe(2000);
    expect(parsePercentToBp("100")).toBe(10_000);
    expect(parsePercentToBp("0")).toBe(0);
  });
  it("rejects invalid percentages", () => {
    expect(parsePercentToBp("hello")).toBeNull();
    expect(parsePercentToBp("")).toBeNull();
  });
});

describe("formatting", () => {
  it("formats pence as GBP", () => {
    expect(formatPenceAsGBP(125_050)).toBe("£1,250.50");
    expect(formatPenceAsGBP(0)).toBe("£0.00");
    expect(formatPenceAsGBP(-500)).toBe("-£5.00");
    expect(formatPenceAsGBP(999_999)).toBe("£9,999.99");
  });

  it("formats basis points as percentages", () => {
    expect(formatBpAsPercent(2000)).toBe("20%");
    expect(formatBpAsPercent(1250)).toBe("12.5%");
    expect(formatBpAsPercent(0)).toBe("0%");
    expect(bpToPercentString(2000)).toBe("20");
    expect(bpToPercentString(1250)).toBe("12.5");
  });
});

describe("roundPence", () => {
  it("rounds input floats to integer pence", () => {
    expect(roundPence(12.345)).toBe(1235);
    expect(roundPence(12.344)).toBe(1234);
    expect(roundPence(-12.345)).toBe(-1235);
  });
});