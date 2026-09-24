# Plan — §8 Database Security fixes (run 2026-09-24)

> Created 2026-09-24. Self-contained: a cold session can execute this end-to-end.
> Report: `docs/audit/08-database-security.md` (D-01…D-07). Session-state: `docs/session-state-2026-09-24.md`.
> Baseline at start: HEAD `f596ff5`, suite **1456/106 green**, tree = two untracked §8 docs only.
> Carried/out of scope: A-03 (§5 OAuth raw SQL), M-05 (RLS — gated on D-05).

## Where we are

- §8 report written; user asked for a fix plan covering all §8 findings; this is that plan.
- Findings: D-01 (Med, non-replayable SQLite-dialect migrations), D-02 (Low, `;` + no `directUrl`), D-03 (Low, audit cascade + post-delete audit FK-fail), D-04 (Low, non-atomic seq), D-05 (Low, over-privileged role — script/runbook only), D-06 (Info, dead `env.databaseUrl`), D-07 (Info, at-rest doc note).
- **No commits/push until explicitly approved.** Stage by explicit path, never `git add -A`. Never print secret values.

## Critical ordering (do not reorder)

1. D-06 → D-04 (+tests) — independent code fixes, no schema impact.
2. **D-01 baseline generated from `schema.prisma` *before* the D-03 schema edit** — baseline must match today's live schema (AuditEvent still `Cascade`).
3. D-03 schema edit → derive its migration via `migrate diff --from-schema-datasource --to-schema-datamodel --script` (live still Cascade → new SetNull).
4. Replace the 55 migration folders with: rewritten init baseline + (optionally keep `20260923090000_audit_organization_optional`) + new D-03 folder.
5. D-02 (`&&`, `directUrl`, `DATABASE_URL_DIRECT` provisioning everywhere).
6. D-05 script/runbook, D-07 SECURITY.md note.
7. Scratch-ledger rehearsal on `?schema=qtt_t_*` (direct endpoint).
8. Gates: lint → typecheck → full suite.
9. **Ask user** for: (a) prod `_prisma_migrations` surgery approval, (b) commit/push approval. Surgery must land *before* push (Railway would otherwise try to apply the new baseline against an existing schema and, with `&&`, block boot).

## Steps (in order)

### 1. D-06 — delete dead `env.databaseUrl`
- `src/lib/env.ts:37`: remove `databaseUrl: text("DATABASE_URL") || "file:./dev.db",`.
- `tests/unit/env.test.ts`: add assertion that the exported `env` object has no `databaseUrl` key and no `file:` default anywhere in the module source (read via import or string check of `env` keys).

### 2. D-04 — atomic `quoteSeq`/`invoiceSeq`
- `src/server/quotations.ts` `createQuoteDraft` (~57–98) and `copyQuoteToDraft` (~430–518):
  - Replace `findUnique` → `seq+1` → create → `update quoteSeq` with atomic increment-first:
    ```ts
    const { quoteSeq: seq } = await tx.business.update({
      where: { id: businessId },
      data: { quoteSeq: { increment: 1 } },
      select: { quoteSeq: true },
    }).catch((e) => { if (e?.code === "P2025") throw new ApiError("No business profile found", 404); throw e; });
    const quoteNumber = renderQuoteNumber(settings.quoteNumberFormat, seq);
    // … validate client, create quotation …  (no trailing business.update)
    ```
  - Delete the stale "single-writer SQLite" comment (line 61).
- `src/server/invoices.ts` `nextInvoiceNumber` (122–129): same pattern with `invoiceSeq`, catch P2025 → 404.
- No P2002 retry needed — Postgres row lock on `UPDATE … increment` serialises concurrent creates; unique indexes remain the backstop.
- `tests/unit/quote-flow.test.ts`: update assertions/mocks — `business.update` called with `data: { quoteSeq: { increment: 1 } }, select: { quoteSeq: true }` and resolves `{ quoteSeq: 6 }`; drop reliance on `findUnique` for the seq value. (Only file asserting the old update shape; no test references `nextInvoiceNumber`/`invoiceSeq`.)

### 3. D-01 — PG baseline + folder replacement
- Generate baseline **from current schema (pre-D-03)**:
  ```
  npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
  ```
  → write to `prisma/migrations/20260812122210_init/migration.sql` (keep original folder name so prod ledger surgery is a checksum/name fix, not a rename).
