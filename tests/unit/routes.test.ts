import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  calendarEvent: {
    findMany: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

import { getJobStops, getTodaysStops, getMonthJobDates, buildRouteUrl } from "@/server/routes";

beforeEach(() => {
  vi.mocked(dbMock.calendarEvent.findMany).mockReset();
});

describe("buildRouteUrl", () => {
  it("builds a destination-only URL for a single stop", () => {
    const url = buildRouteUrl([{ address: "1 High St, London", label: "A", eventId: "e1" }]);
    expect(url).toContain("https://www.google.com/maps/dir/?");
    expect(url).toContain("destination=1+High+St%2C+London");
    expect(url).not.toContain("waypoints");
    expect(url).toContain("travelmode=driving");
    expect(url).toContain("api=1");
  });

  it("builds origin/waypoints/destination URL for multiple stops", () => {
    const url = buildRouteUrl([
      { address: "A St", label: "A", eventId: "e1" },
      { address: "B St", label: "B", eventId: "e2" },
      { address: "C St", label: "C", eventId: "e3" },
    ]);
    expect(url).toContain("destination=C+St");
    expect(url).toContain("waypoints=B+St");
  });

  it("omits waypoints for exactly two stops (first is origin, last destination)", () => {
    const url = buildRouteUrl([
      { address: "A St", label: "A", eventId: "e1" },
      { address: "B St", label: "B", eventId: "e2" },
    ]);
    expect(url).toContain("destination=B+St");
    expect(url).not.toContain("waypoints");
  });

  it("throws for zero stops", () => {
    expect(() => buildRouteUrl([])).toThrow();
  });
});

describe("getJobStops", () => {
  it("queries with a UK-local day window (local midnight to next local midnight)", async () => {
    vi.mocked(dbMock.calendarEvent.findMany).mockResolvedValue([] as never);

    await getJobStops("biz-1", "2026-10-18");

    const args = vi.mocked(dbMock.calendarEvent.findMany).mock.calls[0]?.[0] as {
      where: { date: { gte: Date; lt: Date }; businessId: string; status: unknown; location: unknown };
    };
    // Local-midnight boundaries — NOT UTC (T00:00:00.000Z). A job dated tomorrow
    // stored as local midnight (23:00Z the day before in BST) must not leak into today.
    expect(args.where.date.gte).toEqual(new Date(2026, 9, 18));
    expect(args.where.date.lt).toEqual(new Date(2026, 9, 19));
    expect(args.where.businessId).toBe("biz-1");
    expect(args.where.status).toEqual({ not: "CANCELLED" });
    expect(args.where.location).toEqual({ not: null });
  });

  it("rejects an invalid date", async () => {
    await expect(getJobStops("biz-1", "not-a-date")).rejects.toThrow("Invalid date");
    expect(dbMock.calendarEvent.findMany).not.toHaveBeenCalled();
  });

  it("maps events to stops with local HH:MM time from startTime", async () => {
    const start = new Date(2026, 9, 18, 8, 0); // 08:00 local — jobs start at 8am
    vi.mocked(dbMock.calendarEvent.findMany).mockResolvedValue([
      {
        id: "evt-1",
        title: "Patio job",
        location: "1 High St, London",
        startTime: start,
        date: new Date(2026, 9, 18),
        status: "SCHEDULED",
      },
      {
        id: "evt-2",
        title: "No-time event",
        location: "2 Low St, London",
        startTime: null,
        date: new Date(2026, 9, 18),
        status: "ON_SITE",
      },
      {
        // Belt-and-braces: null location slipped past the where filter
        id: "evt-3",
        title: "No address",
        location: null,
        startTime: null,
        date: new Date(2026, 9, 18),
        status: "SCHEDULED",
      },
    ] as never);

    const stops = await getJobStops("biz-1", "2026-10-18");

    expect(stops).toEqual([
      { address: "1 High St, London", label: "Patio job", eventId: "evt-1", time: "08:00" },
      { address: "2 Low St, London", label: "No-time event", eventId: "evt-2", time: undefined },
    ]);
  });
});

describe("getTodaysStops", () => {
  it("delegates to getJobStops with today's UK-local date", async () => {
    vi.mocked(dbMock.calendarEvent.findMany).mockResolvedValue([] as never);

    await getTodaysStops("biz-1");

    const args = vi.mocked(dbMock.calendarEvent.findMany).mock.calls[0]?.[0] as {
      where: { date: { gte: Date; lt: Date } };
    };
    const today = new Date();
    expect(args.where.date.gte).toEqual(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  });
});

describe("getMonthJobDates", () => {
  it("queries with local month bounds and returns sorted unique dates", async () => {
    vi.mocked(dbMock.calendarEvent.findMany).mockResolvedValue([
      { date: new Date(2026, 9, 18) },
      { date: new Date(2026, 9, 18) },
      { date: new Date(2026, 9, 2) },
      { date: new Date(2026, 9, 31) },
    ] as never);

    const dates = await getMonthJobDates("biz-1", 2026, 10);

    const args = vi.mocked(dbMock.calendarEvent.findMany).mock.calls[0]?.[0] as {
      where: { date: { gte: Date; lt: Date }; status: unknown };
    };
    expect(args.where.date.gte).toEqual(new Date(2026, 9, 1));
    expect(args.where.date.lt).toEqual(new Date(2026, 10, 1));
    expect(args.where.status).toEqual({ not: "CANCELLED" });
    expect(dates).toEqual(["2026-10-02", "2026-10-18", "2026-10-31"]);
  });
});
