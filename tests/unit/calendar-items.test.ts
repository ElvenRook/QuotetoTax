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

    const items = await listCalendarItems("owner-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].quotationId).toBe("q-1");
  });

  it("emits two items (start + completion) when the dates differ", async () => {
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

    const items = await listCalendarItems("owner-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(2);
    const start = jobs.find((i) => i.kind === "job" && i.startDate === "2026-08-14");
    const completion = jobs.find((i) => i.kind === "job" && i.completionDate === "2026-08-20");
    expect(start?.kind === "job" && start.quotationId).toBe("q-2");
    expect(completion?.kind === "job" && completion.quotationId).toBe("q-2");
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

    const items = await listCalendarItems("owner-1", "2026-08-01", "2026-08-31");

    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind === "job" && jobs[0].startDate).toBe("2026-08-18");
  });
});