import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  authorizeOrg: vi.fn(),
  rateLimitHeaders: vi.fn(),
  getOrCreateTimeTrackingSettings: vi.fn(),
  updateTimeTrackingSettings: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-request-id": "test" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/server/org", () => ({ requireOrg: mocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: mocks.authorizeOrg }));
vi.mock("@/server/rate-limit", () => ({
  rateLimitHeaders: mocks.rateLimitHeaders,
  getClientIp: () => "127.0.0.1",
}));
vi.mock("@/server/time-tracking", () => ({
  getOrCreateTimeTrackingSettings: mocks.getOrCreateTimeTrackingSettings,
  updateTimeTrackingSettings: mocks.updateTimeTrackingSettings,
}));

import { GET, PATCH } from "@/app/api/time-tracking/settings/route";

const baseRow = {
  id: "tt1",
  businessId: "biz1",
  timerMode: "per_job",
  breakTracking: true,
  gpsEnabled: false,
  gpsOnClockIn: false,
  gpsOnClockOut: false,
  gpsOnStatusChange: false,
  offlineEnabled: true,
  geofenceEnabled: false,
  geofenceRadiusMeters: 100,
  defaultLabourRatePence: null as bigint | null,
  gdprNoticeShown: true,
  gdprConsentAt: null as Date | null,
};

function patchRequest(body: unknown) {
  return new NextRequest("http://localhost/api/time-tracking/settings", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

describe("time tracking settings API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOrg.mockResolvedValue({ businessId: "biz1", memberId: "m1" });
    mocks.rateLimitHeaders.mockReturnValue(null);
  });

  it("serialises the BigInt labour rate as a string so GET does not 500", async () => {
    mocks.getOrCreateTimeTrackingSettings.mockResolvedValue({
      ...baseRow,
      defaultLabourRatePence: 5000n,
      gdprConsentAt: new Date("2026-10-01T10:00:00.000Z"),
    });

    const response = await GET();

    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Record<string, unknown> };
    expect(body.data.defaultLabourRatePence).toBe("5000");
    expect(body.data.gdprConsentAt).toBe("2026-10-01T10:00:00.000Z");
  });

  it("accepts a numeric labour rate patch and returns the serialised row", async () => {
    mocks.updateTimeTrackingSettings.mockResolvedValue({
      ...baseRow,
      defaultLabourRatePence: 4500n,
    });

    const response = await PATCH(patchRequest({ defaultLabourRatePence: 4500 }));

    expect(response.status).toBe(200);
    expect(mocks.updateTimeTrackingSettings).toHaveBeenCalledWith("biz1", {
      defaultLabourRatePence: 4500,
    });
    const body = (await response.json()) as { data: Record<string, unknown> };
    expect(body.data.defaultLabourRatePence).toBe("4500");
  });

  it("rejects the legacy string labour rate with 400 Invalid input", async () => {
    const response = await PATCH(patchRequest({ defaultLabourRatePence: "4500" }));

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Invalid input");
    expect(mocks.updateTimeTrackingSettings).not.toHaveBeenCalled();
  });

  it("persists boolean toggles unchanged", async () => {
    mocks.updateTimeTrackingSettings.mockResolvedValue({ ...baseRow, breakTracking: false });

    const response = await PATCH(patchRequest({ breakTracking: false }));

    expect(response.status).toBe(200);
    expect(mocks.updateTimeTrackingSettings).toHaveBeenCalledWith("biz1", {
      breakTracking: false,
    });
  });
});
