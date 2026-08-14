import { describe, expect, it } from "vitest";
import {
  TRADES,
  TRADE_OTHER,
  isSpecField,
  newSpecField,
  normaliseFieldValue,
  parseAttributes,
  parseSpecFields,
  stringifyAttributes,
  stringifySpecFields,
  tradeLabel,
  tradeSlugOf,
} from "@/lib/spec";

describe("spec fields — parsing & serialisation", () => {
  it("round-trips a spec sheet through JSON", () => {
    const fields = [
      { key: "roofAreaM2", label: "Roof area", type: "number" as const, unit: "m²", value: 45 },
      { key: "scaffold", label: "Scaffold required", type: "boolean" as const, value: true },
      { key: "pitch", label: "Pitch", type: "select" as const, options: ["Low", "High"], value: "High" },
    ];
    const parsed = parseSpecFields(stringifySpecFields(fields));
    expect(parsed).toHaveLength(3);
    expect(parsed[0].value).toBe(45);
    expect(parsed[1].value).toBe(true);
    expect(parsed[2].value).toBe("High");
  });

  it("returns an empty array for null, empty or invalid JSON", () => {
    expect(parseSpecFields(null)).toEqual([]);
    expect(parseSpecFields("")).toEqual([]);
    expect(parseSpecFields("not json")).toEqual([]);
    expect(parseSpecFields('{"key":1}')).toEqual([]);
    expect(parseSpecFields("[1,2,3]")).toEqual([]);
  });

  it("round-trips line-item attributes through JSON", () => {
    const attrs = [
      { label: "Circuits", value: "3" },
      { label: "Points", value: "12" },
    ];
    expect(parseAttributes(stringifyAttributes(attrs))).toEqual(attrs);
    expect(parseAttributes(null)).toEqual([]);
    expect(parseAttributes('[{"label":"x"}]')).toEqual([]);
  });

  it("validates SpecField shape", () => {
    expect(isSpecField({ key: "a", label: "A", type: "number" })).toBe(true);
    expect(isSpecField({ key: "a", label: "A", type: "money" })).toBe(false);
    expect(isSpecField(null)).toBe(false);
    expect(isSpecField("nope")).toBe(false);
  });
});

describe("spec fields — helpers", () => {
  it("builds a fresh field with a stable key", () => {
    const f = newSpecField(2);
    expect(f.key).toBe("field3");
    expect(f.type).toBe("number");
  });

  it("normalises values by type", () => {
    const num = { key: "a", label: "A", type: "number" as const, unit: "m²" };
    expect(normaliseFieldValue(num, "45.5")).toBe(45.5);
    expect(normaliseFieldValue(num, "")).toBeUndefined();
    expect(normaliseFieldValue(num, "£1,200")).toBe(1200);

    const bool = { key: "b", label: "B", type: "boolean" as const };
    expect(normaliseFieldValue(bool, true)).toBe(true);
    expect(normaliseFieldValue(bool, "true")).toBe(true);
    expect(normaliseFieldValue(bool, false)).toBe(false);

    const txt = { key: "c", label: "C", type: "text" as const };
    expect(normaliseFieldValue(txt, "slate")).toBe("slate");
  });
});

describe("trades", () => {
  it("labels known and custom trade values", () => {
    expect(tradeLabel("roofing")).toBe("Roofing & guttering");
    expect(tradeLabel("pool maintenance")).toBe("pool maintenance");
    expect(tradeLabel(null)).toBe("");
  });

  it("resolves labels back to curated slugs", () => {
    expect(tradeSlugOf("roofing")).toBe("roofing");
    expect(tradeSlugOf("Roofing & guttering")).toBe("roofing");
    expect(tradeSlugOf("Electrical")).toBe("electrical");
    expect(tradeSlugOf("pool maintenance")).toBe("pool maintenance");
    expect(tradeSlugOf(null)).toBe("");
  });

  it("exposes the curated list and the Other marker", () => {
    expect(TRADES.length).toBeGreaterThanOrEqual(10);
    expect(TRADE_OTHER).toBe("__other__");
    expect(TRADES.some((t) => t.value === "general")).toBe(true);
  });
});