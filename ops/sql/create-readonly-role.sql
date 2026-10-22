-- Read-only database role for the security sentinel.
-- Run once against the target database as a superuser:
--   psql "$DATABASE_URL" -f ops/sql/create-readonly-role.sql
-- Then set OPS_READONLY_DATABASE_URL in ops/.env to the new role's URL.
--
-- Password is intentionally left to the operator: set it via the psql
-- prompt or substitute a generated one locally. Never reuse an app password.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ops_readonly') THEN
    CREATE ROLE ops_readonly LOGIN;
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO ops_readonly', current_database());
END
$$;
GRANT USAGE ON SCHEMA public TO ops_readonly;

-- Minimal read surface for the sentinel. Extend deliberately, never wholesale.
GRANT SELECT ON "AuditEvent" TO ops_readonly;
GRANT SELECT ON "User" TO ops_readonly;
GRANT SELECT ON "Session" TO ops_readonly;
GRANT SELECT ON "EmailRecord" TO ops_readonly;

-- Belt and braces: no writes ever, even if a future GRANT slips in.
ALTER ROLE ops_readonly SET default_transaction_read_only = on;
