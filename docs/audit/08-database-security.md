# Section 8 — Database Security Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §8 (lines 388–415), findings format §30, false-positive control §31, severity §29. Method: static review of `prisma/schema.prisma` (2,676 lines, 88 models), all **55** migration files, backup/restore/purge/cleanup scripts, `the old host start file`, env handling and the full raw-SQL surface; **live read-only metadata queries** against the connected Postgres (`prisma migrate status` + two throwaway `tsx` scripts querying `pg_roles`/`information_schema`/`pg_indexes`/`pg_proc`/`pg_trigger`/`_prisma_migrations` — counts, booleans, type names and ledger metadata only); and library-source traces of better-auth 1.7.2 (two-factor create/verify flow). Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed (env inspection emitted booleans only), no application code modified, no data rows read** — metadata catalogs only. Temp script deleted; `git status` shows only the pre-existing untracked session-state file. Collected 2026-09-24 at `main` (`f596ff5`); suite baseline unchanged at **1456/106 green** (docs-only section — gates not re-run).

Covers §8's checklist: SQL injection and unsafe query construction, parameterisation, over-privileged database users, exposed database endpoints, RLS absence/policy gaps, service-role access, stored procedures / `SECURITY DEFINER` functions, ownership checks, insecure migrations, sensitive columns, unsafe defaults, integrity weaknesses and missing constraints, unsafe cascading deletes, and audit-trail weaknesses — plus the section-mandated independent database-layer view (client-side/app-layer controls not counted as database security). Builds on §7's **M-05** (no RLS), **M-06** (unscoped helpers), **A-03** (OAuth raw SQL), threat-model **TB-6** (app → Neon, no RLS) and **T15** (insider with DB access).

