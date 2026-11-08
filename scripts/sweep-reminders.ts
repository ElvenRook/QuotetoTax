/**
 * Run the invoice overdue sweep once.
 *
 * Usage:
 *   npx tsx scripts/sweep-reminders.ts
 *
 * Called automatically after `npm run db:seed`. Also available standalone.
 *
 * This script marks overdue invoices and schedules reminder follow-ups.
 * It does NOT send emails — use the cron endpoint for that.
 */
import "dotenv/config";
import { sweepOverdueAll } from "../src/server/sweep-logic";

async function main() {
  console.log("Running invoice overdue sweep...");
  const result = await sweepOverdueAll();
  console.log(
    `Sweep complete: ${result.businesses} businesses, ` +
      `${result.overdueMarked} overdue marked.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Sweep failed:", err);
    process.exit(1);
  });
