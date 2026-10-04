import { describe, expect, it, vi, beforeEach } from "vitest";

// Phase A — channel-aware reminder sweep: invoice chasers (email/SMS/both),
// opt-out cancellation, and quotation follow-up schedules.

vi.mock("server-only", () => ({}));

const dbMock = vi.hoisted(() => ({
  businessSettings: { findFirst: vi.fn() },
  business: { findFirst: vi.fn() },
  invoice: { findMany: vi.fn(), findFirst: vi.fn() },
  quotation: { findMany: vi.fn(), findFirst: vi.fn() },
  client: { findFirst: vi.fn() },
  reminderSchedule: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

const emailMocks = vi.hoisted(() => ({
  sendInvoiceEmail: vi.fn(),
  sendPreDueReminder: vi.fn(),
  sendQuoteFollowUp: vi.fn(),
}));
vi.mock("@/server/email", () => emailMocks);

const smsMocks = vi.hoisted(() => ({
  sendPaymentReminderSms: vi.fn(),
  sendQuoteFollowUpSms: vi.fn(),
}));
vi.mock("@/server/sms-senders", () => smsMocks);

const transportMock = vi.hoisted(() => ({ getTransportForBusiness: vi.fn() }));
vi.mock("@/server/sms-transport", () => transportMock);

const sharesMock = vi.hoisted(() => ({ createShareLink: vi.fn() }));
vi.mock("@/server/shares-core", () => sharesMock);

vi.mock("@/server/invoices", () => ({ getInvoiceForOwner: vi.fn() }));
const auditMock = vi.hoisted(() => ({ writeAudit: vi.fn() }));
vi.mock("@/server/audit", () => auditMock);

import { sweepReminders, scheduleFollowUpsForQuotation } from "@/server/reminders";

const DUE_AT = new Date("2026-09-01T00:00:00.000Z");

function overdueSchedule(overrides: Record<string, unknown> = {}) {
  return {
    id: "rs-1",
    invoiceId: "inv-1",
    quotationId: null,
    status: "ACTIVE",
    intervalDays: 7,
    maxReminders: 3,
    sentCount: 0,
    nextSendAt: new Date(Date.now() - 60_000),
    lastSentAt: null,
    createdAt: new Date(),
    invoice: {
      id: "inv-1",
      invoiceNumber: "INV-00001",
      clientId: "cl-1",
      dueAt: DUE_AT,
      grandTotalPence: 125000n,
      status: "OVERDUE",
      client: {
        name: "Ada",
        companyName: null,
        email: "ada@example.com",
        phone: null,
        mobile: null,
        emailChaserOptOut: false,
        smsChaserOptOut: false,
      },
    },
    quotation: null,
    ...overrides,
  };
}

function quoteSchedule(overrides: Record<string, unknown> = {}, quoteOverrides: Record<string, unknown> = {}) {
  return {
    id: "rs-q",
    invoiceId: null,
    quotationId: "q-1",
    status: "ACTIVE",
    intervalDays: 3,
    maxReminders: 3,
    sentCount: 0,
    nextSendAt: new Date(Date.now() - 60_000),
    lastSentAt: null,
    createdAt: new Date(),
    invoice: null,
    quotation: {
      id: "q-1",
      quoteNumber: "QT-00001",
      status: "SENT",
      sentAt: new Date("2026-09-01T00:00:00.000Z"),
      grandTotalPence: 500000n,
      client: {
        name: "Ada",
        companyName: null,
        email: "ada@example.com",
        phone: null,
        mobile: null,
        emailChaserOptOut: false,
        smsChaserOptOut: false,
      },
      ...quoteOverrides,
    },
    ...overrides,
  };
}

function setConfig(json: string | null) {
  dbMock.businessSettings.findFirst.mockResolvedValue({ reminderConfigJson: json } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.businessSettings.findFirst.mockResolvedValue(null);
  dbMock.business.findFirst.mockResolvedValue({ ownerId: "owner-1" });
  dbMock.invoice.findMany.mockResolvedValue([]);
  dbMock.quotation.findMany.mockResolvedValue([]);
  dbMock.reminderSchedule.findMany.mockResolvedValue([]);
  dbMock.reminderSchedule.findFirst.mockResolvedValue(null);
  dbMock.reminderSchedule.create.mockResolvedValue({} as never);
  dbMock.reminderSchedule.update.mockResolvedValue({} as never);
  transportMock.getTransportForBusiness.mockResolvedValue({ name: "twilio" });
  sharesMock.createShareLink.mockResolvedValue({ url: "http://localhost:3000/s/tok" });
  emailMocks.sendInvoiceEmail.mockResolvedValue({ record: { id: "er-1" } });
  emailMocks.sendPreDueReminder.mockResolvedValue({ record: { id: "er-2" } });
  emailMocks.sendQuoteFollowUp.mockResolvedValue({ record: { id: "er-3" } });
  smsMocks.sendPaymentReminderSms.mockResolvedValue({ record: { id: "sm-1" } });
  smsMocks.sendQuoteFollowUpSms.mockResolvedValue({ record: { id: "sm-2" } });
  auditMock.writeAudit.mockResolvedValue(undefined);
});

describe("sweepReminders — invoice chasers", () => {
  it("sends an email chaser on the default email channel and advances the schedule", async () => {
    dbMock.reminderSchedule.findMany.mockResolvedValue([overdueSchedule()]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(1);
    expect(emailMocks.sendInvoiceEmail).toHaveBeenCalledWith("owner-1", "biz-1", "inv-1", { isChaser: true });
    expect(smsMocks.sendPaymentReminderSms).not.toHaveBeenCalled();
    expect(dbMock.reminderSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "rs-1" },
        data: expect.objectContaining({ sentCount: 1, lastSentAt: expect.any(Date), intervalDays: 14 }),
      }),
    );
    expect(auditMock.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "reminder.sent", invoiceId: "inv-1" }),
    );
  });

  it("sends SMS only (with a share link) when channel=sms", async () => {
    setConfig(JSON.stringify({ channel: "sms" }));
    const schedule = overdueSchedule();
    (schedule.invoice as { client: Record<string, unknown> }).client.phone = "07700900123";
    dbMock.reminderSchedule.findMany.mockResolvedValue([schedule]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(1);
    expect(emailMocks.sendInvoiceEmail).not.toHaveBeenCalled();
    expect(sharesMock.createShareLink).toHaveBeenCalledWith("biz-1", { invoiceId: "inv-1" });
    expect(smsMocks.sendPaymentReminderSms).toHaveBeenCalledWith(
      "biz-1",
      "inv-1",
      "07700900123",
      "INV-00001",
      125000,
      "http://localhost:3000/s/tok",
    );
    expect(dbMock.reminderSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sentCount: 1 }) }),
    );
  });

  it("sends both email and SMS when channel=both", async () => {
    setConfig(JSON.stringify({ channel: "both" }));
    const schedule = overdueSchedule();
    (schedule.invoice as { client: Record<string, unknown> }).client.phone = "07700900123";
    dbMock.reminderSchedule.findMany.mockResolvedValue([schedule]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(1);
    expect(emailMocks.sendInvoiceEmail).toHaveBeenCalled();
    expect(smsMocks.sendPaymentReminderSms).toHaveBeenCalled();
  });

  it("cancels the schedule when the client opted out of every configured channel", async () => {
    setConfig(JSON.stringify({ channel: "both" }));
    const schedule = overdueSchedule();
    const client = schedule.invoice.client as Record<string, unknown>;
    client.emailChaserOptOut = true;
    client.smsChaserOptOut = true;
    client.phone = "07700900123";
    dbMock.reminderSchedule.findMany.mockResolvedValue([schedule]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(0);
    expect(emailMocks.sendInvoiceEmail).not.toHaveBeenCalled();
    expect(smsMocks.sendPaymentReminderSms).not.toHaveBeenCalled();
    expect(dbMock.reminderSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "rs-1" }, data: { status: "CANCELLED" } }),
    );
  });

  it("leaves the schedule untouched when an email attempt throws (retry next sweep)", async () => {
    emailMocks.sendInvoiceEmail.mockRejectedValue(new Error("smtp down"));
    dbMock.reminderSchedule.findMany.mockResolvedValue([overdueSchedule()]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(0);
    expect(dbMock.reminderSchedule.update).not.toHaveBeenCalled();
  });

  it("retries when SMS-only delivery fails (no advance, no cancel)", async () => {
    setConfig(JSON.stringify({ channel: "sms" }));
    smsMocks.sendPaymentReminderSms.mockResolvedValue(null);
    const schedule = overdueSchedule();
    (schedule.invoice as { client: Record<string, unknown> }).client.phone = "07700900123";
    dbMock.reminderSchedule.findMany.mockResolvedValue([schedule]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(0);
    expect(dbMock.reminderSchedule.update).not.toHaveBeenCalled();
  });
});

