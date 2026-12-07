import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

/**
 * Minimal Prisma-migrations runner used by the installed app.
 *
 * The installer deliberately does not ship the Prisma CLI (a ~100 MB
 * dependency tree) - migrations are plain PostgreSQL SQL files, and the app's
 * standalone node_modules already contain `pg` for the Prisma driver adapter.
 *
 * The `_prisma_migrations` ledger matches Prisma's own table, so a database
 * migrated by the installer stays compatible with `npm run db:migrate` in a
 * development checkout (and vice versa).
 */

const prismaDir = process.env.QTT_PRISMA_DIR || path.resolve(import.meta.dirname, "..", "prisma");
const migrationsDir = path.join(prismaDir, "migrations");
const connectionString = process.env.DATABASE_URL;

const LEDGER_SQL = `
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) NOT NULL,
  "checksum" VARCHAR(64) NOT NULL,
  "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL,
  "logs" TEXT,
  "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "applied_steps_count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
)`;

function fail(message) {
  console.error(`migrate: ${message}`);
  process.exitCode = 1;
}

function checksum(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function listMigrations(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => fs.existsSync(path.join(dir, name, "migration.sql")))
    .sort((a, b) => a.localeCompare(b));
}

async function main() {
  if (!connectionString) {
    fail("DATABASE_URL is not set.");
    return;
  }
  if (!fs.existsSync(migrationsDir)) {
    fail(`Migrations directory not found: ${migrationsDir}`);
    return;
  }

  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    // Serialise concurrent starts (two shortcuts, or an upgrade racing a boot).
    await client.query("SELECT pg_advisory_lock(727274)");
    await client.query(LEDGER_SQL);

    const { rows } = await client.query(
      'SELECT "id", "checksum", "migration_name", "finished_at", "rolled_back_at" FROM "_prisma_migrations"',
    );
    const applied = new Map(rows.map((row) => [row.migration_name, row]));

    let count = 0;
    for (const name of listMigrations(migrationsDir)) {
      const sql = fs.readFileSync(path.join(migrationsDir, name, "migration.sql"));
      const sum = checksum(sql);
      const existing = applied.get(name);

      if (existing) {
        if (!existing.rolled_back_at && !existing.finished_at) {
          throw new Error(
            `Migration "${name}" was interrupted before it finished. ` +
              "Restore the database from a backup (or delete the row and the partially applied objects) before starting again.",
          );
        }
        if (!existing.rolled_back_at && existing.checksum !== sum) {
          throw new Error(
            `Migration "${name}" was modified after it was applied ` +
              `(ledger ${existing.checksum.slice(0, 12)}…, file ${sum.slice(0, 12)}…). ` +
              "Restore the original migration or add a new one.",
          );
        }
        continue;
      }

      const id = crypto.randomUUID();
      await client.query(
        `INSERT INTO "_prisma_migrations"
           ("id", "checksum", "migration_name", "started_at", "applied_steps_count")
         VALUES ($1, $2, $3, now(), 0)`,
        [id, sum, name],
      );
      try {
        // Prisma runs each migration in a transaction; mirror that so a failed
        // statement cannot leave the schema half-migrated.
        await client.query("BEGIN");
        await client.query(sql.toString("utf8"));
        await client.query("COMMIT");
        await client.query(
          `UPDATE "_prisma_migrations"
              SET "finished_at" = now(), "applied_steps_count" = 1
            WHERE "id" = $1`,
          [id],
        );
        count += 1;
        console.log(`applied ${name}`);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        const message = error instanceof Error ? error.message : String(error);
        await client
          .query('UPDATE "_prisma_migrations" SET "logs" = $2 WHERE "id" = $1', [id, message])
          .catch(() => {});
        throw new Error(`Migration "${name}" failed: ${message}`);
      }
    }

    console.log(count === 0 ? "database is up to date" : `applied ${count} migration(s)`);
  } finally {
    await client.query("SELECT pg_advisory_unlock(727274)").catch(() => {});
    await client.end().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename ?? "")) {
  main().catch((error) => {
    fail(error instanceof Error ? error.message : String(error));
  });
}
