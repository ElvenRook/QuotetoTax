import "server-only";

import { db } from "@/server/db";
import { sweepOverdue } from "@/server/invoices";
import { sweepReminders } from "@/server/reminders";
import { log } from "@/lib/log";

/**
 * Sweep all non-deleted businesses: mark overdue invoices and send due
 * reminder emails. Called by the cron endpoint and the local scheduler.
 *
 * Both sweepOverdue and sweepReminders are idempotent — safe to run
 * multiple times without side effects.
 */
export async function sweepAllBusinesses(): Promise<{
  businesses: number;
  overdueMarked: number;
  remindersSent: number;
}> {
  const businesses = await db.business.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
  });

  let totalOverdue = 0;
  let totalReminders = 0;

  for (const biz of businesses) {
    try {
      // sweepOverdue marks SENT/PARTIAL invoices as OVERDUE when due date passes
      const { overdueCount } = await sweepOverdue(biz.id);
      totalOverdue += overdueCount;

      // sweepReminders sends due chaser emails for overdue invoices
      const { remindersSent } = await sweepReminders(biz.id);
      totalReminders += remindersSent;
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
  });

  return {
    businesses: businesses.length,
    overdueMarked: totalOverdue,
    remindersSent: totalReminders,
  };
}
