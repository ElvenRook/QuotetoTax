import { afterEach, describe, expect, it, vi } from "vitest";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";

describe("CircuitBreaker", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes calls through and stays closed on success", async () => {
    const b = new CircuitBreaker({ threshold: 3, cooldownMs: 1000 });
    const fn = vi.fn().mockResolvedValue("ok");
    await expect(b.call(fn)).resolves.toBe("ok");
    await expect(b.call(fn)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(b.isOpen).toBe(false);
  });

  it("opens only after threshold consecutive failures", async () => {
    const b = new CircuitBreaker({ threshold: 3, cooldownMs: 1000 });
    const fn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(b.call(fn)).rejects.toThrow("boom");
    await expect(b.call(fn)).rejects.toThrow("boom");
    expect(b.isOpen).toBe(false);
    await expect(b.call(fn)).rejects.toThrow("boom");
    expect(b.isOpen).toBe(true);
  });

  it("a success resets the failure count (not just the breaker)", async () => {
    const b = new CircuitBreaker({ threshold: 3, cooldownMs: 1000 });
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok")
      .mockRejectedValue(new Error("boom")); // default for every call after the once-values
    await expect(b.call(fn)).rejects.toThrow("boom");
    await expect(b.call(fn)).rejects.toThrow("boom");
    await expect(b.call(fn)).resolves.toBe("ok");
    // Two more failures must not trip it — the reset cleared the earlier count.
    await expect(b.call(fn)).rejects.toThrow("boom");
    await expect(b.call(fn)).rejects.toThrow("boom");
    expect(b.isOpen).toBe(false);
  });

  it("fails fast while open without calling the dependency", async () => {
    vi.useFakeTimers();
    const b = new CircuitBreaker({ threshold: 1, cooldownMs: 1000 });
    const fn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(b.call(fn)).rejects.toThrow("boom"); // trips on first failure
    const err = await b.call(fn).then(
      () => null,
      (e) => e,
    );
    expect(err).toBeInstanceOf(CircuitOpenError);
    expect(fn).toHaveBeenCalledTimes(1); // the fast-fail never reached the dependency
  });

  it("exposes how long until the probe via retryInMs", async () => {
    vi.useFakeTimers();
    const b = new CircuitBreaker({ threshold: 1, cooldownMs: 30_000 });
    const fn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(b.call(fn)).rejects.toThrow("boom");
    vi.advanceTimersByTime(10_000);
    const err = await b.call(fn).then(
      () => null,
      (e) => e,
    );
    expect(err).toBeInstanceOf(CircuitOpenError);
    expect((err as CircuitOpenError).retryInMs).toBe(20_000);
  });

  it("lets a single probe through after the cooldown and closes on success", async () => {
    vi.useFakeTimers();
    const b = new CircuitBreaker({ threshold: 1, cooldownMs: 1000 });
    const fn = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue("ok");
    await expect(b.call(fn)).rejects.toThrow("boom"); // trips
    await expect(b.call(fn)).rejects.toBeInstanceOf(CircuitOpenError); // open — fast fail
    vi.advanceTimersByTime(1001);
    await expect(b.call(fn)).resolves.toBe("ok"); // probe succeeds → closed
    expect(b.isOpen).toBe(false);
  });

  it("re-opens when the probe fails", async () => {
    vi.useFakeTimers();
    const b = new CircuitBreaker({ threshold: 2, cooldownMs: 1000 });
    const fn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(b.call(fn)).rejects.toThrow("boom");
    await expect(b.call(fn)).rejects.toThrow("boom"); // opens
    vi.advanceTimersByTime(1001);
    await expect(b.call(fn)).rejects.toThrow("boom"); // probe fails
    expect(b.isOpen).toBe(true);
    await expect(b.call(fn)).rejects.toBeInstanceOf(CircuitOpenError); // fast-fail again
  });
});