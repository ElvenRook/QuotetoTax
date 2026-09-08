import "server-only";

import { requireBusinessId } from "@/server/business-id";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { sendInvoiceEmail, sendPreDueReminder } from "@/server/email";
import { getInvoiceForOwner } from "@/server/invoices";
import { writeAudit } from "@/server/audit";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ReminderConfig {
  intervalDays: number[];
  maxReminders: number;
}

const DEFAULT_CONFIG: ReminderConfig = {
  intervalDays: [7, 14, 21],
  maxReminders: 3,
};

export interface ReminderDto {
  id: string;
  invoiceId: string;
  status: string;
  intervalDays: number;
  maxReminders: number;
  sentCount: number;
  nextSendAt: string;
  lastSentAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

export function parseReminderConfig(json: string | null | undefined): ReminderConfig {
  if (!json) return DEFAULT_CONFIG;
  try {
    const parsed = JSON.parse(json) as Partial<ReminderConfig>;
    const intervalDays = Array.isArray(parsed.intervalDays)
      ? parsed.intervalDays.filter((d): d is number => typeof d === "number" && d > 0)
      : DEFAULT_CONFIG.intervalDays;
    const maxReminders =
      typeof parsed.maxReminders === "number" && parsed.maxReminders > 0
        ? Math.min(parsed.maxReminders, 10)
        : DEFAULT_CONFIG.maxReminders;
    return { intervalDays: intervalDays.length > 0 ? intervalDays : DEFAULT_CONFIG.intervalDays, maxReminders };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export async function getReminderConfig(businessId: string): Promise<ReminderConfig> {
  const settings = await db.businessSettings.findFirst({
    where: { businessId },
    select: { reminderConfigJson: true },
  });
  return parseReminderConfig(settings?.reminderConfigJson);
}

// ---------------------------------------------------------------------------
// Schedule / cancel
// ---------------------------------------------------------------------------

/**
 * Create a reminder schedule for an overdue invoice.
 * Called when an invoice transitions to OVERDUE (via sweepOverdue or manually).
 * Idempotent — skips if an ACTIVE schedule already exists for this invoice.
 */
export async function scheduleRemindersForInvoice(businessId: string, invoiceId: string) {
  const existing = await db.reminderSchedule.findFirst({
    where: { invoiceId, businessId, status: "ACTIVE" },
  });
  if (existing) return existing;

  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { dueAt: true, clientId: true, status: true },
  });
  if (!invoice || !invoice.dueAt) return null;
  if (invoice.status !== "OVERDUE") return null;

  // Check PECR opt-out — don't schedule if client opted out
  if (invoice.clientId) {
    const client = await db.client.findFirst({
      where: { id: invoice.clientId, businessId },
      select: { emailChaserOptOut: true },
    });
    if (client?.emailChaserOptOut) return null;
  }

  const config = await getReminderConfig(businessId);
  const firstInterval = config.intervalDays[0] ?? 7;

  const nextSendAt = new Date(invoice.dueAt);
  nextSendAt.setDate(nextSendAt.getDate() + firstInterval);

  return db.reminderSchedule.create({
    data: {
      businessId,
      invoiceId,
      status: "ACTIVE",
      intervalDays: firstInterval,
      maxReminders: config.maxReminders,
      sentCount: 0,
      nextSendAt,
    },
  });
}

/**
 * Cancel all active reminder schedules for an invoice.
 * Called when a payment is recorded (invoice paid/partial).
 */
export async function cancelRemindersForInvoice(invoiceId: string) {
  await db.reminderSchedule.updateMany({
    where: { invoiceId, status: "ACTIVE" },
    data: { status: "CANCELLED" },
  });
}

const PRE_DUE_DAYS_BEFORE = 3;

/**
 * Schedule a pre-due reminder for an invoice (fires 3 days before due date).
 * Called when an invoice transitions to SENT.
 * Idempotent — skips if a pre-due schedule already exists.
 * Uses a negative intervalDays value (-3) to distinguish from overdue chasers.
 */
export async function schedulePreDueReminder(businessId: string, invoiceId: string, dueAt: Date) {
  // Check if a pre-due schedule already exists
  const existing = await db.reminderSchedule.findFirst({
    where: { invoiceId, businessId, status: "ACTIVE", intervalDays: { lt: 0 } },
  });
  if (existing) return existing;

  // Check PECR opt-out
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { clientId: true },
  });
  if (invoice?.clientId) {
    const client = await db.client.findFirst({
      where: { id: invoice.clientId, businessId },
      select: { emailChaserOptOut: true },
    });
    if (client?.emailChaserOptOut) return null;
  }

  const nextSendAt = new Date(dueAt);
  nextSendAt.setDate(nextSendAt.getDate() - PRE_DUE_DAYS_BEFORE);

  // If the send date is already in the past, skip scheduling
  if (nextSendAt <= new Date()) return null;

  return db.reminderSchedule.create({
    data: {
      businessId,
      invoiceId,
      status: "ACTIVE",
      intervalDays: -PRE_DUE_DAYS_BEFORE, // negative = pre-due sentinel
      maxReminders: 1,
      sentCount: 0,
      nextSendAt,
    },
  });
}

