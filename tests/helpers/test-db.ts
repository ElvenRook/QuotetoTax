import { execSync } from "node:child_process";
import path from "node:path";
import { config as loadDotenv } from "dotenv";

// Load .env before resolving the base DATABASE_URL. dotenv does NOT override
// already-set vars, so CI job env and shell-set values still win (same rule
// as playwright.config.ts). Vitest itself never loads .env.
loadDotenv({ path: path.resolve(process.cwd(), ".env") });

export interface PgTestDb {
  /** Unique schema name this suite owns (`qtt_t_<label>_<pid>_<rand>`). */
  readonly schema: string;
  /** Drop any leftover schema, then `prisma db push` a fresh one. Call in beforeAll. */
  setup(): void;
  /** Drop the suite's schema. Call in afterAll (best-effort). */
  teardown(): void;
}

/**
 * Give one test file its own throwaway Postgres schema on DATABASE_URL.
 *
 * Call at module top level — BEFORE any app import — so `process.env.DATABASE_URL`
 * is set before `@/server/db` (and any dynamic app import) reads it. Each suite
 * gets a unique `?schema=` so parallel files never touch each other, and
 * teardown drops the schema so nothing accumulates on the shared database.
 *
 * Rewrites Neon's `-pooler` host to the direct endpoint: the pooler leaks
 * session `search_path` across clients, so parallel `prisma db push` runs
 * apply DDL into whatever schema a previous connection left behind (e.g.
 * `public`) and fail with "type already exists".
 *
 * Requires a postgres:// DATABASE_URL (the Prisma schema provider is
 * `postgresql`; a `file:` URL is rejected with P1012).
 */
export function createPgTestDb(label: string): PgTestDb {
  // Prefer a dedicated test DB URL (points to the `ci` branch in CI/local).
  // Falls back to DATABASE_URL (production) only if TEST_DATABASE_URL is not set.
  const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!base || !/^postgres(ql)?:\/\//.test(base)) {
    throw new Error(
      "TEST_DATABASE_URL (or DATABASE_URL) must be a postgres:// URL for DB-backed tests " +
        "(set it in .env, CI job env, or the test runner).",
    );
  }

  const safeLabel = label.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 24) || "suite";
  const schema = `qtt_t_${safeLabel}_${process.pid}_${Math.random().toString(36).slice(2, 6)}`;

  const url = new URL(base);
  // Always use the direct (non-pooled) endpoint for DDL/schema operations.
  // The pooler leaks session `search_path` across clients, which causes
  // parallel `prisma db push` runs to apply DDL into the wrong schema.
  if (url.hostname.includes("-pooler.")) {
    url.hostname = url.hostname.replace("-pooler.", ".");
  }
  url.searchParams.set("schema", schema);
  process.env.DATABASE_URL = url.toString();
  // Kept for code that reads DATABASE_URL_DIRECT directly (e.g. queue.ts);
  // Prisma 7 no longer has a directUrl concept — migrate/db push read the
  // single datasource URL from prisma.config.ts (env DATABASE_URL).
  process.env.DATABASE_URL_DIRECT = url.toString();

  // assertEnvOk() throws at import of src/server/auth.ts when missing — CI
  // checks jobs may not set it, and these suites never verify real sessions.
  if (!process.env.BETTER_AUTH_SECRET) {
    process.env.BETTER_AUTH_SECRET = "test-only-better-auth-secret-0123456789abcdef";
  }

  return {
    schema,
    setup() {
      // Fresh schema every run — also clears leftovers from a crashed run
      // that reused this pid. Only ever touches our own qtt_t_* prefix.
      execSql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE;`);
      execSync("npx prisma db push --accept-data-loss", {
        cwd: process.cwd(),
        env: process.env,
        stdio: "pipe",
      });
    },
    teardown() {
      try {
        execSql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE;`);
      } catch {
        // Best-effort — a leaked qtt_t_* schema is inert and reused by pid.
      }
    },
  };
}

function execSql(sql: string): void {
  execSync("npx prisma db execute --stdin", {
    cwd: process.cwd(),
    env: process.env,
    input: sql,
    stdio: "pipe",
  });
}
