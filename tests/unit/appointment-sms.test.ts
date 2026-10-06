import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

// Phase A — day-before / morning-of appointment texts (opt-in, quiet hours,
// idempotency stamps) + scheduler wiring.

vi.mock("server-only", () => ({}));

const dbMock = vi.hoisted(() => ({
  business: { findFirst: vi.fn(), findMany: vi.fn() },
  calendarEvent: { findMany: vi.fn(), update: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

const remindersMock = vi.hoisted(() => ({
  getReminderConfig: vi.fn(),
  sweepReminders: vi.fn(),
}));
vi.mock("@/server/reminders", () => remindersMock);

const smsMocks = vi.hoisted(() => ({ sendAppointmentSms: vi.fn() }));
vi.mock("@/server/sms-senders", () => smsMocks);

const transportMock = vi.hoisted(() => ({ getTransportForBusiness: vi.fn() }));
vi.mock("@/server/sms-transport", () => transportMock);

const invoicesMock = vi.hoisted(() => ({ sweepOverdue: vi.fn() }));
vi.mock("@/server/invoices", () => invoicesMock);

const autoMatchMock = vi.hoisted(() => ({ autoMatchBusiness: vi.fn() }));
vi.mock("@/server/bank-auto-match", () => autoMatchMock);

vi.mock("@/lib/log", () => ({ log: vi.fn() }));

import { sweepAppointmentSms } from "@/server/appointment-sms";
import { sweepAllBusinesses } from "@/server/scheduler";

/** Local-time fixtures so the quiet-hours guard (08:00–20:00) is deterministic. */
function setLocalTime(dayOffset: number, hour: number, minute = 30) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  vi.setSystemTime(d);
}

function localMidnight(dayOffset: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(0, 0, 0, 0);
  return d;
}

function eventFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "ev-1",
    title: "Bathroom refit",
    date: localMidnight(1),
    startTime: new Date(2026, 0, 1, 9, 0, 0),
    location: "12 Mill Lane",
    quotationId: "q-1",
    smsDayBeforeSentAt: null,
    smsMorningOfSentAt: null,
    quotation: {
      client: { mobile: null, phone: "07700900123", smsChaserOptOut: false },
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  setLocalTime(0, 8, 30);
  remindersMock.getReminderConfig.mockResolvedValue({
    intervalDays: [7, 14, 21],
    maxReminders: 3,
    channel: "email",
    quoteIntervalDays: [3, 7, 14],
    appointmentSms: true,
  });
  dbMock.business.findFirst.mockResolvedValue({ name: "Ace Repairs" });
  dbMock.calendarEvent.findMany.mockResolvedValue([]);
  dbMock.calendarEvent.update.mockResolvedValue({} as never);
  transportMock.getTransportForBusiness.mockResolvedValue({ name: "twilio" });
  smsMocks.sendAppointmentSms.mockResolvedValue({ record: { id: "sm-1" } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sweepAppointmentSms", () => {
  it("no-ops when the business has not opted in", async () => {
    remindersMock.getReminderConfig.mockResolvedValue({
      intervalDays: [7],
      maxReminders: 3,
      channel: "email",
      quoteIntervalDays: [3],
      appointmentSms: false,
    });

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(0);
    expect(dbMock.calendarEvent.findMany).not.toHaveBeenCalled();
  });

  it("no-ops outside quiet hours (08:00–20:00 local)", async () => {
    setLocalTime(0, 3, 15);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(0);
    expect(dbMock.calendarEvent.findMany).not.toHaveBeenCalled();
  });

  it("no-ops when no SMS transport is configured", async () => {
    transportMock.getTransportForBusiness.mockResolvedValue(null);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(0);
    expect(dbMock.calendarEvent.findMany).not.toHaveBeenCalled();
  });

  it("sends the day-before reminder for tomorrow's event and stamps it", async () => {
    dbMock.calendarEvent.findMany.mockResolvedValue([eventFixture()]);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(1);
    expect(smsMocks.sendAppointmentSms).toHaveBeenCalledWith(
      "biz-1",
      expect.objectContaining({
        quotationId: "q-1",
        clientPhone: "07700900123",
        businessName: "Ace Repairs",
        title: "Bathroom refit",
        location: "12 Mill Lane",
        whenLabel: expect.stringContaining("at "),
      }),
    );
    expect(dbMock.calendarEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "ev-1" },
        data: { smsDayBeforeSentAt: expect.any(Date) },
      }),
    );
  });

  it("sends the morning-of reminder for today's event", async () => {
    dbMock.calendarEvent.findMany.mockResolvedValue([
      eventFixture({ date: localMidnight(0) }),
    ]);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(1);
    expect(dbMock.calendarEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "ev-1" },
        data: { smsMorningOfSentAt: expect.any(Date) },
      }),
    );
  });

  it("stamps the reminder even when the provider send fails (no retry storm)", async () => {
    smsMocks.sendAppointmentSms.mockResolvedValue(null);
    dbMock.calendarEvent.findMany.mockResolvedValue([eventFixture()]);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(0);
    expect(dbMock.calendarEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "ev-1" },
        data: { smsDayBeforeSentAt: expect.any(Date) },
      }),
    );
  });

  it("skips clients who opted out of SMS without stamping", async () => {
    dbMock.calendarEvent.findMany.mockResolvedValue([
      eventFixture({
        quotation: { client: { mobile: null, phone: "07700900123", smsChaserOptOut: true } },
      }),
    ]);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(0);
    expect(smsMocks.sendAppointmentSms).not.toHaveBeenCalled();
    expect(dbMock.calendarEvent.update).not.toHaveBeenCalled();
  });

  it("skips events with no phone number on the client", async () => {
    dbMock.calendarEvent.findMany.mockResolvedValue([
      eventFixture({
        quotation: { client: { mobile: null, phone: null, smsChaserOptOut: false } },
      }),
    ]);

    const result = await sweepAppointmentSms("biz-1");

    expect(result.sent).toBe(0);
    expect(smsMocks.sendAppointmentSms).not.toHaveBeenCalled();
  });
});

describe("sweepAllBusinesses — scheduler wiring", () => {
  it("runs the appointment SMS sweep alongside the invoice/reminder sweeps", async () => {
    dbMock.business.findMany.mockResolvedValue([{ id: "biz-1", name: "Ace Repairs" }]);
    invoicesMock.sweepOverdue.mockResolvedValue({ overdueCount: 1 });
    remindersMock.sweepReminders.mockResolvedValue({ remindersSent: 2 });
    autoMatchMock.autoMatchBusiness.mockResolvedValue({ matched: 3, considered: 5, skipped: 2 });

    const result = await sweepAllBusinesses();

    expect(invoicesMock.sweepOverdue).toHaveBeenCalledWith("biz-1");
    expect(remindersMock.sweepReminders).toHaveBeenCalledWith("biz-1");
    expect(remindersMock.getReminderConfig).toHaveBeenCalledWith("biz-1");
    expect(autoMatchMock.autoMatchBusiness).toHaveBeenCalledWith("biz-1");
    expect(result).toEqual({
      businesses: 1,
      overdueMarked: 1,
      remindersSent: 2,
      appointmentSmsSent: 0,
      autoMatched: 3,
    });
  });
});
