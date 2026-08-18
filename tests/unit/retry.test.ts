import { describe, expect, it, vi } from "vitest";
import { retry } from "@/lib/retry";

describe("retry", () => {
  it("returns the value on first success", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    await expect(retry(fn, { attempts: 3, baseDelayMs: 1 })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries a failing call and succeeds on a later attempt", async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom 1"))
      .mockRejectedValueOnce(new Error("boom 2"))
      .mockResolvedValueOnce("recovered");
    await expect(retry(fn, { attempts: 3, baseDelayMs: 1 })).resolves.toBe("recovered");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("throws after exhausting attempts", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("persistent"));
    await expect(retry(fn, { attempts: 3, baseDelayMs: 1 })).rejects.toThrow("persistent");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry when the error is not retryable", async () => {
    const permanent = new Error("permanent");
    const fn = vi.fn().mockRejectedValue(permanent);
    const isRetryable = vi.fn().mockReturnValue(false);
    await expect(retry(fn, { attempts: 3, baseDelayMs: 1, isRetryable })).rejects.toBe(permanent);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(isRetryable).toHaveBeenCalledWith(permanent);
  });

  it("only retries errors matching the predicate", async () => {
    const transient = new Error("transient");
    const permanent = new Error("permanent");
    const fn = vi
      .fn()
      .mockRejectedValueOnce(transient)
      .mockRejectedValueOnce(permanent)
      .mockResolvedValueOnce("unused");
    const isRetryable = (e: unknown) => e !== permanent;
    await expect(retry(fn, { attempts: 3, baseDelayMs: 1, isRetryable })).rejects.toBe(permanent);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("respects a single-attempt configuration", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("nope"));
    await expect(retry(fn, { attempts: 1, baseDelayMs: 1 })).rejects.toThrow("nope");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("caps backoff at maxDelayMs and applies jitter within bounds", async () => {
    const sleeps: number[] = [];
    vi.spyOn(global, "setTimeout").mockImplementation(((fn: TimerHandler, ms?: number) => {
      if (typeof ms === "number") sleeps.push(ms);
      if (typeof fn === "function") fn();
      return 0 as unknown as NodeJS.Timeout;
    }) as unknown as typeof setTimeout);

    const fn = vi.fn().mockRejectedValue(new Error("flaky"));
    await retry(fn, { attempts: 4, baseDelayMs: 1000, maxDelayMs: 1000 }).catch(() => undefined);

    expect(fn).toHaveBeenCalledTimes(4);
    expect(sleeps).toHaveLength(3);
    for (const s of sleeps) {
      expect(s).toBeGreaterThanOrEqual(500); // 50% jitter floor
      expect(s).toBeLessThanOrEqual(1000); // capped at maxDelayMs
    }
    vi.restoreAllMocks();
  });
});