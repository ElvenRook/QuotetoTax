import "server-only";

import { db } from "@/server/db";
import { sweepOverdue } from "@/server/invoices";
import { sweepReminders } from "@/server/reminders";
import { sweepAppointmentSms } from "@/server/appointment-sms";
import { autoMatchBusiness } from "@/server/bank-auto-match";
import { log } from "@/lib/log";

/**
 * Sweep all non-deleted businesses: mark overdue invoices and send due
 * reminder emails/SMS, plus day-before/morning-of appointment texts, and
 * background bank auto-match (opt-in — no-ops unless both the global env
 * flag and the per-business toggle are on).
 * Called by the cron endpoint and the local scheduler.
 *
 * All sweeps are idempotent — safe to run multiple times without side effects.
 */
export async function sweepAllBusinesses(): Promise<{
  businesses: number;
  overdueMarked: number;
  remindersSent: number;
  appointmentSmsSent: number;
  autoMatched: number;
}> {
  const businesses = await db.business.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
  });

  let totalOverdue = 0;
  let totalReminders = 0;
  let totalAppointmentSms = 0;
  let totalAutoMatched = 0;

  for (const biz of businesses) {
    try {
      // sweepOverdue marks SENT/PARTIAL invoices as OVERDUE when due date passes
      const { overdueCount } = await sweepOverdue(biz.id);
      totalOverdue += overdueCount;

      // sweepReminders sends due chaser emails/SMS for overdue invoices and
      // follow-ups for sent quotations
      const { remindersSent } = await sweepReminders(biz.id);
      totalReminders += remindersSent;

      // appointment texts (no-op unless the business opted in)
      const { sent } = await sweepAppointmentSms(biz.id);
      totalAppointmentSms += sent;

      // background bank auto-match (no-op unless env flag + business toggle)
      const { matched } = await autoMatchBusiness(biz.id);
      totalAutoMatched += matched;
    } catch (err) {
      log("warn", "scheduler.sweep_failed", {
        businessId: biz.id,
        businessName: biz.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  log("info", "scheduler.sweep_complete", {
    businesses: businesses.length,
    overdueMarked: totalOverdue,
    remindersSent: totalReminders,
    appointmentSmsSent: totalAppointmentSms,
    autoMatched: totalAutoMatched,
  });

  return {
    businesses: businesses.length,
    overdueMarked: totalOverdue,
    remindersSent: totalReminders,
    appointmentSmsSent: totalAppointmentSms,
    autoMatched: totalAutoMatched,
  };
}
