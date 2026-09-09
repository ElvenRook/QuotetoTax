/**
 * Script-safe sweep logic — no `server-only` import so it can run via `tsx`.
 *
 * Used by:
 *   - `scripts/sweep-reminders.ts` (standalone script, npm run db:sweep)
 *   - `src/server/scheduler.ts` (cron + local scheduler, re-exports)
 *
 * Both sweepOverdue and sweepReminders are idempotent — safe to run
 * multiple times without side effects.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const SWEEP_OVERDUE_MIN_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const lastSweepOverdue = new Map<string, number>();

/** Lazily mark overdue — SENT/PARTIAL invoices whose due date has fully passed. */
export async function sweepOverdue(businessId: string): Promise<{ overdueCount: number }> {
  const now = Date.now();
  const last = lastSweepOverdue.get(businessId) ?? 0;
  if (now - last < SWEEP_OVERDUE_MIN_INTERVAL_MS) return { overdueCount: 0 };
  lastSweepOverdue.set(businessId, now);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const result = await db.invoice.updateMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: ["SENT", "PARTIAL"] },
      dueAt: { lt: startOfToday },
    },
    data: { status: "OVERDUE" },
  });

  // Auto-schedule reminders for newly overdue invoices
  if (result.count > 0) {
    const overdueInvoices = await db.invoice.findMany({
      where: {
        businessId,
        type: "INVOICE",
        status: "OVERDUE",
        dueAt: { not: null },
      },
      select: { id: true },
    });
    for (const inv of overdueInvoices) {
      await scheduleRemindersForInvoice(businessId, inv.id);
    }
  }

  return { overdueCount: result.count };
}

async function scheduleRemindersForInvoice(businessId: string, invoiceId: string) {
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

  if (invoice.clientId) {
    const client = await db.client.findFirst({
      where: { id: invoice.clientId, businessId },
      select: { emailChaserOptOut: true },
    });
    if (client?.emailChaserOptOut) return null;
  }

  const settings = await db.businessSettings.findFirst({
    where: { businessId },
    select: { reminderConfigJson: true },
  });
  const config = parseReminderConfig(settings?.reminderConfigJson);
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

// ---------------------------------------------------------------------------
// Reminder config
// ---------------------------------------------------------------------------

interface ReminderConfig {
  intervalDays: number[];
  maxReminders: number;
}

const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  intervalDays: [7, 14, 21],
  maxReminders: 3,
};

function parseReminderConfig(json: string | null | undefined): ReminderConfig {
  if (!json) return DEFAULT_REMINDER_CONFIG;
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed.intervalDays) && parsed.intervalDays.length > 0) {
      return {
        intervalDays: parsed.intervalDays.map(Number),
        maxReminders: typeof parsed.maxReminders === "number" ? parsed.maxReminders : 3,
      };
    }
  } catch {
    // fall through
  }
  return DEFAULT_REMINDER_CONFIG;
}

// ---------------------------------------------------------------------------
// Sweep all businesses
// ---------------------------------------------------------------------------

/**
 * Sweep all non-deleted businesses: mark overdue invoices and schedule
 * reminder follow-ups. Does NOT send emails (that requires the full
 * server-only module chain). Called by the standalone sweep script.
 *
 * To send emails, use the cron endpoint or `scheduler.ts` which imports
 * the full `sweepReminders` from `reminders.ts`.
 */
export async function sweepOverdueAll(): Promise<{
  businesses: number;
  overdueMarked: number;
}> {
  const businesses = await db.business.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
  });

  let totalOverdue = 0;

  for (const biz of businesses) {
    try {
      const { overdueCount } = await sweepOverdue(biz.id);
      totalOverdue += overdueCount;
    } catch {
      // silently skip — will retry on next sweep
    }
  }

  return {
    businesses: businesses.length,
    overdueMarked: totalOverdue,
  };
}