describe("sweepReminders — quotation follow-ups", () => {
  it("sends an email follow-up and advances along quoteIntervalDays", async () => {
    dbMock.reminderSchedule.findMany.mockResolvedValue([quoteSchedule()]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(1);
    expect(emailMocks.sendQuoteFollowUp).toHaveBeenCalledWith("owner-1", "biz-1", "q-1");
    expect(smsMocks.sendQuoteFollowUpSms).not.toHaveBeenCalled();
    expect(dbMock.reminderSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "rs-q" },
        data: expect.objectContaining({ sentCount: 1, intervalDays: 7 }),
      }),
    );
    expect(auditMock.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "reminder.sent", quotationId: "q-1" }),
    );
  });

  it("sends the follow-up by SMS with a share link when channel=sms", async () => {
    setConfig(JSON.stringify({ channel: "sms" }));
    const schedule = quoteSchedule();
    (schedule.quotation as { client: Record<string, unknown> }).client.phone = "07700900123";
    dbMock.reminderSchedule.findMany.mockResolvedValue([schedule]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(1);
    expect(emailMocks.sendQuoteFollowUp).not.toHaveBeenCalled();
    expect(sharesMock.createShareLink).toHaveBeenCalledWith("biz-1", { quotationId: "q-1" });
    expect(smsMocks.sendQuoteFollowUpSms).toHaveBeenCalledWith(
      "biz-1",
      "q-1",
      "07700900123",
      "QT-00001",
      500000,
      "http://localhost:3000/s/tok",
    );
  });

  it("cancels the follow-up schedule when the quote has left SENT", async () => {
    dbMock.reminderSchedule.findMany.mockResolvedValue([
      quoteSchedule({}, { status: "ACCEPTED" }),
    ]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(0);
    expect(emailMocks.sendQuoteFollowUp).not.toHaveBeenCalled();
    expect(smsMocks.sendQuoteFollowUpSms).not.toHaveBeenCalled();
    expect(dbMock.reminderSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "rs-q" }, data: { status: "CANCELLED" } }),
    );
  });

  it("completes the schedule after maxReminders follow-ups", async () => {
    dbMock.reminderSchedule.findMany.mockResolvedValue([
      quoteSchedule({ sentCount: 2, intervalDays: 14 }),
    ]);

    const result = await sweepReminders("biz-1");

    expect(result.remindersSent).toBe(1);
    expect(dbMock.reminderSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "rs-q" },
        data: expect.objectContaining({ status: "COMPLETED", sentCount: 3 }),
      }),
    );
  });

  it("lazily schedules follow-ups for SENT quotes that have none", async () => {
    dbMock.quotation.findMany.mockResolvedValue([{ id: "q-1" }]);
    dbMock.quotation.findFirst.mockResolvedValue({
      status: "SENT",
      sentAt: new Date("2026-09-01T00:00:00.000Z"),
      clientId: "cl-1",
      client: {
        name: "Ada",
        companyName: null,
        email: "ada@example.com",
        phone: null,
        mobile: null,
        emailChaserOptOut: false,
        smsChaserOptOut: false,
      },
    });

    await sweepReminders("biz-1");

    expect(dbMock.reminderSchedule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          businessId: "biz-1",
          quotationId: "q-1",
          status: "ACTIVE",
          intervalDays: 3,
        }),
      }),
    );
  });
});