- Curate: confirm SQL is PostgreSQL dialect (`TIMESTAMP(3)`, no `DATETIME`), contains all 88 models.
- Keep `20260923090000_audit_organization_optional` (already PG-dialect; `DROP NOT NULL` is idempotent on an already-nullable column). Delete the other **54** folders.
- Scratch-verify before touching prod: run `prisma db execute` of the baseline into a throwaway `?schema=qtt_t_baseline_rehearsal` on the **direct** endpoint (strip `-pooler`); expect exit 0; drop schema after.
- **Prod ledger surgery (operator-approved, after gates, before push):**
  1. `npm run db:backup` (or full ledger SQL dump to gitignored `backups/`).
  2. `DELETE FROM _prisma_migrations WHERE migration_name <> '20260812122210_init';` (54 rows).
  3. Refresh init checksum: `DELETE` the init row + `npx prisma migrate resolve --applied 20260812122210_init` (computes checksum from the new file).
  4. Rehearse full `migrate deploy` in scratch schema first; only then run surgery on `public`.
- AGENTS.md "Build & Dev Gotchas" item 5: rewrite — P3006 is gone once baseline is PG; note schema truth = `schema.prisma` + migrate.

### 4. D-03 — AuditEvent SetNull + audit-before-delete
- `prisma/schema.prisma:1693,1695`: `onDelete: Cascade` → `onDelete: SetNull` on `quotation` and `invoice` relations (mirror `userId`).
- Derive migration (after step 3's baseline exists, with D-03 schema edit saved):
  ```
  npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script
  ```
  → `prisma/migrations/20260924120000_audit_event_document_set_null/migration.sql` (expected: two `DROP CONSTRAINT`/`ADD CONSTRAINT … ON DELETE SET NULL`).
- `src/app/api/credit-notes/[id]/route.ts` DELETE handler: move `writeAudit(...)` **before** `db.invoice.delete(...)` (audit row written with valid `invoiceId`; delete then SetNulls the reference instead of FK-failing).
- Test: extend `tests/unit/credit-notes.test.ts` — mock `db.invoice.delete` + `writeAudit`, assert audit is called before delete and with `invoiceId: id`.

### 5. D-02 — deploy hygiene + `directUrl`
- `railway.toml:2`:
  ```
  startCommand = "sh -c 'export DATABASE_URL_DIRECT=\"${DATABASE_URL_DIRECT:-$(echo \"$DATABASE_URL\" | sed \"s/-pooler\\././\")}\" && npx prisma migrate deploy && exec next start -p $PORT'"
  ```
  (`;` → `&&`; derive direct URL if Railway hasn't set it; sed replaces `-pooler.` with `.` — matches `test-db.ts` hostname rewrite).
- `prisma/schema.prisma` datasource:
  ```prisma
  datasource db {
    provider   = "postgresql"
    url        = env("DATABASE_URL")
    directUrl  = env("DATABASE_URL_DIRECT")
  }
  ```
- Provision `DATABASE_URL_DIRECT` everywhere `DATABASE_URL` is consumed:
  | Touchpoint | Change |
  |---|---|
  | `.env` (local) | Copy `DATABASE_URL_UNPOOLED` value → `DATABASE_URL_DIRECT` (never print) |
  | `.env.example` | Document `DATABASE_URL_DIRECT` (direct/non-`-pooler` URL for migrations) |
  | `vitest.setup.ts` | If `DATABASE_URL` set and `DATABASE_URL_DIRECT` missing → derive (strip `-pooler.`) |
  | `tests/helpers/test-db.ts` | After rewriting `DATABASE_URL` with `?schema=`, also set `DATABASE_URL_DIRECT` to the same rewritten URL |
  | `playwright.config.ts` | Add `DATABASE_URL_DIRECT: databaseUrl` to `webServer.env` |
  | `scripts/e2e-setup.ps1` | After pooler strip, set `$env:DATABASE_URL_DIRECT = $env:DATABASE_URL` |
  | `.github/workflows/ci.yml` | Job-level step (both jobs): `echo "DATABASE_URL_DIRECT=$(echo "$DATABASE_URL" \| sed 's/-pooler\././')" >> "$GITHUB_ENV"` |
  | Railway env | Operator sets `DATABASE_URL_DIRECT` (non-pooler) — boot-export is fallback |
- Config regression test (new `tests/unit/deploy-config.test.ts` or extend `env.test.ts`): assert `railway.toml` contains `migrate deploy &&`, `schema.prisma` declares `directUrl = env("DATABASE_URL_DIRECT")`.

### 6. D-05 — role-split script + runbook (no live cutover)
- New `scripts/split-db-roles.ts` (or `.ps1`): prints/parameterises the operator SQL — create `qtt_app` role (password prompted, never logged), `GRANT SELECT/INSERT/UPDATE/DELETE` + sequence usage on app tables, revoke `CREATEDB/CREATEROLE/BYPASSRLS` equivalents; leaves `neondb_owner` for migrations via `DATABASE_URL_DIRECT`.
- New `docs/playbook/database-roles.md`: runbook — preconditions, backup, cutover (swap Railway `DATABASE_URL` to app role), rollback, post-check catalog query (role flags all false except expected), note that **M-05 RLS work starts only after this lands**.
- No GRANT/REVOKE executed against the live DB in this run.

### 7. D-07 — SECURITY.md at-rest note
- `SECURITY.md` → Database layer row or a short "At-rest token storage" note under Known gaps: `OAuthConnection`/`IntegrationConfig` AES-256-GCM; better-auth `Account.accessToken/refreshToken/idToken` (Google) plaintext by library design — accepted under TB-6/T15; same class as §4 S-13.

### 8. Scratch ledger rehearsal (before prod surgery)
- On direct endpoint: `DATABASE_URL=…?schema=qtt_t_ledger_rehearsal` → `npx prisma migrate deploy` → expect baseline + D-03 apply cleanly → `npx prisma migrate status` → up to date → drop schema.
- Confirms fresh-DB replay (the whole point of D-01) without touching `public` or the real ledger.

### 9. Gates
```
npm run lint
npm run typecheck
npm run test
```
Expected: suite ≥ 1456 (new tests added); fix any regressions (quote-flow mocks are the known breakage).

### 10. Ask user (single question, after gates green)
1. Approve prod `_prisma_migrations` surgery (backup → delete 54 rows → re-resolve init checksum → verify `migrate status`)?
2. Approve commits (one per finding group: D-06, D-04, D-01+D-03, D-02, D-05, D-07) and push to `main` (surgery first, then push)?
3. Confirm operator will set `DATABASE_URL_DIRECT` in Railway env (boot-export is only a fallback) and answer §8 open questions 1–3 (Railway URL shape, DATABASE_URL=prod?, backup automation).

## File touch list

| File | Change |
|---|---|
| `src/lib/env.ts` | D-06 delete `databaseUrl` |
| `tests/unit/env.test.ts` | D-06 regression |
| `src/server/quotations.ts` | D-04 increment ×2, drop stale comment |
| `src/server/invoices.ts` | D-04 `nextInvoiceNumber` increment |
| `tests/unit/quote-flow.test.ts` | D-04 mock/assertion updates |
| `prisma/schema.prisma` | D-03 SetNull ×2; D-02 `directUrl` |
| `prisma/migrations/**` | D-01 rewrite init, delete 54 folders; D-03 new folder |
| `src/app/api/credit-notes/[id]/route.ts` | D-03 audit-before-delete |
| `tests/unit/credit-notes.test.ts` | D-03 order test |
| `railway.toml` | D-02 `&&` + direct-URL export |
| `.env`, `.env.example` | D-02 `DATABASE_URL_DIRECT` |
| `vitest.setup.ts`, `tests/helpers/test-db.ts`, `playwright.config.ts`, `scripts/e2e-setup.ps1`, `.github/workflows/ci.yml` | D-02 provisioning |
| `tests/unit/deploy-config.test.ts` (new) | D-02 regression |
| `scripts/split-db-roles.ts` (new), `docs/playbook/database-roles.md` (new) | D-05 |
| `SECURITY.md` | D-07 note |
| `AGENTS.md` | P3006 gotcha rewrite; env var list + `DATABASE_URL_DIRECT`; suite count if changed |
| `docs/session-state-2026-09-24.md` | findings status → fixed (at end) |

## Out of scope (deliberately)

- A-03 (§5) — separate approval batch.
- M-05 RLS — sequenced **after** D-05 role split; operator decision.
- Live role cutover / GRANT execution — operator runbook only.
- CI empty-PG replay job — blocked on open question 5 (CI `secrets.DATABASE_URL` target).
- `paymentSeq`/`creditNoteSeq` atomicity — same pattern exists but not named in §8; optional follow-up.