/**
 * Cancel a specific reminder schedule.
 */
export async function cancelReminder(reminderId: string, businessId: string) {
  const schedule = await db.reminderSchedule.findFirst({
    where: { id: reminderId, businessId },
  });
  if (!schedule) throw new ApiError("Reminder not found", 404);
  if (schedule.status !== "ACTIVE") throw new ApiError("Reminder is not active", 409);

  return db.reminderSchedule.update({
    where: { id: reminderId },
    data: { status: "CANCELLED" },
  });
}

// ---------------------------------------------------------------------------
// Sweep — send due reminders
// ---------------------------------------------------------------------------

/**
 * Lazy sweep: find overdue invoices without active schedules and create them,
 * then send any due reminders (both pre-due and overdue chasers).
 * Called from sweepOverdue or a cron-like trigger.
 */
export async function sweepReminders(businessId: string): Promise<{ remindersSent: number }> {
  const now = new Date();
  let remindersSent = 0;

  // 1. Ensure overdue invoices have active schedules
  const overdueInvoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: "OVERDUE",
      dueAt: { not: null },
    },
    select: { id: true, dueAt: true },
  });

  for (const inv of overdueInvoices) {
    await scheduleRemindersForInvoice(businessId, inv.id);
  }

  // 2. Send due reminders (both pre-due and overdue chasers)
  const dueSchedules = await db.reminderSchedule.findMany({
    where: {
      businessId,
      status: "ACTIVE",
      nextSendAt: { lte: now },
    },
    include: {
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          clientId: true,
          dueAt: true,
          grandTotalPence: true,
          status: true,
          client: { select: { name: true, companyName: true, email: true } },
        },
      },
    },
  });

  for (const schedule of dueSchedules) {
    const isPreDue = schedule.intervalDays < 0;

    try {
      if (isPreDue) {
        // Pre-due reminder: send to client directly
        await sendPreDueReminder(businessId, {
          invoiceNumber: schedule.invoice.invoiceNumber,
          grandTotalPence: Number(schedule.invoice.grandTotalPence),
          dueAt: schedule.invoice.dueAt,
          client: schedule.invoice.client,
        });

        // Pre-due reminders are always single-shot
        await db.reminderSchedule.update({
          where: { id: schedule.id },
          data: {
            status: "COMPLETED",
            sentCount: 1,
            lastSentAt: now,
          },
        });
      } else {
        // Overdue chaser: send via the owner's email
        const business = await db.business.findFirst({
          where: { id: businessId },
          select: { ownerId: true },
        });
        if (!business) continue;

        await sendInvoiceEmail(business.ownerId, schedule.invoiceId, { isChaser: true });

        const config = await getReminderConfig(businessId);
        const newSentCount = schedule.sentCount + 1;
        const nextIntervalIndex = newSentCount;

        if (newSentCount >= schedule.maxReminders || nextIntervalIndex >= config.intervalDays.length) {
          await db.reminderSchedule.update({
            where: { id: schedule.id },
            data: {
              status: "COMPLETED",
              sentCount: newSentCount,
              lastSentAt: now,
            },
          });
        } else {
          const nextInterval = config.intervalDays[nextIntervalIndex];
          const nextSendAt = new Date(schedule.invoice.dueAt!);
          nextSendAt.setDate(nextSendAt.getDate() + nextInterval);

          await db.reminderSchedule.update({
            where: { id: schedule.id },
            data: {
              sentCount: newSentCount,
              lastSentAt: now,
              intervalDays: nextInterval,
              nextSendAt,
            },
          });
        }
      }

      await writeAudit({
        action: "reminder.sent",
        businessId,
        invoiceId: schedule.invoiceId,
        metadata: { reminderId: schedule.id, isPreDue, sentCount: schedule.sentCount + 1 },
      });
      remindersSent++;
    } catch {
      // If sending fails, leave schedule as-is — will retry on next sweep
    }
  }

  return { remindersSent };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getReminderStatus(invoiceId: string, businessId: string): Promise<ReminderDto[]> {
  const schedules = await db.reminderSchedule.findMany({
    where: { invoiceId, businessId },
    orderBy: { createdAt: "asc" },
  });
  return schedules.map(serializeReminder);
}

