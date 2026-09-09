import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    calendarEvent: { findMany: vi.fn() },
    quotation: { findMany: vi.fn() },
  },
}));

vi.mock("@/server/db", () => ({
  db: mockDb,
}));

vi.mock("@/server/businesses", () => ({
  getBusinessIdForOwner: vi.fn().mockResolvedValue("biz-1"),
  getBusinessWithSettings: vi.fn().mockResolvedValue({ id: "biz-1", settings: {} }),
}));

vi.mock("@/lib/env", () => ({
  env: { appUrl: "http://localhost:3000", authSecret: "test", aiApiKey: "", aiBaseUrl: "", aiModel: "", emailUser: "", emailPass: "" },
  assertEnvOk: () => undefined,
  hasMissingSecrets: () => [],
  isAiConfigured: () => false,
  isEmailConfigured: () => false,
}));

import { listCalendarItems } from "@/server/calendar";

describe("listCalendarItems — dedupes same-day quotations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("emits a single job item when start and completion dates are the same", async () => {
    mockDb.calendarEvent.findMany.mockResolvedValue([]);
    mockDb.quotation.findMany.mockResolvedValue([
      {
        id: "q-1",
        quoteNumber: "QT-00001-2026",
        title: "Roof repair",
        status: "SENT",
        startDate: new Date("2026-08-14T09:00:00.000Z"),
        completionDate: new Date("2026-08-14T17:00:00.000Z"),
        client: null,
      },
    ]);

    const items = await listCalendarItems("owner-1", "biz-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].quotationId).toBe("q-1");
  });

  it("emits a single item with both dates when start and completion are in range", async () => {
    mockDb.calendarEvent.findMany.mockResolvedValue([]);
    mockDb.quotation.findMany.mockResolvedValue([
      {
        id: "q-2",
        quoteNumber: "QT-00002-2026",
        title: "Extension",
        status: "DRAFT",
        startDate: new Date("2026-08-14T09:00:00.000Z"),
        completionDate: new Date("2026-08-20T17:00:00.000Z"),
        client: null,
      },
    ]);

    const items = await listCalendarItems("owner-1", "biz-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].startDate).toBe("2026-08-14");
    expect(jobs[0].kind === "job" && jobs[0].completionDate).toBe("2026-08-20");
  });

  it("emits a single item when only a completion date exists", async () => {
    mockDb.calendarEvent.findMany.mockResolvedValue([]);
    mockDb.quotation.findMany.mockResolvedValue([
      {
        id: "q-3",
        quoteNumber: "QT-00003-2026",
        title: "Cleanup",
        status: "ACCEPTED",
        startDate: null,
        completionDate: new Date("2026-08-18T17:00:00.000Z"),
        client: null,
      },
    ]);

    const items = await listCalendarItems("owner-1", "biz-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].startDate).toBe("2026-08-18");
  });

  it("emits a spanning job on the first visible day when start < from AND completion > to", async () => {
    mockDb.calendarEvent.findMany.mockResolvedValue([]);
    mockDb.quotation.findMany.mockResolvedValue([
      {
        id: "q-4",
        quoteNumber: "QT-00004-2026",
        title: "Long project",
        status: "ACCEPTED",
        startDate: new Date("2026-07-15T09:00:00.000Z"),
        completionDate: new Date("2026-09-15T17:00:00.000Z"),
        client: null,
      },
    ]);

    const items = await listCalendarItems("owner-1", "biz-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].startDate).toBe("2026-08-01");
    expect(jobs[0].kind === "job" && jobs[0].completionDate).toBe("2026-08-31");
  });

  it("emits only start item when start is in range but completion is out of range", async () => {
    mockDb.calendarEvent.findMany.mockResolvedValue([]);
    // Real Prisma OR would include this (startDate is in range)
    mockDb.quotation.findMany.mockResolvedValue([
      {
        id: "q-5",
        quoteNumber: "QT-00005-2026",
        title: "Start-only job",
        status: "SENT",
        startDate: new Date("2026-08-10T09:00:00.000Z"),
        completionDate: new Date("2026-09-20T17:00:00.000Z"),
        client: null,
      },
    ]);

    const items = await listCalendarItems("owner-1", "biz-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].startDate).toBe("2026-08-10");
  });

  it("omits jobs entirely outside the range", async () => {
    mockDb.calendarEvent.findMany.mockResolvedValue([]);
    // Real Prisma would filter by OR clause; mock returns empty to simulate that
    mockDb.quotation.findMany.mockResolvedValue([]);

    const items = await listCalendarItems("owner-1", "biz-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(0);
  });
});