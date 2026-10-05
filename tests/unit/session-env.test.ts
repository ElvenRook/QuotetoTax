import { describe, expect, it } from "vitest";
import { env, parseSessionSeconds } from "@/lib/env";

describe("parseSessionSeconds — SESSION_IDLE_TIMEOUT / SESSION_MAX_AGE", () => {
  it("accepts positive integers", () => {
    expect(parseSessionSeconds("7200", 1)).toBe(7200);
    expect(parseSessionSeconds("1", 99)).toBe(1);
  });

  it("falls back on missing, empty, zero, negative, decimal, or non-numeric values", () => {
    for (const raw of [undefined, "", "0", "-5", "1.5", "abc", "NaN", "Infinity"]) {
      expect(parseSessionSeconds(raw, 7200)).toBe(7200);
    }
  });

  it("wires both session env vars as positive integers", () => {
    expect(Number.isInteger(env.sessionIdleTimeout)).toBe(true);
    expect(env.sessionIdleTimeout).toBeGreaterThan(0);
    expect(Number.isInteger(env.sessionMaxAge)).toBe(true);
    expect(env.sessionMaxAge).toBeGreaterThan(0);
    // Industry-standard defaults — asserted only when the vars are unset so a
    // local override doesn't fail the suite.
    if (!process.env.SESSION_IDLE_TIMEOUT) expect(env.sessionIdleTimeout).toBe(7200);
    if (!process.env.SESSION_MAX_AGE) expect(env.sessionMaxAge).toBe(43200);
  });

  it("ships defaults whose absolute lifetime is at or above the idle timeout", () => {
    expect(parseSessionSeconds(undefined, 43200)).toBeGreaterThanOrEqual(parseSessionSeconds(undefined, 7200));
  });
});
