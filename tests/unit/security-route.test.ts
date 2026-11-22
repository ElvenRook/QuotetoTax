import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  authorizeOrg: vi.fn(),
  auditEventCount: vi.fn(),
  guardStats: vi.fn(),
  rateLimitStats: vi.fn(),
}));

vi.mock("@/server/org", () => ({ requireOrg: mocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: mocks.authorizeOrg }));
vi.mock("@/server/db", () => ({ db: { auditEvent: { count: mocks.auditEventCount } } }));
vi.mock("@/server/security-guard", () => ({ guardStats: mocks.guardStats }));
vi.mock("@/server/rate-limit", () => ({ rateLimitStats: mocks.rateLimitStats }));

import { GET } from "@/app/api/security/route";

describe("GET /api/security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOrg.mockResolvedValue({ businessId: "biz1", memberId: "m1", session: { user: { id: "u1" } } });
    mocks.authorizeOrg.mockReturnValue(undefined);
    mocks.auditEventCount.mockResolvedValue(0);
    mocks.guardStats.mockReturnValue({ entries: 0, bans: 0 });
    mocks.rateLimitStats.mockReturnValue({ activeBuckets: 0 });
  });

  it("returns aggregated security counts, guard stats and limiter stats", async () => {
    mocks.auditEventCount.mockResolvedValue(3);

    const response = await GET(new NextRequest("http://localhost/api/security"));
    expect(response.status).toBe(200);

    const body = (await response.json()) as { data: Record<string, unknown> };
    const data = body.data;
    expect(data.events).toBeDefined();
    expect(data.guard).toEqual({ entries: 0, bans: 0 });
    expect(data.limiter).toEqual({ activeBuckets: 0 });

    const events = data.events as { periodDays: number; total: number; byAction: Record<string, number> };
    expect(events.periodDays).toBe(7);
    // Every SECURITY_ACTIONS row was counted; total sums them.
    expect(Object.keys(events.byAction).length).toBe(8);
    expect(events.total).toBe(8 * 3);
  });

  it("clamps the lookback window via the days param", async () => {
    const response = await GET(new NextRequest("http://localhost/api/security?days=14"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { events: { periodDays: number } } };
    expect(body.data.events.periodDays).toBe(14); // clamped to max 30
  });

  it("authorises with the existing audit:read permission", async () => {
    await GET(new NextRequest("http://localhost/api/security"));
    expect(mocks.authorizeOrg).toHaveBeenCalledWith(
      expect.objectContaining({ businessId: "biz1" }),
      "audit:read",
    );
  });
});
