import { describe, expect, it } from "vitest";
import { isLikelyPostcode, normalisePostcode, haversineDistanceKm, roadDistanceMiles } from "@/lib/distance";

describe("isLikelyPostcode", () => {
  it("recognises standard London postcodes", () => {
    expect(isLikelyPostcode("SW1A 1AA")).toBe(true);
    expect(isLikelyPostcode("EC1A 1BB")).toBe(true);
    expect(isLikelyPostcode("W1A 1AX")).toBe(true);
  });

  it("recognises standard regional postcodes", () => {
    expect(isLikelyPostcode("M1 1AE")).toBe(true);
    expect(isLikelyPostcode("B1 1BB")).toBe(true);
    expect(isLikelyPostcode("BS1 1AA")).toBe(true);
    expect(isLikelyPostcode("LS1 1UR")).toBe(true);
    expect(isLikelyPostcode("NE1 1AA")).toBe(true);
  });

  it("recognises postcodes without a space", () => {
    expect(isLikelyPostcode("SW1A1AA")).toBe(true);
    expect(isLikelyPostcode("M11AE")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isLikelyPostcode("sw1a 1aa")).toBe(true);
    expect(isLikelyPostcode("m1 1ae")).toBe(true);
    expect(isLikelyPostcode("SW1a 1Aa")).toBe(true);
  });

  it("rejects non-postcode strings", () => {
    expect(isLikelyPostcode("123 Main Street")).toBe(false);
    expect(isLikelyPostcode("London")).toBe(false);
    expect(isLikelyPostcode("Apt 4")).toBe(false);
    expect(isLikelyPostcode("Birmingham B1")).toBe(false);
    expect(isLikelyPostcode("")).toBe(false);
    expect(isLikelyPostcode("   ")).toBe(false);
  });

  it("rejects partial postcodes", () => {
    expect(isLikelyPostcode("SW1A")).toBe(false);
    expect(isLikelyPostcode("SW1")).toBe(false);
    expect(isLikelyPostcode("1AA")).toBe(false);
  });
});

describe("normalisePostcode", () => {
  it("uppercases and adds space if missing", () => {
    expect(normalisePostcode("sw1a1aa")).toBe("SW1A 1AA");
    expect(normalisePostcode("m11ae")).toBe("M1 1AE");
  });

  it("collapses multiple spaces", () => {
    expect(normalisePostcode("SW1A  1AA")).toBe("SW1A 1AA");
    expect(normalisePostcode("  M1   1AE  ")).toBe("M1 1AE");
  });

  it("leaves already-normalised postcodes unchanged", () => {
    expect(normalisePostcode("SW1A 1AA")).toBe("SW1A 1AA");
    expect(normalisePostcode("M1 1AE")).toBe("M1 1AE");
  });
});

describe("haversineDistanceKm", () => {
  it("returns 0 for identical points", () => {
    expect(haversineDistanceKm(51.5074, -0.1278, 51.5074, -0.1278)).toBe(0);
  });

  it("calculates London to Manchester (~262 km)", () => {
    const dist = haversineDistanceKm(51.5074, -0.1278, 53.4808, -2.2426);
    expect(dist).toBeGreaterThan(255);
    expect(dist).toBeLessThan(270);
  });

  it("calculates London to Edinburgh (~534 km)", () => {
    const dist = haversineDistanceKm(51.5074, -0.1278, 55.9533, -3.1883);
    expect(dist).toBeGreaterThan(525);
    expect(dist).toBeLessThan(545);
  });

  it("calculates short distance accurately (~5 km)", () => {
    // Two points ~5 km apart in London
    const dist = haversineDistanceKm(51.5074, -0.1278, 51.5400, -0.1200);
    expect(dist).toBeGreaterThan(3.5);
    expect(dist).toBeLessThan(5.5);
  });
});

describe("roadDistanceMiles", () => {
  it("applies 1.3× multiplier and converts to miles", () => {
    // 262 km × 1.3 / 1.60934 ≈ 211 miles
    const miles = roadDistanceMiles(262);
    expect(miles).toBeGreaterThan(208);
    expect(miles).toBeLessThan(214);
  });

  it("rounds to 1 decimal place", () => {
    const miles = roadDistanceMiles(100);
    expect(miles).toBe(Math.round(miles * 10) / 10);
  });

  it("returns 0 for 0 km", () => {
    expect(roadDistanceMiles(0)).toBe(0);
  });
});
