import "server-only";

import cron, { type ScheduledTask } from "node-cron";
import { sweepAllBusinesses } from "@/server/scheduler";
import { log } from "@/lib/log";

/**
 * Local scheduler for Electron / standalone deployments.
 *
 * Runs the invoice overdue + reminder sweep on a daily schedule while
 * the app is open. Does nothing when the app is closed — that's by design;
 * reminders only fire when the machine is running.
 *
 * Usage (in Electron main process):
 *   import { startScheduler, stopScheduler } from "@/server/local-scheduler";
 *   startScheduler();
 *   // on app quit:
 *   stopScheduler();
 *
 * Usage (standalone Node script):
 *   import "@/server/local-scheduler";
 *   // keeps process alive via cron
 */

let scheduledTask: ScheduledTask | null = null;

/**
 * Start the local scheduler. Runs daily at 08:00 (local time).
 * Safe to call multiple times — stops any existing schedule first.
 */
export function startScheduler(schedule = "0 8 * * *"): void {
  stopScheduler();

  if (!cron.validate(schedule)) {
    log("error", "scheduler.invalid_schedule", { schedule });
    return;
  }

  scheduledTask = cron.schedule(schedule, async () => {
    log("info", "scheduler.local_sweep_start", { schedule });
    try {
      const result = await sweepAllBusinesses();
      log("info", "scheduler.local_sweep_complete", result);
    } catch (err) {
      log("error", "scheduler.local_sweep_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  log("info", "scheduler.started", { schedule });
}

/**
 * Stop the local scheduler. Called on app quit or hot-reload cleanup.
 */
export function stopScheduler(): void {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}

/**
 * Run the sweep once immediately (useful for startup or manual trigger).
 */
export async function runSweepNow(): Promise<void> {
  log("info", "scheduler.manual_sweep_start", {});
  try {
    const result = await sweepAllBusinesses();
    log("info", "scheduler.manual_sweep_complete", result);
  } catch (err) {
    log("error", "scheduler.manual_sweep_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
