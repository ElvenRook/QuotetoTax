import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { sendInvoiceEmail, sendPreDueReminder, sendQuoteFollowUp } from "@/server/email";
import { sendPaymentReminderSms, sendQuoteFollowUpSms } from "@/server/sms-senders";
import { getTransportForBusiness } from "@/server/sms-transport";
import { createShareLink } from "@/server/shares-core";
import { getInvoiceForOwner } from "@/server/invoices";
import { writeAudit } from "@/server/audit";
import {
  parseReminderConfig,
  channelSendsEmail,
  channelSendsSms,
  type ReminderConfig,
  DEFAULT_REMINDER_CONFIG,
} from "@/lib/reminder-config";

export { parseReminderConfig, type ReminderConfig, DEFAULT_REMINDER_CONFIG };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ReminderDto {
  id: string;
  invoiceId: string | null;
  quotationId: string | null;
  status: string;
  intervalDays: number;
  maxReminders: number;
  sentCount: number;
  nextSendAt: string;
  lastSentAt: string | null;
  createdAt: string;
}

/** Contact fields shared by Client selects in the sweep. */
const CLIENT_CONTACT_SELECT = {
  name: true,
  companyName: true,
  email: true,
  phone: true,
  mobile: true,
  emailChaserOptOut: true,
  smsChaserOptOut: true,
} as const;

interface ClientContact {
  name?: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  emailChaserOptOut?: boolean;
  smsChaserOptOut?: boolean;
}

/**
 * Which delivery channels are usable for this client under the business's
 * configured channel, before transport checks. SMS additionally needs a
 * configured transport (checked once per sweep and passed in).
 */
