import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Build the PrismaPg adapter for a connection string.
 *
 * Prisma 7's adapter ignores a `?schema=` query param (the Prisma CLI honours
 * it — `db push` lands in the right schema — but the runtime driver does
 * not), which would silently route every query back to `public`. Test suites
 * rely on `?schema=` for per-suite throwaway schemas, so we honour it here
 * explicitly, twice over:
 *
 * - `{ schema }` — generated queries are qualified with the schema name;
 * - `options: -c search_path=…` on the pg pool — raw `$queryRaw` /
 *   `$executeRaw` SQL is unqualified, so the connection's search_path must
 *   point at the same schema (verified: `current_schema()` matches).
 *
 * No `?schema=` param → identical to `new PrismaPg({ connectionString })`.
 *
 * @param connectionString Overrides DATABASE_URL (tests/e2e pass a
 *   de-poolered URL here).
 */
export function createPrismaPg(
  connectionString: string | undefined = process.env.DATABASE_URL,
): PrismaPg {
  let schema: string | undefined;
  if (connectionString) {
    try {
      schema = new URL(connectionString).searchParams.get("schema") ?? undefined;
    } catch {
      // Not a URL-shaped string — no schema param to honour.
      schema = undefined;
    }
  }
  if (!schema) return new PrismaPg({ connectionString });
  // Quoted so mixed-case schema names survive the startup-packet parser.
  return new PrismaPg(
    { connectionString, options: `-c search_path="${schema}"` },
    { schema },
  );
}

/**
 * Construct a PrismaClient with the required driver adapter.
 *
 * Prisma 7 removed the Rust query engines: every PrismaClient must be
 * created with either an adapter or `accelerateUrl`, and bare
 * `new PrismaClient()` / `datasources` / `datasourceUrl` options throw.
 * This helper keeps the connection wiring in one place for the app
 * singleton, scripts, and tests.
 *
 * Deliberately NOT `server-only`: `scripts/*` (run via tsx) and
 * `sweep-logic.ts` import it too. It loads no env itself — Next.js loads
 * `.env` for the app, and each script entry calls `dotenv/config`
 * explicitly (Prisma 7 no longer auto-loads `.env` anywhere).
 *
 * @param connectionString Overrides DATABASE_URL (tests/e2e pass a
 *   de-poolered URL here).
 */
export function createPrismaClient(
  connectionString: string | undefined = process.env.DATABASE_URL,
): PrismaClient {
  return new PrismaClient({ adapter: createPrismaPg(connectionString) });
}