**Database-layer summary (runtime-verified this session):** single Postgres role `neondb_owner` (`rolsuper=false`, **`rolbypassrls=true`**, `rolcreatedb=true`, `rolcreaterole=true`) is both migration and application role; **0 of 82 public tables have RLS enabled**; **0** app-defined functions, triggers, or `SECURITY DEFINER` objects exist (schema or live); **187** FK constraints and the document-number unique indexes are enforced live; the migration ledger reports 55/55 applied — yet the migration files are SQLite-dialect and reference a `datetime` type that **does not exist** on this server (`to_regtype('datetime') → NULL`), while live `createdAt` columns are `timestamp without time zone` (schema-push provenance, not migration provenance).

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| D-01 | Medium | Migration history is SQLite-dialect but provider/live DB are PostgreSQL — files cannot be replayed on any fresh PG database; ledger is baselined (55/55 "applied" is unverifiable-as-executed); `migrate dev` permanently broken (P3006) | `prisma/migrations/**` (DATETIME ×40+ files), `migration_lock.toml` (provider=postgresql), live `to_regtype('datetime')=NULL`, live `createdAt` = `timestamp without time zone` | **Confirmed** (runtime + static) | Not attacker-triggered; breaks on-demand rebuild/DR/staging provisioning | Recovery/rebuild path from version control fails at init; drift check gives false assurance |
| D-02 | Low | Deploy hygiene: host `startCommand` uses `;` so a failed `migrate deploy` never blocks boot (silent schema-drift window); datasource has no `directUrl` and the local `DATABASE_URL` is the Neon **`-pooler`** host — DDL-over-PgBouncer footgun the repo's own tooling strips for tests/e2e | `the old host start file:2`; `prisma/schema.prisma:10-13`; runtime `host_is_pooler=True` (`.env`, booleans only); `tests/helpers/test-db.ts:47-52`; `playwright.config.ts:28-31`; `scripts/e2e-setup.ps1:40-43` | **Confirmed** (`;`, missing `directUrl`); **Potential** (host URL pooled — value not inspected) | Requires a failing migration or pooled-DDL incident | App serves on stale schema with green healthcheck; DDL misrouting risk on shared pooler |
| D-03 | Low | Audit trail erasure + silently failing delete audit: `AuditEvent.invoiceId`/`quotationId` are `onDelete: Cascade` (while `userId`/`recurringInvoiceId` are `SetNull`) — hard-deleting the only hard-deletable financial doc (draft credit note) cascades its audit rows away; the subsequent `writeAudit(…, invoiceId: <deleted id>)` always FK-fails and is swallowed by the best-effort catch | `prisma/schema.prisma:1693,1695` vs `:1691,1697`; `src/app/api/credit-notes/[id]/route.ts:111-120`; `src/server/audit.ts:33-64`; 187 FKs live-confirmed | **Confirmed** (static trace + live FK count) | Requires `invoice:delete`; insider-covering-tracks scenario; response still 200 | Deletion unrecorded in DB audit; prior history for that document permanently gone; only a host `audit.write_failed` warn remains |
| D-04 | Low | Non-atomic document-number sequencing: `quoteSeq`/`invoiceSeq` read-modify-write inside the tx (stale "single-writer SQLite" comment — the DB is PostgreSQL); integrity survives only because the unique indexes catch the race as a P2002/500 | `src/server/quotations.ts:61-64,96`; `src/server/invoices.ts:125-127`; atomic counter example `src/server/job-costing.ts:599-601`; live indexes `Quotation_businessId_quoteNumber_key`, `Invoice_businessId_invoiceNumber_key` | **Confirmed** (static + live index check) | Concurrent create in one tenant (double-click / two staff) | No duplicates possible (constraint), but spurious 500s; correctness rests on last-line DB defence alone |
| D-05 | Low | Over-privileged single database role: app + migrations share `neondb_owner` with `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, and `CREATE` on `public` — far beyond least privilege, and it would **silently bypass any future RLS policy**, making the M-05 remediation impossible until a role split happens | Live `pg_roles` query (booleans only); `prisma/schema.prisma:10-13` (one URL for both roles) | **Confirmed** (runtime) | Requires prior SQLi/RCE (none found this section) to abuse directly; blocks M-05 unconditionally | Post-compromise DB DDL/role-creation; RLS control plane neutralised in advance |
| D-06 | Informational | Dead unsafe default: `env.databaseUrl` falls back to `file:./dev.db` — field has zero consumers and Prisma rejects `file:` for the postgres provider (P1012, fail-closed) | `src/lib/env.ts:37` (grep: no `env.databaseUrl` reads) | Confirmed | n/a (dead code) | Misleading SQLite-era leftover; confusion hazard only |
| D-07 | Informational | At-rest protection inconsistency for third-party OAuth tokens: integration tokens are AES-256-GCM but better-auth `Account.accessToken/refreshToken/idToken` (Google) are plaintext — library-managed table, no app-side transform | `src/server/oauth.ts:19-38` (encrypt) vs `prisma/schema.prisma:274-276` | Confirmed (static) | Requires DB access (accepted boundary TB-6/T15) | Second-order exposure on DB compromise; same class as §4 S-13 |
| A-03 (§5) | *(carried)* | OAuth state: only `$executeRawUnsafe` site in the app; SQLite dialect fails on Postgres (fail-closed) **and** stored state never compared — latent login-CSRF if naively "fixed" | `src/server/oauth.ts:197-204,240-253` | Re-verified — no other raw sites found this section | Currently fail-closed (feature dead) | Broken feature + non-functional CSRF control — no new ID |
| M-05 (§7) | *(carried, Info)* | No RLS — now doubly confirmed (schema grep + live `pg_tables.rowsecurity = 0` for all 82 public tables) and **amplified by D-05**: the app role would bypass policies even after they exist | `prisma/schema.prisma`; live catalog query | Confirmed at DB layer; remediation sequencing now: D-05 role split → then M-05 decision | n/a (architectural) | Single-layer (app-only) isolation with a bypass-ready role |

---

### [Medium] Migration history cannot be replayed on PostgreSQL — SQLite-dialect files over a baselined ledger

Status: Confirmed (runtime + static)

Risk:
Disaster recovery, staging/environment provisioning, and any "rebuild the database from version control" procedure are silently broken: the 55 committed migrations are Prisma's **SQLite** dialect (`DATETIME` columns, table-rebuild pattern `CREATE new → INSERT…SELECT → DROP`) while `migration_lock.toml` declares `provider = "postgresql"` and the live database is Neon Postgres. Prisma's own replay path (`migrate dev` shadow database) fails with P3006 — documented as a permanent workaround in AGENTS.md. The ledger nevertheless reports 55/55 applied with 0 rolled back, which cannot mean the files executed as written.

Affected Area:
- `prisma/migrations/20260812122210_init/migration.sql:8-9` (and 40+ files) — `DATETIME` column types
- `prisma/migrations/migration_lock.toml:3` — `provider = "postgresql"`
- `prisma/migrations/*` table-rebuild `INSERT INTO "new_X" … DROP TABLE` pattern (SQLite-only style; no file contains `TIMESTAMP(3)`, PostgreSQL Prisma's native form)
- `prisma/migrations/20260923090000_audit_organization_optional/migration.sql:3` — later hand-written **PG-dialect** SQL (`ALTER COLUMN … DROP NOT NULL`) → mixed-dialect history
- Live DB: `to_regtype('datetime') IS NULL = true`; `User/Invoice/Quotation.createdAt = timestamp without time zone`; `_prisma_migrations` = 55 rows, 0 rolled back, 0 unfinished
- AGENTS.md "Build & Dev Gotchas" item 5 — P3006 + hand-write workaround (the known symptom of this root cause)

Evidence:
- Runtime query set (read-only, temp script since deleted): `datetime_missing=true`, `jsonb_present=true`, ledger `{total: 55, rolled_back: 0, unfinished: 0}`, live `createdAt` data_type `timestamp without time zone` on all three sampled tables.
- Logical chain (§31): `CREATE TABLE … "createdAt" DATETIME` cannot execute on a server where type `datetime` does not exist; the live columns carry the types `prisma db push` derives from `schema.prisma`, not the types the migration files specify; therefore the ledger was baselined (`migrate resolve --applied` / equivalent) rather than executed, and a fresh replay would fail at migration 1.
- `npx prisma migrate status` → "Database schema is up to date!" (55 migrations) — confirms the *ledger* is consistent, which is exactly why the false assurance is dangerous: `npm run db:check-drift` (`scripts/check-migration-drift.ts:22-31`) string-matches this output and cannot detect non-replayability.
- Contrast: SQL injection of this history into a scratch database was **considered and not executed** — see safety-gate log (ledger-pollution risk on the shared database).

Attack Scenario:
No direct attacker path (this is recovery-integrity, not an exploit primitive). Realistic failure: a region/account incident or a corrupted production schema requires rebuild-from-VCS; the operator runs `prisma migrate deploy` against an empty database (or provisions staging), and it dies on the first file's `DATETIME` syntax — while every tool that checks "migration status" insists the history is fine. Time-to-recovery balloons; the only working recovery is a Neon snapshot restore or an ad-hoc schema dump.

Impact:
Availability/continuity risk that amplifies any other incident (the classic "backups you can't use" class); broken staging/preview provisioning; permanent need for the undocumented hand-write workaround whenever schema changes — increasing the chance of a future hand-written migration error (see D-02).

Reproduction / Test:
Executed read-only probes above (safe to re-run). Full replay into a throwaway schema was **Not Executed — Production Safety Restriction** (a failed attempt would insert a failed row into `_prisma_migrations` on the shared database if the `?schema=` isolation were ever misapplied, which would block all future host deploys until manually resolved). Safe CI-side reproduction: provision an empty Postgres service container and run `prisma migrate deploy` there — expected to fail at `20260812122210_init`.

Root Cause:
The datasource was switched from SQLite to PostgreSQL without regenerating the migration baseline: history was marked applied against a schema that was actually created by `db push`. AGENTS.md's P3006 workaround is the standing symptom-level mitigation.

Recommended Fix:
1. One-off baseline repair (operator-approved, backup first): generate a PG-accurate init from the live schema (`prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script`), replace the migration folder with a single verified init + the already-accurate hand-written PG migrations, then `migrate resolve` the new baseline on production.
2. Add a CI replay check (empty PG service container → `migrate deploy`) so dialect drift can never recur — blocked on knowing CI's `DATABASE_URL` policy (open question, §21 carry).
3. Until then, treat `db:check-drift` as a *ledger* check only, and document that schema truth = `schema.prisma` + `db push`, not the migration files.

Regression Test:
CI job: empty Postgres → `npx prisma migrate deploy` → exit 0; optionally `migrate status` on the result reports up to date.

Verification:
Fresh-database deploy succeeds; `migrate dev` no longer throws P3006; `db:check-drift` still green on production.

---

### [Low] Deploy path swallows migration failures and may run DDL over the pooled endpoint

Status: Confirmed (`;` operator + missing `directUrl`); Potential (host `DATABASE_URL` shape — value not inspected, booleans only for local `.env`)

Risk:
`the old host start file` starts the app with `npx prisma migrate deploy; exec next start` — the `;` means a failing migration is logged but **does not block the rollout**: the app boots on the old schema, `/api/health` is process-liveness only, and nothing alerts on schema skew. Independently, the Prisma datasource declares a single `url` with no `directUrl`, so *every* connection class — queries and DDL — uses whatever host `DATABASE_URL` carries. The local `.env` value is the Neon **`-pooler`** host (runtime check: `host_is_pooler=True`, `sslmode_require=True`, booleans only) and this repository has a documented incident where pooler `search_path` leakage sent DDL into the wrong schema (`tests/helpers/test-db.ts:27-30`, `playwright.config.ts:28-31`, `scripts/e2e-setup.ps1:40-43` all strip `-pooler` before DDL for exactly that reason). `the old host start file` does none of this.

Affected Area:
- `the old host start file:2` — `startCommand = "sh -c 'npx prisma migrate deploy; exec next start -p $PORT'"`
- `prisma/schema.prisma:10-13` — datasource has `url` only (no `directUrl`)
- Runtime `.env` shape (booleans only): pooled host, `sslmode=require` present
- Comparison controls: `tests/helpers/test-db.ts:47-52`, `playwright.config.ts:28-31`, `scripts/e2e-setup.ps1:40-43`

Evidence:
- File contents as quoted; local URL flags from a boolean-only parse (no values printed).
- Repo precedent for stripping `-pooler` before DDL in three separate tooling files (above), versus zero stripping in the production deploy path.
- the host's variable value for `DATABASE_URL` was **not** read (open question) — hence "Potential" for the pooled half (§31).

Attack Scenario:
Not attacker-driven. Operational sequence: a hand-written migration (the D-01 workaround path) errors → deploy still goes green → new code assumes new columns → runtime `P2021`/`P2022` errors under traffic; or DDL over the transaction-mode pooler intermittently lands with a leaked `search_path` (the proven failure mode above) and writes schema objects into `public` from an unexpected session.

Impact:
Silent production schema drift; potential cross-schema DDL on the shared database; degraded confidence in the deploy pipeline.

Reproduction / Test:
Static (quoted config). DDL-misrouting reproduction is deliberately not run against shared infrastructure (same class as the incident already captured in test-db.ts comments).

Root Cause:
Deploy command written for "best effort" migration application (accepting historical P3006 failures), and a single-URL datasource that cannot express "pooled for queries, direct for migrations" — the exact split Neon documents for Prisma.

Recommended Fix:
1. `startCommand = "sh -c 'npx prisma migrate deploy && exec next start -p $PORT'"` (or move migrations to a release-phase task with alerting).
2. Add `directUrl = env("DATABASE_URL_DIRECT")` to the datasource and set `DATABASE_URL_DIRECT` (non-`-pooler`) in the host; keep pooled `DATABASE_URL` for query traffic.
3. Confirm the host's `DATABASE_URL` host shape (open question) and `sslmode=require` there too.

Regression Test:
Unit/config test asserting `the old host start file` contains `migrate deploy &&` and the Prisma schema declares `directUrl`.

Verification:
A deliberately failing migration (in a staging environment) blocks boot; `migrate deploy` logs show the direct host; prod deploys unaffected.

---

### [Low] Hard delete cascades the audit trail away, then the deletion's own audit write FK-fails silently

Status: Confirmed (static trace + live constraint counts)

Risk:
`AuditEvent` cascades when its document is deleted (`invoiceId`/`quotationId` → `onDelete: Cascade`) even though sibling references on the same model use the safe pattern (`userId`, `recurringInvoiceId` → `SetNull`). The only application path that hard-deletes a financial document is draft-credit-note deletion. Two losses compound: (1) every prior `AuditEvent` row for that credit note is removed by the FK cascade; (2) the route then writes the deletion's audit row **after** the parent is gone, with `invoiceId` pointing at the deleted id — an FK violation (187 FK constraints confirmed live) that `writeAudit`'s best-effort catch swallows (`audit.ts:62-64`, "audit failures must never break the business flow"), leaving only a host `audit.write_failed` warn line. The API still returns 200.

Affected Area:
- `prisma/schema.prisma:1684-1707` — `AuditEvent` (Cascade at `:1693` quotation, `:1695` invoice; SetNull at `:1691` user, `:1697` recurring)
- `src/app/api/credit-notes/[id]/route.ts:93-121` — DELETE handler: hard delete at `:111`, audit write at `:113-120` (`invoiceId: id`)
- `src/server/audit.ts:33-64` — catch-all swallow; auth-only log mirror at `:37-44` (does not cover `credit-note.delete`)
- Live: `FOREIGN KEY` constraints in `public` = 187 (catalog query)

Evidence:
- Route order quoted: delete → audit(id of deleted row) → catch swallows → 200.
- Schema OnDelete actions quoted; inconsistency is within one model.
- Live FK count confirms the constraint exists (inserting a dangling `invoiceId` must fail).
- No other hard-delete path for documents exists: `grep quotation.delete|invoice.delete` → only this route; quotations are never hard-deleted; clients/businesses use soft `deletedAt` (`clients.ts:134-143`).

Attack Scenario:
A user with `invoice:delete` (or an insider after the fact) deletes a draft credit note that has accumulated audit rows — e.g. rows showing AI generation, permission checks, or prior edits. The database retains no trace: history cascaded, the delete event never lands, and the only artefact is an easily-missed warn log without the invoice number (metadata is not included in the swallow-path log). Useful for covering tracks within an otherwise audited tenant.

Impact:
Forensics gap and audit-trail incompleteness for a destructive operation — the checklist's "audit-trail weaknesses" and "unsafe cascading deletes" items in one place. Bounded today to draft credit notes (route guards: `type === "CREDIT_NOTE"`, `status === "DRAFT"`, `invoice:delete` permission), hence Low rather than Medium.

Reproduction / Test:
Static trace is conclusive (§31). Optional integration case: create draft credit note → force one audit row with its `invoiceId` → DELETE → assert (a) pre-existing audit rows for that invoice are gone, (b) no `credit-note.delete` row exists, (c) `audit.write_failed` warn logged.

Root Cause:
Two independent decisions collided: FK action chosen per-column without a policy (document FKs copied Cascade semantics from line-item tables), and audit written outside/after the mutating transaction with a reference to the row it is describing.

Recommended Fix:
1. Schema: `AuditEvent.invoiceId` / `quotationationId` → `onDelete: SetNull` (mirror `userId`); migration via the house `migrate diff` → hand-write → `migrate deploy` flow.
2. Route: write the audit row **before** the delete (or inside one `$transaction`, audit first) so the SetNull cascade preserves the row and nulls the reference.
3. Consider including `invoiceNumber` in a log mirror for destructive `*.delete` actions (metadata already carries it — only the swallow path drops it).

Regression Test:
`tests/unit` or integration: delete draft credit note → audit table still contains historical rows (invoiceId nulled) **and** contains `credit-note.delete`.

Verification:
Suite green; manual delete shows both effects; `audit.write_failed` no longer fires for this path.

---

### [Low] Document-number sequencing is non-atomic and relies entirely on the unique index

Status: Confirmed (static + live index verification)

Risk:
`createQuoteDraft` reads `business.quoteSeq + 1`, builds the number, creates the row, then writes the counter back — inside the transaction, but with no row lock or atomic increment (comment at `quotations.ts:61` still says "single-writer SQLite"; the datasource is PostgreSQL). Invoice creation mirrors it (`invoices.ts:125-127`). Under READ COMMITTED, two concurrent creates both read the same counter; one insert wins, the loser hits `Quotation_businessId_quoteNumber_key` → Prisma P2002 → 500. Data integrity holds **only** because of the database unique index; the application logic itself would happily emit duplicates.

Affected Area:
- `src/server/quotations.ts:61-64, 96` — read-compute-write + stale SQLite comment
- `src/server/invoices.ts:125-127` — same pattern
- `src/server/job-costing.ts:599-601` — the correct atomic `increment` pattern already in-tree
- `prisma/schema.prisma:914,1061` — `@@unique([businessId, quoteNumber])`, `@@unique([businessId, invoiceNumber])`
- Live: `pg_indexes` confirms `Quotation_businessId_quoteNumber_key` and `Invoice_businessId_invoiceNumber_key` exist as UNIQUE

Evidence:
Code quoted; live unique-index list captured (catalog query). Race consequence reasoned under READ COMMITTED — not executed (would require concurrent connections against shared DB; §0).

Attack Scenario:
Two staff (or a double-submit without idempotency) create quotations in the same tenant simultaneously → one request fails 500 with an opaque error while the counter write for that attempt rolls back — user retries and succeeds. No duplicate numbers can exist (constraint), so impact is reliability plus the latent risk that someone "fixing" the 500 by dropping the unique index would remove the only integrity backstop.

Impact:
Availability (spurious 500s) and defence-in-depth on financial document uniqueness. No integrity breach possible while the index exists — Low.

Reproduction / Test:
Two parallel `createQuoteDraft` calls for one business: expect exactly one success and one P2002-mapped error today; after fix, both succeed with distinct numbers.

Root Cause:
SQLite-era concurrency assumption persisted after the PostgreSQL switch; the atomic pattern already exists in `job-costing.ts` but wasn't adopted in the two core creators.

Recommended Fix:
Use `business.update({ data: { quoteSeq: { increment: 1 } } })` (as `job-costing.ts:599`), take the number from the update's return, and retry once on P2002; delete the stale comment. Same for `invoiceSeq`.

Regression Test:
Unit: concurrent create ×2 on one business → two distinct sequential numbers, zero errors.

Verification:
Suite green; parallel test passes; unique indexes remain.

---

### [Low] Single over-privileged database role (BYPASSRLS + CREATEROLE + CREATEDB) shared by app and migrations

Status: Confirmed (runtime, read-only catalog queries)

Risk:
The application connects as `neondb_owner` — `rolsuper=false` (Neon enforces that) but **`rolbypassrls=true`, `rolcreatedb=true`, `rolcreaterole=true`**, with `CREATE` on schema `public` and on the database. One credential therefore holds migration-grade DDL, role-administration, and RLS-bypass capability for the entire data store, and the same credential is what every request-handling query runs as. This is the checklist's "over-privileged database users" and "overly broad service-role access" items, and it is a hard prerequisite failure for M-05: `CREATE POLICY` executed tomorrow would be bypassed by the very role the app uses.

Affected Area:
- Live `pg_roles WHERE rolname = current_user` → `neondb_owner`, flags as above (booleans only; no credential material involved)
- `prisma/schema.prisma:10-13` — one `url` for both migration and query traffic; no `directUrl`, no second role (D-02)
- Threat-model **TB-6**, **T15** (insider with DB access — this widens what "DB access" yields)

Evidence:
Runtime role/privilege queries executed this session (`current_user`, `rol*` flags, `has_schema_privilege`, `has_database_privilege` — output above). No GRANT/ROLE SQL exists in migrations (grep) because there is nothing to grant — the single owner role was never least-privileged.

Attack Scenario:
Not exploitable without a query-execution primitive (none found: no SQLi in §8's raw-SQL sweep, and §10 re-tests injection separately). Given one, the attacker gets immediate `CREATE TABLE`/`CREATE ROLE`/`ALTER` — persistence and privilege panning inside the database, plus guaranteed immunity from any future RLS. Separately, credential rotation complexity: the owner credential must live in the app environment solely because migrations and queries share a URL.

Impact:
Defence-in-depth and control-plane design: eliminates RLS as a future compensating control (M-05) and maximises post-compromise blast radius. Low today because exploitation requires a primitive that does not currently exist; flag for the M-05 workstream as a blocking prerequisite.

Reproduction / Test:
Re-run the read-only role query (script pattern in this report's method line). Expected post-fix: app role with `rolbypassrls=false`, `rolcreaterole=false`, `rolcreatedb=false`, no `CREATE` on `public`, table-level DML grants only.

Root Cause:
Neon's default single-role project shape adopted without a least-privilege split; migrations and queries never separated (`directUrl` absence, D-02).

Recommended Fix:
1. Create a dedicated app role (Neon: `owner` for migrations via `DATABASE_URL_DIRECT`, new `qtt_app` role with `SELECT/INSERT/UPDATE/DELETE` + sequence usage for the app `DATABASE_URL`).
2. Set the host env vars accordingly (pairs with D-02 `directUrl`).
3. Only after the split, evaluate M-05 RLS policies — policies are meaningless until this lands.

Regression Test:
Catalog assertion script (CI or manual runbook): current role flags all false except expected, `has_schema_privilege(… 'CREATE') = false`.

Verification:
App fully functional on the new role (suite + smoke); role query shows least privilege; `migrate deploy` still succeeds via owner/direct URL.

---

### [Informational] Dead SQLite-era default in `env.databaseUrl`

Status: Confirmed

Risk:
`src/lib/env.ts:37` defaults `DATABASE_URL` to `file:./dev.db` when unset. Nothing reads `env.databaseUrl` (grep over `src/` = 0 hits); Prisma reads `process.env.DATABASE_URL` directly and rejects `file:` URLs under the postgres provider with P1012 — so the fallback is both dead and misleading (it suggests a supported SQLite mode that no longer exists).

Affected Area:
`src/lib/env.ts:37`.

Evidence:
Grep: zero consumers of `env.databaseUrl`; AGENTS.md documents P1012 rejection of `file:` URLs; `.env.example:10` shows the required postgres form.

Attack Scenario:
None (dead code; fail-closed at the Prisma layer).

Impact:
Confusion/maintenance hazard only — an operator or agent trusting the fallback gets a hard startup error rather than a working local DB (correct outcome, wrong guidance).

Reproduction / Test:
Unit: unset `DATABASE_URL` → `env.databaseUrl` is `file:./dev.db` while Prisma boot fails P1012.

Root Cause:
Leftover from the SQLite era of the schema (same era as D-01's migration dialect).

Recommended Fix:
Delete the field (it has no readers) or change the fallback to `""` with `assertEnvOk`-style validation requiring a `postgres://` prefix when present.

Regression Test:
Existing env unit tests: assert no `file:` default remains.

Verification:
Typecheck/tests green; grep still returns zero readers (or the new validation path).

---

### [Informational] Google OAuth account tokens stored unencrypted while integration tokens are encrypted

Status: Confirmed (static)

Risk:
The app encrypts `OAuthConnection`/`IntegrationConfig` material with AES-256-GCM keyed from `BETTER_AUTH_SECRET` (`src/server/oauth.ts:19-38`), but the better-auth `Account` table — which holds Google `accessToken`/`refreshToken`/`idToken` for federated sign-in — is plaintext (`prisma/schema.prisma:274-276`). Same database, same trust boundary, two different at-rest postures for the same class of secret.

Affected Area:
`prisma/schema.prisma:267-283` (Account); `src/server/oauth.ts:19-38` (the existing encrypt/decrypt pair); better-auth writes these columns through its adapter (no app-side transform exists).

Evidence:
Schema and encryptor quoted; §4 S-13 already records the same accepted-boundary class for webhook HMAC secrets (TwoFactor was since corrected by §5 — encrypted). Under threat-model TB-6/T15 a DB read is already game-over, so this is second-order — Informational, not inflated (§29).

Attack Scenario:
Requires database read access (insider/T15 or a future SQLi). Attacker recovers Google refresh tokens → continued access to the users' Google APIs within granted scopes, independent of rotating app credentials.

Impact:
Second-order token exposure on DB compromise; inconsistency also misleads contributors about the project's at-rest standard.

Reproduction / Test:
Static: schema columns + absence of any encrypt step on the better-auth account path.

Root Cause:
Library-managed table written directly by better-auth; app encryption was only applied to tables the app itself writes.

Recommended Fix:
Document the split explicitly in SECURITY.md/at-rest section (cheap), or add a Prisma client/adapter transform that encrypts `Account` token columns on write and decrypts on read (verify against better-auth's own reads first). Rotation coupling to `BETTER_AUTH_SECRET` must be designed alongside (S-09 lesson).

Regression Test:
Round-trip test: store → column contains ciphertext prefix → library sign-in still works.

Verification:
Suite green; manual Google re-auth works; column inspection shows no `ya29.`-style plaintext prefixes.

---

## Verified-clean inventory (§8 checklist)

| Checklist item | Verdict | Evidence |
|---|---|---|
| SQL injection | ✅ none found | Only 4 raw-SQL sites exist: `health/route.ts:17` (static `SELECT 1` tagged), `oauth.ts:197,240,250` (static SQL + positional `?` values passed as args; never executes on PG anyway — A-03). No `${}` interpolation into any raw call (grep); no `Prisma.raw`/`Prisma.sql`/`Prisma.join` (0 hits) |
| Unsafe query construction / missing parameterisation | ✅ | All dynamic filtering goes through Prisma structured `where` objects; scripts use the Prisma API (`cleanup-test-users.ts`, `purge-retired-invoices.ts`); no second query builder or driver in `package.json` (no `pg`/`kysely`/`drizzle`/`knex` direct deps) |
| Stored procedures / SECURITY DEFINER / triggers | ✅ none, schema **and** live | Migrations grep: no `CREATE FUNCTION`/`TRIGGER`/`GRANT`/`CREATE ROLE`; live catalog: `pg_proc` in `public` = 0, user triggers = 0, `prosecdef` = 0 |
| Insecure `search_path` / qualified-`public` DDL in migrations | ✅ | Grep: no `public.`, `SET search_path`, `CREATE SCHEMA`, `ALTER SCHEMA` in any migration file |
| RLS absence | ⚠️ **M-05 carried** + **D-05** | Live: 0/82 public tables `rowsecurity`; app role `BYPASSRLS` would defeat future policies |
| Missing constraints / integrity | ✅ (with D-04 nuance) | 187 FKs live; `@@unique` document numbers live (`pg_indexes`); webhook-idempotency uniques (migration `20260916133300`, dedupe SQL reviewed — window-function duplicates only, keep-oldest); `ClientCustomField` unique + scoped dedupe (`20260820200000` — `MIN(id) GROUP BY businessId,name` only); `InvoicePayment.businessId` required in schema (`schema.prisma:1100`) with reviewed backfill (`20260903120000`, join on `invoiceId` only); money = `BigInt` pence throughout (schema header + AGENTS convention) |
| Unsafe cascading deletes | ⚠️ **D-03** confirmed; rest dormant/soft | `Client` children cascade but app only soft-deletes clients (`clients.ts:134-143`); no `business.delete` path (grep); supplier→bills/POs are **SetNull** (`schema.prisma:2489,2502`) and `deleteSupplier` 409s on POs (`suppliers.ts:166-170`); API-key/webhook deletes pre-scoped `findFirst({id,businessId})→404` (`api-keys.ts:145-150`, `webhooks.ts:213-219`) |
| Audit-trail weaknesses | ⚠️ **D-03** | Beyond it: `writeAudit` never logs PII/payloads (classed metadata only, `audit.ts:7-9`); security `auth.*` events mirrored to structured logs even if DB write fails (`audit.ts:22-44`) |
| Sensitive columns at rest | ✅ inventory (accepted-boundary notes: **D-07**, §4 S-13) | Hashed/encrypted: passwords (scrypt, §4/§5), `TwoFactor` (library symmetric encryption — §5 verified), `ApiKey.keyHash` SHA-256 (`api-keys.ts:27-29`), integration tokens AES-GCM (`oauth.ts:19-38`). Capability-at-rest (by design, TTL/revocable): `Session.token`, `ClientPortalToken.token`, `ClientSession.token`, `ShareLink.token` (`schema.prisma:254,739,755,1264`). Plaintext by necessity/accepted risk: `WebhookSubscription.secret` (§4 S-13), `Business.nin`/`utrNumber`/`bankDetailsJson`, client PII, `AuditEvent.ip`. TwoFactor `verified @default(true)` looked unsafe — **traced clean**: better-auth's own schema declares `defaultValue: true` (`two-factor/schema.mjs:31-36`) but the enable path always passes `verified` explicitly (`index.mjs:146-159`, false on first enable), gates check `=== false`/`!== true` (`totp/index.mjs:183,205`), `auth.ts:233-235` sets no `skipVerificationOnEnable`, and `twoFactorEnabled` flips only after a real TOTP verify (`totp/index.mjs:205-214`) |
| Unsafe database defaults | ✅ except dead **D-06** | Money defaults integer pence; `smtpInsecureTls` defaults to validating certs (`env.ts:55-57`); Turnstile unset = documented current behaviour (§5 A-01/A-05 residuals) |
| Exposed database endpoints | ⚠️ partially verified | `sslmode=require` present locally (boolean) and mandated by `.env.example:6-10`; password auth; Neon TLS enforcement — **network allowlist / admin surface unverified** (open question) |
| Over-privileged DB users | ⚠️ **D-05** | Runtime role query above |
| Connection handling | ✅ with D-02 note | Prisma singleton + explicit tx timeouts (`db.ts:8-16`); prod log level `error` only — no query/PII logging (`db.ts:11`); pooled URL correct for query traffic per Neon guidance; DDL tooling consistently strips `-pooler` **except** the production migrate path (D-02) |
| Backups / restore safety | ✅ controls; retention open | `restore-neon.ps1:25` typed `RESTORE` confirm + preview-branch flow; snapshots off-box on Neon (`backup-neon.ps1`); `.gitignore` excludes `.env*` (`:58-59`), `/backups/` (`:77`), `/data/**` (`:66`); local backup keeps 14 (AGENTS). **7-day manual-only retention → open question (automation/PITR)** |
| Operator destructive scripts | ✅ guarded | `purge-retired-invoices.ts`: `--dry-run`, idempotent, prints before write, backup-first docs (`:20-25`); `cleanup-test-users.ts`: explicit allowlist + never-delete list + in-transaction safety abort on any business/quote/invoice/member row (`:12-60`); AGENTS non-negotiables (backup-before-wipe, never delete credentials) on record |
| Tenant-column discipline (DB view) | ✅ scope = §7 | 51/81 models carry `businessId` (§7 report); the two intentionally nullable ones are `AuditEvent.businessId` (pre-auth events) and `Notification.businessId` (userId-primary feed, M-06); no DB-level enforcement beyond FK existence — app-layer only by design (M-05) |
| Password reset / e2e credential writes | ⚠️ open question | `scripts/e2e-setup.ps1` force-resets the documented seed owner password + `db push` against whatever `DATABASE_URL` is — safe iff that URL is not production (target unconfirmed, open question) |

## Safety-gate log (§0)

- **Executed (all read-only):** `npx prisma migrate status`; two temporary `tsx` scripts issuing catalog queries (`pg_roles`, `pg_indexes`, `pg_proc`, `pg_trigger`, `information_schema`, `_prisma_migrations` aggregates, `to_regtype`) — output limited to role names, flags, counts, type names, index names; boolean-only `.env` URL shape check (`host_is_pooler`, `sslmode_require`, scheme). File/static review of schema, 55 migrations, scripts, config, better-auth two-factor source.
- **Not Executed — Production Safety Restriction:** migration-replay PoC against the shared database (a failed attempt could insert a failed `_prisma_migrations` row into production and block all future deploys); `prisma migrate dev` (interactive drift/reset risk + shadow side effects); GRANT/REVOKE experiments (D-05 fix is operator work); any production HTTP request; intrusive endpoint/network scanning; reading any data table row.
- **Hygiene:** temp script deleted; `git status` → only pre-existing `?? docs/session-state-2026-09-24.md`. No application code modified; no config changed; no secret values printed anywhere.
- **Gates:** not re-run (docs-only section; suite remains 1456/106 green from §7).

## Open questions

1. **host `DATABASE_URL` shape** (D-02): pooled (`-pooler.`) or direct? `sslmode=require` present? (Boolean checks only — operator to confirm.)
2. **Does `DATABASE_URL` point at the production Neon branch?** Local probes hit `neondb` on the Neon project; backup tooling hard-codes branch `production`. If the local/e2e URL is production, `npm run test:e2e` runs `db push` + a seed-password reset against it (AGENTS documents this as routine — target must be confirmed).
3. **Backup automation:** are Neon PITR/continuous backups enabled, or only the manual 7-day snapshots `db:backup` creates? `docs/gdpr.md:48` already wants a schedule.
4. **Exposed-endpoint controls:** is a Neon IP allowlist / restricted egress configured for the data store? (Checklist item that cannot be tested from here without settings access.)
5. **CI `secrets.DATABASE_URL` target** (§21 carry) — determines how the D-01 replay check can be built.
6. **M-05 operator decision** (carried) — now sequenced: **D-05 role split first**, policies only make sense afterwards.
7. **M-06** (carried §7): unscoped-helper recurrence scan — `authz-remediation.test.ts` extension still open.
8. **M-07** (carried §7): Stripe `?businessId=` vestige cleanup.

## Operator actions

1. **Approve §8 fix batch** (per-section approval convention): D-02 (`&&` + `directUrl` + host URL check) is a two-line change; D-03 (SetNull migration + audit-before-delete); D-04 (atomic increment ×2 + comment); D-06 (delete dead field). D-01/D-05 need a planned work session (baseline regeneration / role split) — not drive-by commits.
2. Confirm open questions 1–3 (host URL shape, DATABASE_URL target branch, backup automation) — all are settings inspections, no code.
3. Schedule `db:backup` (or enable Neon PITR) per `docs/gdpr.md` before the next destructive operation.
4. Keep S-02 rotation and §5 fix approvals on the §4/§5 backlogs — untouched by this section.
5. When M-05 is decided, start from D-05's role split — do not write policies against `neondb_owner`.

## Threat-model cross-check

- **TB-6 (app → Neon, no RLS):** unchanged as a design, now *live-verified* (0 RLS tables) and *widened* by D-05 (`BYPASSRLS` owner role = the boundary has no depth and no future depth without a role split).
- **T15 (insider with DB access):** consequences enumerated — D-07 (plaintext Google tokens), capability tokens raw at rest (inventory), audit erasure path (D-03), owner-role DDL (D-05). All remain "P3 — residual, documented" unless the operator picks them up.
- **§5 A-03:** re-verified as the app's only raw-SQL site; still fail-closed; no new injection sinks for §10 to worry about beyond the structured-API surface (§10 re-tests independently).
- **§7 M-01…M-04 fixes:** unaffected (no code touched); unique-index/FK backstops that those fixes rely on were confirmed live here.
