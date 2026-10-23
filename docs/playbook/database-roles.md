# Database role split (D-05) — runbook

> Operator-only. This runbook creates a least-privilege application role and
> moves query traffic onto it. **Migrations keep using `neondb_owner`** via
> `DATABASE_URL_DIRECT`. Do not start M-05 (RLS) until this has landed —
> policies are meaningless while the app role can `BYPASSRLS`.
>
> Finding: §8 **D-05** (`docs/audit/08-database-security.md`).
> Pair with D-02 (`directUrl` + `DATABASE_URL_DIRECT`) already in the schema.

## Why

Today one credential (`neondb_owner`) is both the migration role and the
application role. Live flags: `rolbypassrls=true`, `rolcreaterole=true`,
`rolcreatedb=true`. That is far beyond least privilege and would silently
bypass any future RLS policy.

## Preconditions

1. Backup: `npm run db:backup` (non-negotiable).
2. `DATABASE_URL_DIRECT` set correctly in the host (non-`-pooler`) — D-02.
3. A maintenance window (brief connection blip when host vars swap).
4. Neon SQL Editor access (or psql) as `neondb_owner`.

## Cutover

### 1. Generate the GRANT SQL

```bash
npx tsx scripts/split-db-roles.ts            # default role: qtt_app
npx tsx scripts/split-db-roles.ts --role my_app
```

Review the output. Replace `:app_password` with a strong password generated
out-of-band (password manager / `openssl rand -base64 32`). **Never commit
the filled-in SQL.**

### 2. Run as owner

Paste the filled SQL into the Neon SQL Editor (connected as owner) and execute.
It is wrapped in `BEGIN`/`COMMIT` — all-or-nothing.

### 3. Verify the new role's flags

```sql
SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
  FROM pg_roles
 WHERE rolname = 'qtt_app';
-- Expected: all false.
```

### 4. Swap the application's query URL

In the host env → Variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | New **app-role** connection string (still `?sslmode=require`; pooled host is fine for query traffic) |
| `DATABASE_URL_DIRECT` | Unchanged — owner role, non-`-pooler` host (migrations only) |

Deploy (or restart). Watch logs for `P1012` / permission errors.

### 5. Smoke-test

- `/api/health` → 200
- Sign in, create a quotation + invoice (exercises `quoteSeq`/`invoiceSeq`)
- `npx prisma migrate status` against `DATABASE_URL_DIRECT` → up to date

## Rollback

1. Revert `DATABASE_URL` in the host to the previous owner connection string.
2. Redeploy.
3. Optionally `REVOKE` + `DROP ROLE qtt_app` after confirming traffic is clean.

## After the split

- Re-run `scripts/split-db-roles.ts` whenever you add a table (catalog-driven
  GRANTs only cover tables that exist at run time).
- **M-05 RLS decision can now proceed** — write policies against `qtt_app`,
  never against `neondb_owner`.
- Post-check catalog query above should be part of any incident review that
  involves database access.

## What this does NOT change

- Migration path (`prisma migrate deploy` in `the old host start file`) still runs as
  owner via `DATABASE_URL_DIRECT`.
- CI / local `DATABASE_URL` used for throwaway test schemas — update those
  to the app role only after you're confident; tests need `CREATE` on their
  `qtt_t_*` schemas, so they may keep using the owner URL (or a separate
  `qtt_test` role with `CREATEDB`/schema creation — out of scope here).
- No RLS policies are created (M-05, separate decision).