export async function getUpcomingReminders(businessId: string): Promise<ReminderDto[]> {
  const now = new Date();
  const schedules = await db.reminderSchedule.findMany({
    where: {
      businessId,
      status: "ACTIVE",
      nextSendAt: { gte: now },
    },
    include: {
      invoice: {
        select: { invoiceNumber: true, grandTotalPence: true, clientId: true },
      },
    },
    orderBy: { nextSendAt: "asc" },
    take: 10,
  });
  return schedules.map(serializeReminder);
}

export async function getOverdueWithReminders(businessId: string) {
  const now = new Date();
  const schedules = await db.reminderSchedule.findMany({
    where: {
      businessId,
      status: "ACTIVE",
    },
    include: {
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          title: true,
          grandTotalPence: true,
          dueAt: true,
          status: true,
          client: { select: { name: true } },
        },
      },
    },
    orderBy: { nextSendAt: "asc" },
    take: 10,
  });
  return schedules.map((s) => ({
    ...serializeReminder(s),
    invoiceNumber: s.invoice.invoiceNumber,
    invoiceTitle: s.invoice.title,
    grandTotalPence: Number(s.invoice.grandTotalPence ?? 0),
    dueAt: s.invoice.dueAt?.toISOString() ?? null,
    clientName: s.invoice.client?.name ?? null,
    isOverdue: s.invoice.dueAt ? s.invoice.dueAt < now : false,
  }));
}

// ---------------------------------------------------------------------------
// Manual trigger
// ---------------------------------------------------------------------------

/**
 * Manually send a chaser email for an invoice.
 * Creates a one-off email (not tied to a schedule).
 */
export async function manuallyTriggerChaser(ownerId: string, invoiceId: string) {
  const invoice = await getInvoiceForOwner(ownerId, invoiceId);
  if (invoice.status !== "OVERDUE" && invoice.status !== "SENT" && invoice.status !== "PARTIAL") {
    throw new ApiError("Can only send chasers for outstanding invoices.", 409);
  }

  const result = await sendInvoiceEmail(ownerId, invoiceId, { isChaser: true });

  const businessId = await requireBusinessId(ownerId);
  await writeAudit({
    action: "reminder.manual_chaser",
    businessId,
    invoiceId,
    metadata: { emailRecordId: result.record.id },
  });

  return result;
}

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

function serializeReminder(s: {
  id: string;
  invoiceId: string;
  status: string;
  intervalDays: number;
  maxReminders: number;
  sentCount: number;
  nextSendAt: Date;
  lastSentAt: Date | null;
  createdAt: Date;
}): ReminderDto {
  return {
    id: s.id,
    invoiceId: s.invoiceId,
    status: s.status,
    intervalDays: s.intervalDays,
    maxReminders: s.maxReminders,
    sentCount: s.sentCount,
    nextSendAt: s.nextSendAt.toISOString(),
    lastSentAt: s.lastSentAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}
