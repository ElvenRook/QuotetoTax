import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { guardCheck, guardNote, guardKeyForIp, guardReset } from "@/server/security-guard";

describe("security guard escalation ladder", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-18T12:00:00Z"));
    guardReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows benign traffic without any state", () => {
    const result = guardCheck("ip:1.2.3.4");
    expect(result.allow).toBe(true);
    expect(result.level).toBe("observe");
  });

  it("throttles an address after a burst of auth failures", () => {
    const key = guardKeyForIp("1.2.3.4");

    // 6 failures × weight 6 = 36 — still under the 40-hit throttle threshold.
    for (let i = 0; i < 6; i++) guardNote(key, "auth-fail");
    expect(guardCheck(key).allow).toBe(true);

    // 7th failure crosses it.
    guardNote(key, "auth-fail");
    const result = guardCheck(key);
    expect(result.allow).toBe(false);
    expect(result.status).toBe(429);
    expect(result.level).toBe("throttle");
    expect(result.headers["retry-after"]).toBe("60");
  });

  it("escalates a persistent attacker to a temporary ban", () => {
    const key = guardKeyForIp("1.2.3.4");
    // 14 failures × 6 = 84 ≥ the 80-hit ban threshold.
    for (let i = 0; i < 14; i++) guardNote(key, "auth-fail");

    const result = guardCheck(key);
    expect(result.allow).toBe(false);
    expect(result.status).toBe(429);
    expect(result.level).toBe("ban");
    expect(result.headers["retry-after"]).toBe("300");
  });

  it("doubles the ban duration per strike (5min → 30min → 2h → 24h cap)", () => {
    const key = guardKeyForIp("1.2.3.4");
    const failBurst = () => {
      for (let i = 0; i < 14; i++) guardNote(key, "auth-fail");
    };

    failBurst();
    let result = guardCheck(key);
    expect(result.headers["retry-after"]).toBe("300");

    // Let the first ban lapse; a second burst lands a 30-minute ban.
    vi.setSystemTime(new Date("2026-08-18T12:06:00Z"));
    failBurst();
    result = guardCheck(key);
    expect(result.status).toBe(429);
    expect(result.headers["retry-after"]).toBe("1800");

    vi.setSystemTime(new Date("2026-08-18T12:37:00Z"));
    failBurst();
    result = guardCheck(key);
    expect(result.headers["retry-after"]).toBe("7200");

    vi.setSystemTime(new Date("2026-08-18T14:38:00Z"));
    failBurst();
    result = guardCheck(key);
    expect(result.headers["retry-after"]).toBe("86400");
  });

  it("auth-success does not reduce hit count (weight=0, no reward gaming)", () => {
    const key = guardKeyForIp("1.2.3.4");

    // 6 failures (36) + 1 success (weight 0) = 36. Still under 40.
    for (let i = 0; i < 6; i++) guardNote(key, "auth-fail");
    guardNote(key, "auth-success");
    expect(guardCheck(key).allow).toBe(true);

    // 7th failure: 42 — crosses throttle (no reward to offset).
    guardNote(key, "auth-fail");
    const result = guardCheck(key);
    expect(result.allow).toBe(false);
    expect(result.status).toBe(429);
  });

  it("ignores accounting while an address is banned", () => {
    const key = guardKeyForIp("1.2.3.4");
    for (let i = 0; i < 14; i++) guardNote(key, "auth-fail");
    guardCheck(key);
    expect(guardCheck(key).allow).toBe(false);

    // More failures during the ban must not extend it beyond the initial 5 min.
    for (let i = 0; i < 20; i++) guardNote(key, "auth-fail");
    const result = guardCheck(key);
    expect(result.headers["retry-after"]).toBe("300");
  });

  it("resets strike history after a clean 24h", () => {
    const key = guardKeyForIp("1.2.3.4");
    for (let i = 0; i < 14; i++) guardNote(key, "auth-fail");
    expect(guardCheck(key).allow).toBe(false);

    vi.setSystemTime(new Date("2026-08-19T12:30:00Z")); // next day, ban expired
    // A small burst now would have been strike 2 (30 min) without the 24h reset.
    for (let i = 0; i < 14; i++) guardNote(key, "auth-fail");
    const result = guardCheck(key);
    expect(result.status).toBe(429);
    expect(result.headers["retry-after"]).toBe("300");
  });

  it("logs a structured warn line when escalating to throttle or ban", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const key = guardKeyForIp("1.2.3.4");

    for (let i = 0; i < 6; i++) guardNote(key, "auth-fail");
    guardNote(key, "auth-fail"); // 42 ≥ 40 → throttle
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"guard.escalate"'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"level":"throttle"'));

    for (let i = 0; i < 6; i++) guardNote(key, "auth-fail"); // 78, still throttled
    guardNote(key, "auth-fail"); // 84 ≥ 80 → ban
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"level":"ban"'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"banMinutes":5'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"bans":1'));
  });

  it("keys are stable and bounded for null or long IPs", () => {
    expect(guardKeyForIp(null)).toBe("ip:unknown");
    const long = "f".repeat(200);
    expect(guardKeyForIp(long).length).toBeLessThanOrEqual(69);
    expect(guardKeyForIp("10.0.0.1")).toBe("ip:10.0.0.1");
  });
});
