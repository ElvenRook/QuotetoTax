import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  writeAudit: vi.fn(),
}));

vi.mock("@/server/audit", () => ({ writeAudit: mocks.writeAudit }));

import { rateLimitHeaders } from "@/server/rate-limit";

describe("rate-limit audit persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not audit when the request is allowed", () => {
    const res = rateLimitHeaders("rl-allow", { limit: 5, windowMs: 60_000 }, { ip: "1.2.3.4" });
    expect(res).toBeNull();
    expect(mocks.writeAudit).not.toHaveBeenCalled();
  });

  it("audits the first rejection of a window and dedupes the rest", async () => {
    const res1 = rateLimitHeaders("rl-dedup", { limit: 2, windowMs: 60_000 }, { ip: "1.2.3.4" });
    const res2 = rateLimitHeaders("rl-dedup", { limit: 2, windowMs: 60_000 }, { ip: "1.2.3.4" });
    // Both allowed (limit 2).
    expect(res1).toBeNull();
    expect(res2).toBeNull();

    const res3 = rateLimitHeaders("rl-dedup", { limit: 2, windowMs: 60_000 }, { ip: "1.2.3.4" });
    expect(res3).not.toBeNull();
    expect(res3?.status).toBe(429);
    await Promise.resolve(); // let the fire-and-forget promise settle
    expect(mocks.writeAudit).toHaveBeenCalledTimes(1);
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "security.rate_limited", ip: "1.2.3.4" }),
    );

    // Same window: further rejections are deduped (no second audit row).
    const res4 = rateLimitHeaders("rl-dedup", { limit: 2, windowMs: 60_000 }, { ip: "1.2.3.4" });
    expect(res4).not.toBeNull();
    await Promise.resolve();
    expect(mocks.writeAudit).toHaveBeenCalledTimes(1);
  });

  it("audits once per window and re-arms after the window resets", async () => {
    const res1 = rateLimitHeaders("rl-reset", { limit: 1, windowMs: 50 }, { ip: "5.6.7.8" });
    const res2 = rateLimitHeaders("rl-reset", { limit: 1, windowMs: 50 }, { ip: "5.6.7.8" });
    expect(res1).toBeNull();
    expect(res2).not.toBeNull();
    await Promise.resolve();
    expect(mocks.writeAudit).toHaveBeenCalledTimes(1);

    // Window has not elapsed yet — still deduped (no new audit).
    const res3 = rateLimitHeaders("rl-reset", { limit: 1, windowMs: 50 }, { ip: "5.6.7.8" });
    expect(res3).not.toBeNull();
    await Promise.resolve();
    expect(mocks.writeAudit).toHaveBeenCalledTimes(1);

    // After the window elapses the bucket arms again.
    await new Promise((r) => setTimeout(r, 100));
    const res4 = rateLimitHeaders("rl-reset", { limit: 1, windowMs: 50 }, { ip: "5.6.7.8" });
    expect(res4).toBeNull();
    await Promise.resolve();
    expect(mocks.writeAudit).toHaveBeenCalledTimes(1);
  });
});
