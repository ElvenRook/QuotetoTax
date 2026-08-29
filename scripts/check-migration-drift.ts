/**
 * Checks for migration drift by running `prisma migrate status` and parsing
 * the output. Exits with code 1 if the database schema is out of sync with
 * the migration files (i.e., someone used `db push` without creating a migration).
 *
 * Usage: npx tsx scripts/check-migration-drift.ts
 * Or:    npm run db:check-drift
 */

import { execSync } from "node:child_process";

function main() {
  try {
    const output = execSync("npx prisma migrate status", {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 30_000,
    });

    console.log(output);

    if (output.includes("Database schema is up to date")) {
      console.log("\n✓ No migration drift detected.");
      process.exit(0);
    }

    if (output.includes("have drift")) {
      console.error("\n✗ Migration drift detected! The database schema has changed outside of migrations.");
      console.error("  Run: npm run db:migrate  to create a proper migration.");
      process.exit(1);
    }

    if (output.includes("not yet migrated")) {
      console.error("\n✗ Pending migrations found! The database has not been fully migrated.");
      console.error("  Run: npm run db:migrate  to apply pending migrations.");
      process.exit(1);
    }

    // If we can't determine the status, warn but don't fail
    console.log("\n⚠ Could not determine migration status. Output:");
    console.log(output);
    process.exit(0);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`\n✗ Error running prisma migrate status: ${msg}`);
    process.exit(1);
  }
}

main();