describe("scheduleFollowUpsForQuotation", () => {
  it("is idempotent when an active schedule already exists", async () => {
    const existing = { id: "rs-existing" };
    dbMock.reminderSchedule.findFirst.mockResolvedValue(existing as never);

    const result = await scheduleFollowUpsForQuotation("biz-1", "q-1");

    expect(result).toBe(existing);
    expect(dbMock.reminderSchedule.create).not.toHaveBeenCalled();
  });

  it("skips quotes that are not SENT", async () => {
    dbMock.reminderSchedule.findFirst.mockResolvedValue(null);
    dbMock.quotation.findFirst.mockResolvedValue({
      status: "DRAFT",
      sentAt: null,
      clientId: "cl-1",
      client: null,
    });

    expect(await scheduleFollowUpsForQuotation("biz-1", "q-1")).toBeNull();
    expect(dbMock.reminderSchedule.create).not.toHaveBeenCalled();
  });

  it("skips when no configured channel can reach the client", async () => {
    setConfig(JSON.stringify({ channel: "email" }));
    dbMock.reminderSchedule.findFirst.mockResolvedValue(null);
    dbMock.quotation.findFirst.mockResolvedValue({
      status: "SENT",
      sentAt: new Date(),
      clientId: "cl-1",
      client: {
        name: "Ada",
        companyName: null,
        email: null,
        phone: "07700900123",
        mobile: null,
        emailChaserOptOut: false,
        smsChaserOptOut: false,
      },
    });

    expect(await scheduleFollowUpsForQuotation("biz-1", "q-1")).toBeNull();
    expect(dbMock.reminderSchedule.create).not.toHaveBeenCalled();
  });
});
