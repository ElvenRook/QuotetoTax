import { describe, it, expect, vi, beforeEach } from "vitest";

// M-02 — calendar assignedToId/quotationId tenant validation + notification guards.

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "test-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn(),
  business: { findUnique: vi.fn() },
  member: { findFirst: vi.fn(), findMany: vi.fn() },
  quotation: { findFirst: vi.fn() },
  calendarEvent: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  calendarEventStatusLog: { create: vi.fn() },
  user: { findUnique: vi.fn() },
  notification: { create: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

import { createCalendarEvent, updateCalendarEvent, updateEventStatus } from "@/server/calendar";
import { notifyAssignedUser } from "@/server/notifications";

function settle(): Promise<void> {
  // createCalendarEvent / updateEventStatus fire createNotification without
  // awaiting it — give the microtask chain a turn before asserting.
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation(async (arg: unknown) => {
    if (typeof arg === "function") return (arg as (tx: typeof dbMock) => unknown)(dbMock);
    return Promise.all(arg as Promise<unknown>[]);
  });
  vi.mocked(dbMock.user.findUnique).mockResolvedValue({ notificationPreferences: "{}" } as never);
  vi.mocked(dbMock.notification.create).mockResolvedValue({} as never);
});

describe("createCalendarEvent — tenant validation (M-02)", () => {
  it("rejects an assignedToId that is not an org member", async () => {
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findFirst).mockResolvedValue(null as never);

    await expect(
      createCalendarEvent("user-a", "biz-a", { title: "Job", date: "2026-09-10", assignedToId: "user-foreign" }),
    ).rejects.toThrow("Assignee not found");
    expect(dbMock.member.findFirst).toHaveBeenCalledWith({
      where: { userId: "user-foreign", organizationId: "org-a" },
    });
    expect(dbMock.calendarEvent.create).not.toHaveBeenCalled();
  });

  it("rejects a quotationId that does not belong to the business", async () => {
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null as never);

    await expect(
      createCalendarEvent("user-a", "biz-a", { title: "Job", date: "2026-09-10", quotationId: "foreign-quote" }),
    ).rejects.toThrow("Quotation not found");
    expect(dbMock.quotation.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign-quote", businessId: "biz-a" },
    });
    expect(dbMock.calendarEvent.create).not.toHaveBeenCalled();
  });

  it("accepts an org-member assignee and notifies them", async () => {
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findFirst).mockResolvedValue({ userId: "user-b-member" } as never);
    vi.mocked(dbMock.calendarEvent.create).mockResolvedValue({ id: "evt-1" } as never);

    const event = await createCalendarEvent("user-a", "biz-a", {
      title: "Site visit",
      date: "2026-09-10",
      assignedToId: "user-b-member",
    });

    expect(event.id).toBe("evt-1");
    expect(dbMock.calendarEvent.create).toHaveBeenCalledOnce();
    await settle();
    expect(dbMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "user-b-member", organizationId: "org-a" }),
    });
  });

  it("accepts a business-owned quotationId", async () => {
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({ id: "quote-own" } as never);
    vi.mocked(dbMock.calendarEvent.create).mockResolvedValue({ id: "evt-2" } as never);

    const event = await createCalendarEvent("user-a", "biz-a", {
      title: "Job",
      date: "2026-09-10",
      quotationId: "quote-own",
    });
    expect(event.id).toBe("evt-2");
  });
});