function eligibleChannels(
  config: ReminderConfig,
  client: ClientContact | null | undefined,
  smsTransportOk: boolean,
): { emailOk: boolean; smsOk: boolean; phone: string | null } {
  const emailOk =
    channelSendsEmail(config.channel) && !!client?.email && !client.emailChaserOptOut;
  const phone = client?.mobile?.trim() || client?.phone?.trim() || null;
  const smsOk =
    channelSendsSms(config.channel) && smsTransportOk && !!phone && !client?.smsChaserOptOut;
  return { emailOk, smsOk, phone };
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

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

  const config = await getReminderConfig(businessId);

  // Channel eligibility — only schedule if at least one configured channel
  // can reach this client (transport is validated again at sweep time).
  if (invoice.clientId) {
    const client = await db.client.findFirst({
      where: { id: invoice.clientId, businessId },
      select: CLIENT_CONTACT_SELECT,
    });
    const { emailOk, smsOk } = eligibleChannels(config, client, true);
    if (!emailOk && !smsOk) return null;
  }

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

/**
 * Create a follow-up schedule for a SENT quotation (first follow-up fires
 * `quoteIntervalDays[0]` days after sentAt). Idempotent; skips quotes that
 * are not SENT or that no configured channel can reach.
 */
export async function scheduleFollowUpsForQuotation(businessId: string, quotationId: string) {
  const existing = await db.reminderSchedule.findFirst({
    where: { quotationId, businessId, status: "ACTIVE" },
  });
  if (existing) return existing;

  const quote = await db.quotation.findFirst({
    where: { id: quotationId, businessId },
    select: {
      status: true,
      sentAt: true,
      clientId: true,
      client: { select: CLIENT_CONTACT_SELECT },
    },
  });
  if (!quote || quote.status !== "SENT" || !quote.sentAt) return null;

  const config = await getReminderConfig(businessId);
  const { emailOk, smsOk } = eligibleChannels(config, quote.client, true);
  if (!emailOk && !smsOk) return null;

  const firstInterval = config.quoteIntervalDays[0] ?? 3;
  const nextSendAt = new Date(quote.sentAt);
  nextSendAt.setDate(nextSendAt.getDate() + firstInterval);

  return db.reminderSchedule.create({
    data: {
      businessId,
      quotationId,
      status: "ACTIVE",
      intervalDays: firstInterval,
      maxReminders: config.maxReminders,
      sentCount: 0,
      nextSendAt,
    },
  });
}

/**
 * Cancel all active follow-up schedules for a quotation.
 * Called when the quote leaves SENT (accepted/declined/expired/archived).
 */
export async function cancelFollowUpsForQuotation(quotationId: string) {
  await db.reminderSchedule.updateMany({
    where: { quotationId, status: "ACTIVE" },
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

  const config = await getReminderConfig(businessId);

  // Channel eligibility (see scheduleRemindersForInvoice)
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { clientId: true },
  });
  if (invoice?.clientId) {
    const client = await db.client.findFirst({
      where: { id: invoice.clientId, businessId },
      select: CLIENT_CONTACT_SELECT,
    });
    const { emailOk, smsOk } = eligibleChannels(config, client, true);
    if (!emailOk && !smsOk) return null;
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
 * likewise for SENT quotations, then send any due reminders (pre-due, overdue
 * chasers and quote follow-ups) on every channel the business has enabled
 * that the client is eligible for.
 * Called from sweepOverdue or a cron-like trigger.
 */
export async function sweepReminders(businessId: string): Promise<{ remindersSent: number }> {
  const now = new Date();
  let remindersSent = 0;
  const config = await getReminderConfig(businessId);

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

  // 2. Ensure SENT quotations have follow-up schedules (covers quotes sent
  //    before this feature existed as well as the setQuoteStatus hook)
  const sentQuotes = await db.quotation.findMany({
    where: { businessId, status: "SENT", sentAt: { not: null } },
    select: { id: true },
  });
  for (const q of sentQuotes) {
    await scheduleFollowUpsForQuotation(businessId, q.id);
  }

  // 3. SMS transport availability — checked once per sweep, not per message
  const smsTransportOk = channelSendsSms(config.channel)
    ? !!(await getTransportForBusiness(businessId))
    : false;

  // Owner (for the email chasers) — fetched once
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { ownerId: true },
  });

  // 4. Send due reminders (pre-due, overdue chasers, quote follow-ups)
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
          client: { select: CLIENT_CONTACT_SELECT },
        },
      },
      quotation: {
        select: {
          id: true,
          quoteNumber: true,
          status: true,
          sentAt: true,
          grandTotalPence: true,
          client: { select: CLIENT_CONTACT_SELECT },
        },
      },
    },
  });

  for (const schedule of dueSchedules) {
    const isPreDue = schedule.intervalDays < 0;

    try {
      // ---------------------------------------------------------------------
      // Quote follow-up path
      // ---------------------------------------------------------------------
      if (schedule.quotationId) {
        const quote = schedule.quotation;
        if (!quote || quote.status !== "SENT") {
          await db.reminderSchedule.update({
            where: { id: schedule.id },
            data: { status: "CANCELLED" },
          });
          continue;
        }

        const { emailOk, smsOk, phone } = eligibleChannels(config, quote.client, smsTransportOk);
        if (!emailOk && !smsOk) {
          await db.reminderSchedule.update({
            where: { id: schedule.id },
            data: { status: "CANCELLED" },
          });
          continue;
        }

        let delivered = false;
        if (emailOk && business) {
          await sendQuoteFollowUp(business.ownerId, businessId, quote.id);
          delivered = true;
        }
        if (smsOk && phone) {
          const share = await createShareLink(businessId, { quotationId: quote.id });
          const sent = await sendQuoteFollowUpSms(
            businessId,
            quote.id,
            phone,
            quote.quoteNumber,
            Number(quote.grandTotalPence ?? 0),
            share.url,
          );
          if (sent) delivered = true;
        }
        if (!delivered) continue; // transient SMS failure — retry next sweep

        const newSentCount = schedule.sentCount + 1;
        const nextIntervalIndex = newSentCount;
        if (newSentCount >= schedule.maxReminders || nextIntervalIndex >= config.quoteIntervalDays.length) {
          await db.reminderSchedule.update({
            where: { id: schedule.id },
            data: { status: "COMPLETED", sentCount: newSentCount, lastSentAt: now },
          });
        } else {
          const nextInterval = config.quoteIntervalDays[nextIntervalIndex];
          const nextSendAt = new Date(quote.sentAt ?? now);
          nextSendAt.setDate(nextSendAt.getDate() + nextInterval);
          await db.reminderSchedule.update({
            where: { id: schedule.id },
            data: { sentCount: newSentCount, lastSentAt: now, intervalDays: nextInterval, nextSendAt },
          });
        }

        await writeAudit({
          action: "reminder.sent",
          businessId,
          quotationId: quote.id,
          metadata: { reminderId: schedule.id, sentCount: newSentCount, channel: config.channel },
        });
        remindersSent++;
        continue;
      }

      // ---------------------------------------------------------------------
      // Invoice path (pre-due or overdue chaser)
      // ---------------------------------------------------------------------
      const invoice = schedule.invoice;
      if (!invoice || !schedule.invoiceId) continue; // cascade should prevent this

      const { emailOk, smsOk, phone } = eligibleChannels(config, invoice.client, smsTransportOk);
      if (!emailOk && !smsOk) {
        await db.reminderSchedule.update({
          where: { id: schedule.id },
          data: { status: "CANCELLED" },
        });
        continue;
      }

      let delivered = false;
      if (isPreDue) {
        if (emailOk) {
          await sendPreDueReminder(businessId, {
            invoiceNumber: invoice.invoiceNumber,
            grandTotalPence: Number(invoice.grandTotalPence),
            dueAt: invoice.dueAt,
            client: invoice.client,
          });
          delivered = true;
        }
        if (smsOk && phone) {
          const share = await createShareLink(businessId, { invoiceId: invoice.id });
          const sent = await sendPaymentReminderSms(
            businessId,
            invoice.id,
            phone,
            invoice.invoiceNumber,
            Number(invoice.grandTotalPence ?? 0),
            share.url,
          );
          if (sent) delivered = true;
        }
        if (!delivered) continue;

        // Pre-due reminders are always single-shot
        await db.reminderSchedule.update({
          where: { id: schedule.id },
          data: { status: "COMPLETED", sentCount: 1, lastSentAt: now },
        });

        await writeAudit({
          action: "reminder.sent",
          businessId,
          invoiceId: invoice.id,
          metadata: { reminderId: schedule.id, isPreDue: true, sentCount: 1, channel: config.channel },
        });
        remindersSent++;
        continue;
      }

      // Overdue chaser
      if (emailOk && business) {
        await sendInvoiceEmail(business.ownerId, businessId, invoice.id, { isChaser: true });
        delivered = true;
      }
      if (smsOk && phone) {
        const share = await createShareLink(businessId, { invoiceId: invoice.id });
        const sent = await sendPaymentReminderSms(
          businessId,
          invoice.id,
          phone,
          invoice.invoiceNumber,
          Number(invoice.grandTotalPence ?? 0),
          share.url,
        );
        if (sent) delivered = true;
      }
      if (!delivered) continue;

      const newSentCount = schedule.sentCount + 1;
      const nextIntervalIndex = newSentCount;

      if (newSentCount >= schedule.maxReminders || nextIntervalIndex >= config.intervalDays.length) {
        await db.reminderSchedule.update({
          where: { id: schedule.id },
          data: { status: "COMPLETED", sentCount: newSentCount, lastSentAt: now },
        });
      } else {
        const nextInterval = config.intervalDays[nextIntervalIndex];
        const nextSendAt = new Date(invoice.dueAt!);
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

      await writeAudit({
        action: "reminder.sent",
        businessId,
        invoiceId: invoice.id,
        metadata: { reminderId: schedule.id, isPreDue: false, sentCount: newSentCount, channel: config.channel },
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

/** Follow-up schedule history for a quotation. */
export async function getQuoteFollowUpStatus(quotationId: string, businessId: string): Promise<ReminderDto[]> {
  const schedules = await db.reminderSchedule.findMany({
    where: { quotationId, businessId },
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
      invoiceId: { not: null },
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
  return schedules.flatMap((s) =>
    s.invoice
      ? [
          {
            ...serializeReminder(s),
            invoiceNumber: s.invoice.invoiceNumber,
            invoiceTitle: s.invoice.title,
            grandTotalPence: Number(s.invoice.grandTotalPence ?? 0),
            dueAt: s.invoice.dueAt?.toISOString() ?? null,
            clientName: s.invoice.client?.name ?? null,
            isOverdue: s.invoice.dueAt ? s.invoice.dueAt < now : false,
          },
        ]
      : [],
  );
}

// ---------------------------------------------------------------------------
// Manual trigger
// ---------------------------------------------------------------------------

/**
 * Manually send a chaser email for an invoice.
 * Creates a one-off email (not tied to a schedule).
 */
export async function manuallyTriggerChaser(ownerId: string, businessId: string, invoiceId: string) {
  const invoice = await getInvoiceForOwner(ownerId, businessId, invoiceId);
  if (invoice.status !== "OVERDUE" && invoice.status !== "SENT" && invoice.status !== "PARTIAL") {
    throw new ApiError("Can only send chasers for outstanding invoices.", 409);
  }

  const result = await sendInvoiceEmail(ownerId, businessId, invoiceId, { isChaser: true });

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
  invoiceId: string | null;
  quotationId: string | null;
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
    quotationId: s.quotationId,
    status: s.status,
    intervalDays: s.intervalDays,
    maxReminders: s.maxReminders,
    sentCount: s.sentCount,
    nextSendAt: s.nextSendAt.toISOString(),
    lastSentAt: s.lastSentAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}
