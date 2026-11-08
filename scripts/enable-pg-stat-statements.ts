/**
 * One-time setup: enable pg_stat_statements so query-hotspot checks work
 * (`neon inspect db outliers` / `calls`, or the SQL directly against
 * pg_stat_statements). Idempotent — safe to re-run.
 *
 * Uses the DIRECT (non-pooled) URL: CREATE EXTENSION is session DDL and
 * must never run through PgBouncer. Stats reset whenever the compute
 * restarts (including Neon scale-to-zero), so re-run the measurement
 * window after a suspend if the numbers look suspiciously empty.
 */
import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

async function main() {
  process.env.DATABASE_URL = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
  const db = createPrismaClient();
  try {
    await db.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
    const rows = await db.$queryRaw<{ name: string }[]>`
      SELECT extname AS name FROM pg_extension WHERE extname = 'pg_stat_statements'`;
    if (rows.length === 0) throw new Error("pg_stat_statements still not installed");
    const stats = await db.$queryRaw<{ calls: number }[]>`
      SELECT count(*)::int AS calls FROM pg_stat_statements`;
    console.log(`pg_stat_statements enabled — ${stats[0].calls} statements tracked so far`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