describe("updateCalendarEvent — tenant validation (M-02)", () => {
  const existing = { id: "evt-1", businessId: "biz-a", status: "SCHEDULED" };

  it("rejects a foreign assignedToId", async () => {
    vi.mocked(dbMock.calendarEvent.findFirst).mockResolvedValue(existing as never);
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findFirst).mockResolvedValue(null as never);

    await expect(
      updateCalendarEvent("user-a", "biz-a", "evt-1", { assignedToId: "user-foreign" }),
    ).rejects.toThrow("Assignee not found");
    expect(dbMock.calendarEvent.update).not.toHaveBeenCalled();
  });

  it("rejects a foreign quotationId", async () => {
    vi.mocked(dbMock.calendarEvent.findFirst).mockResolvedValue(existing as never);
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null as never);

    await expect(
      updateCalendarEvent("user-a", "biz-a", "evt-1", { quotationId: "foreign-quote" }),
    ).rejects.toThrow("Quotation not found");
    expect(dbMock.calendarEvent.update).not.toHaveBeenCalled();
  });

  it("allows clearing assignedToId with null/empty without a lookup", async () => {
    vi.mocked(dbMock.calendarEvent.findFirst).mockResolvedValue(existing as never);
    vi.mocked(dbMock.calendarEvent.update).mockResolvedValue({ ...existing, assignedToId: null } as never);

    const result = await updateCalendarEvent("user-a", "biz-a", "evt-1", { assignedToId: "" });
    expect(result.id).toBe("evt-1");
    expect(dbMock.member.findFirst).not.toHaveBeenCalled();
    expect(dbMock.calendarEvent.update).toHaveBeenCalledOnce();
  });
});

describe("updateEventStatus — completion notify filters to org members (M-02)", () => {
  it("skips notification for a stale foreign assignedToId", async () => {
    vi.mocked(dbMock.calendarEvent.findFirst).mockResolvedValue({
      id: "evt-1",
      businessId: "biz-a",
      status: "ON_SITE",
      assignedToId: "user-foreign",
      createdById: "user-a",
      title: "Job",
    } as never);
    vi.mocked(dbMock.calendarEvent.update).mockResolvedValue({ id: "evt-1" } as never);
    vi.mocked(dbMock.calendarEventStatusLog.create).mockResolvedValue({} as never);
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findMany).mockResolvedValue([] as never);

    await updateEventStatus("user-a", "biz-a", "evt-1", "COMPLETED");
    await settle();

    expect(dbMock.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: "org-a" }),
      }),
    );
    expect(dbMock.notification.create).not.toHaveBeenCalled();
  });

  it("notifies when the assignee is an org member", async () => {
    vi.mocked(dbMock.calendarEvent.findFirst).mockResolvedValue({
      id: "evt-1",
      businessId: "biz-a",
      status: "ON_SITE",
      assignedToId: "user-member",
      createdById: "user-a",
      title: "Job",
    } as never);
    vi.mocked(dbMock.calendarEvent.update).mockResolvedValue({ id: "evt-1" } as never);
    vi.mocked(dbMock.calendarEventStatusLog.create).mockResolvedValue({} as never);
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findMany).mockResolvedValue([{ userId: "user-member" }] as never);

    await updateEventStatus("user-a", "biz-a", "evt-1", "COMPLETED");
    await settle();

    expect(dbMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "user-member" }),
    });
  });
});

describe("notifyAssignedUser — org-membership guard (M-02)", () => {
  it("does not write into a non-member's feed", async () => {
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findFirst).mockResolvedValue(null as never);

    await notifyAssignedUser({
      businessId: "biz-a",
      userId: "user-foreign",
      actorId: "user-a",
      type: "quotation.assigned",
      title: "Quotation assigned to you",
    });

    expect(dbMock.notification.create).not.toHaveBeenCalled();
  });

  it("writes for a member of the business's org", async () => {
    vi.mocked(dbMock.business.findUnique).mockResolvedValue({ organizationId: "org-a" } as never);
    vi.mocked(dbMock.member.findFirst).mockResolvedValue({ userId: "user-member" } as never);

    await notifyAssignedUser({
      businessId: "biz-a",
      userId: "user-member",
      actorId: "user-a",
      type: "quotation.assigned",
      title: "Quotation assigned to you",
    });

    expect(dbMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "user-member", organizationId: "org-a" }),
    });
  });
});
