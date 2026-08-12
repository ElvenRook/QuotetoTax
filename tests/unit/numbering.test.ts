import { describe, expect, it } from "vitest";
import { renderQuoteNumber } from "@/lib/calc/numbering";

describe("renderQuoteNumber", () => {
  const date = new Date("2026-08-12T10:00:00Z");

  it("defaults to QT-{SEQ:5}-{YYYY}", () => {
    expect(renderQuoteNumber("", 7, date)).toBe("QT-00007-2026");
  });

  it("pads a custom width", () => {
    expect(renderQuoteNumber("Q-{SEQ:4}", 42, date)).toBe("Q-0042");
    expect(renderQuoteNumber("Q-{SEQ:5}-{YYYY}", 7, date)).toBe("Q-00007-2026");
  });

  it("supports raw sequence, short year and month tokens", () => {
    expect(renderQuoteNumber("INV-{SEQ}-{YY}", 42, date)).toBe("INV-42-26");
    expect(renderQuoteNumber("{YYYY}/Q-{SEQ:4}", 3, date)).toBe("2026/Q-0003");
    expect(renderQuoteNumber("Q-{MM}-{SEQ}", 1, date)).toBe("Q-08-1");
  });

  it("does not truncate long sequences", () => {
    expect(renderQuoteNumber("QT-{SEQ:3}", 1234, date)).toBe("QT-1234");
  });
});