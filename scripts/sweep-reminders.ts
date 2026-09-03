/**
 * Run the invoice overdue + reminder sweep once.
 *
 * Usage:
 *   npx tsx scripts/sweep-reminders.ts
 *
 * Called automatically after `npm run db:seed`. Also available standalone.
 */
import { sweepAllBusinesses } from "../src/server/scheduler";

async function main() {
  console.log("Running invoice + reminder sweep...");
  const result = await sweepAllBusinesses();
  console.log(
    `Sweep complete: ${result.businesses} businesses, ` +
      `${result.overdueMarked} overdue marked, ${result.remindersSent} reminder batches sent.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Sweep failed:", err);
    process.exit(1);
  });
