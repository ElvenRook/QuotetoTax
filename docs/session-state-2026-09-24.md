# Session State — 2026-09-24 (Security Audit)

> **NO SECRETS IN THIS FILE.** Previous session-state (`docs/session-state-2026-09-19.md`,
> deleted) leaked a Resend key + a user password into git history — that is audit
> finding S-01/S-02. Never store key/password/token *values* here; reference
> locations (Railway env, `.env`, audit reports) instead.

Carries forward `docs/session-state-2026-09-23.md` (sections 4–6 detail lives there).

## Mission & workflow

Work through `docs/Master Security Audit.md` one section at a time. User says
**"go"** to start each section; produce an evidence-based report per the §29–31
rules (evidence → finding ID + severity + status + exploitability → §30-format
details → verified-clean inventory → safety-gate log → open questions → operator
actions). Reports live in `docs/audit/NN-topic.md`. Fix approvals are per-section,
explicit ("User approves M-0x …"); then split into one commit per finding group,
run gates, push.

## Safety gate (§0) — non-negotiable

- Local/read-only by default; never intrusive-test production without explicit auth.
- **Never print secret values** anywhere (reports, commands, output) — booleans/counts only.
- Prod-unsafe tests: mark "Not Executed — Production Safety Restriction".
- Smallest reversible changes; re-run gates after fixes.
- **Never commit** unless explicitly asked. When staging a subset of a dirty tree,
  stage by explicit path (never `git add -A`) — but note: on 2026-09-24 the user
  explicitly ordered *all* pending changes committed/pushed (commit `f596ff5`,
  which included `.agents/skills/*`, `skills-lock.json`, `start-app.mjs`). Re-confirm
  before sweeping again.

## Repo facts

- Root `D:\Quotation-Master\quotation-master`; `main` → `https://github.com/ElvenRook/QuotetoTax.git` (private — unauthenticated fetch 404s).
- Railway auto-deploys; prod `https://quotetotax.com`. Stack: Next.js 16 proxy (`src/proxy.ts`), better-auth 1.7.2, Prisma/Neon (88 models, **no RLS**), Stripe Connect, 218 route files; four identity rails (`qtt_*`, portal, 192-bit share tokens, `qm_live_*`).
- Tenant model: `businessId` via `requireOrg()` (`src/server/org.ts`) + house pattern `findFirst({ id, businessId }) → 404`; no database-level isolation (M-05 open question: RLS vs documented app-only).
- Gates: `npm run lint` → `npm run typecheck` → `npm run test` (baseline 1390/100 → §4 fixes 1398/102 → §6 fixes 1426/103 → §7 fixes 1456/106 → §8 fixes 1465/108 → **§9 fixes = 1503/111, all green 2026-09-24** → **§10 fixes = 1530/115, all green 2026-09-24** → **§11 fixes = 1579/121, all green 2026-09-24**). `npm run security:secrets` = `gitleaks detect --no-banner --redact`; gitleaks also runs as pre-commit hook (clean on all 2026-09-24 commits).
- Test convention: **explicit `import { describe, it, expect, vi } from "vitest"`** in every test file (typecheck fails otherwise) despite `globals: true`. `restoreMocks: true` → re-set `$transaction` impl in `beforeEach`; Prisma mocks receive `{ data: … }`; `vitest.setup.ts` mocks `server-only`.
- Migration history: **since 2026-09-24 (§8 D-01)** `prisma/migrations/` is a PG baseline (`20260812122210_init` regenerated from schema) + hand-written PG migrations — P3006 gone; `migrate diff --from-schema-datasource --to-schema-datamodel --script` for new migrations. Datasource has `directUrl = env("DATABASE_URL_DIRECT")` (§8 D-02) — provisioned in local `.env`, CI, tests, e2e, Railway boot-export.
- Password hashing = plain salted scrypt (`@better-auth/utils`), **secret-independent**; `BETTER_AUTH_SECRET` rotation kills sessions + breaks OAuth/integration AES-GCM decrypt (`src/server/oauth.ts:19-21`) but never invalidates password hashes (S-08).

## Progress

| Section | Report | Status |
|---|---|---|
| 2 Recon | `docs/audit/02-project-reconnaissance.md` | done |
| 3 Threat model | `docs/audit/03-threat-model.md` | done |
| 4 Secrets & config | `docs/audit/04-secrets-and-configuration.md` | done + fixes pushed |
| 5 Authentication | `docs/audit/05-authentication.md` | done — A-01…A-14 report-only (user declined fixes 2026-09-23) |
| 6 Authorisation | `docs/audit/06-authorisation.md` | done — R-01…R-10, R-14 fixed; R-11/R-12/R-13 documented (product call); report+fixes pushed in `f596ff5` |
| 7 Multi-tenant isolation | `docs/audit/07-multi-tenant-isolation.md` | **done 2026-09-24 — M-01…M-04 fixed & pushed; M-05/M-06/M-07 open** |
| 8 Database security | `docs/audit/08-database-security.md` | **done 2026-09-24 — D-01…D-07 fixed locally (gates 1465/108 green); prod surgery + push AWAIT user approval; A-03/M-05 carried** |
| 9 API security | `docs/audit/09-api-security.md` | **done 2026-09-24 — AP-01…AP-06 report + fixed & pushed (`6899cd4`); gates 1503/111 green; A-09/R-07/M-05/A-* carried; inventory `_endpoint-inventory.tsv` (218 routes); prod redeployed + healthy** |
| 10 Input validation & injection | `docs/audit/10-input-validation-injection.md` | **done 2026-09-24 — IV-01…IV-05 report + fixed & pushed (`773d3d0`); gates 1530/115 green (+27 tests: csv-escape, sms-schemas, request-size, ics); OQ-2 resolved in IV-04 fix; A-03/AP-04/AP-03/M-05 carried; verified-clean inventory covers SQLi/NoSQLi/cmd/shell/template/XSS/LDAP/XPath/path/SSRF/header/CRLF/deserialisation/prototype-pollution/allowlist/max-size** |
| 11 XSS/CSRF/CORS/browser | `docs/audit/11-xss-csrf-cors-browser-security.md` | **done 2026-09-24 — BS-01…BS-06 report + fixed & pushed (`c214cf1`); gates 1579/121 green, +49 tests: origin-check, auth-trusted-origins, security-headers, stripe-return-url, client-api content-type; local adversarial probes green (foreign-Origin POST→403, same-origin/no-Origin pass, sweep GET→405, COOP+X-XSS-Protection on wire); BS-07 CSP reporting / BS-08 Trusted Types deferred (documented); A-03/F19/F20 carried** |

## Section 7 findings — status (2026-09-24)

| ID | Sev | Topic | Status |
|---|---|---|---|
| M-01 | Med | Recurring-invoice update wrote `clientId` without tenant check → cross-tenant client PII leak through `RECURRING_INCLUDE` joins (PoC executed) | **Fixed** — `recurring-invoices.ts` update validates `findFirst({id,businessId,deletedAt:null})→404` in-tx (mirrors create); null-clear skips lookup |
| M-02 | Med | Calendar `assignedToId`/`quotationId` unvalidated → foreign user-name leak via list join + cross-tenant notification injection (PoC executed; invoice/quotation `assignedTo` paths dormant — schemas strip field) | **Fixed** — create/update validate assignee org-`Member` + quotation `{id,businessId}` → 404; `updateEventStatus` notify filtered via `member.findMany`; `notifyAssignedUser` membership guard; dormant `updateQuote`/`updateInvoice` connects guarded; dormancy asserted in `validators.test.ts` |
| M-03 | Low | Supplier-bill FKs: update validated none of `supplierId`/`poId`/`jobId`; create missed `poId`/`jobId` (create `supplierId` was fine) (PoC executed) | **Fixed** — all three `{id,businessId}→404` on create+update, null clears allowed (R-08 pattern) |
| M-04 | Low | Certificate `clientId`/`quotationId` unvalidated on create+update (static) | **Fixed** — same pattern; client also `deletedAt:null` |
| M-05 | Info | No RLS — app-layer isolation only | Open (operator decision: RLS vs documented app-only) |
| M-06 | Info | Unscoped helper functions + userId-only notification feed design | Open (follow-up: extend `authz-remediation.test.ts` scan) |
| M-07 | Info | Stripe `?businessId=` vestige in callback URLs | Open (cleanup commit) |
| A-03 | Med | Carried from §5 — OAuth state never compared, SQLite-dialect raw SQL on PG → connect dead, fail-closed | Open (needs Prisma rewrite + value check) |

Regression tests: `tests/unit/recurring-invoices.test.ts` (M-01 describe),
`tests/unit/calendar-tenant.test.ts` (M-02, 11 cases),
`tests/unit/supplier-bills.test.ts`, `tests/unit/certificates.test.ts`,
`validators.test.ts` dormancy block. Full suite after fixes: **1456/106 green**.

## Section 8 findings — status (2026-09-24)

| ID | Sev | Topic | Status |
|---|---|---|---|
| D-01 | Med | Migration history is SQLite-dialect over PG provider — files not replayable (live proof: `to_regtype('datetime')=NULL`, `createdAt`=timestamp, ledger 55/55 baselined); `migrate dev` P3006 permanent | **Fixed (local, 2026-09-24)** — single PG baseline `20260812122210_init` regenerated `--from-empty --to-schema-datamodel` (81 tables/30 enums, pure `TIMESTAMP(3)`); 53 obsolete folders deleted; kept `20260923090000` + new `20260924120000_audit_event_document_set_null`; scratch `migrate deploy` + `status` green on `?schema=qtt_t_ledger_rehearsal`. **Prod `_prisma_migrations` surgery DONE 2026-09-24** (ledger JSON dump → `backups/prisma-migrations-ledger-20260924-121314.json`; deleted 53 obsolete rows, re-resolved init checksum, `migrate deploy` applied set_null, `migrate status` up to date; FK `confdeltype=n` verified ×2). Neon `db:backup` snapshot FAILED (`snapshots limit exceeded`) — operator: free a snapshot slot |
| D-02 | Low | `railway.toml` `migrate deploy;` swallows failures; no `directUrl`; local `DATABASE_URL` is `-pooler` (DDL-over-pooler footgun) | **Fixed (local, 2026-09-24)** — `&&` + boot-export of `DATABASE_URL_DIRECT` (sed `-pooler.`→`.`); `directUrl = env("DATABASE_URL_DIRECT")` in schema; provisioned in `.env`, `.env.example`, `vitest.setup.ts`, `test-db.ts`, `playwright.config.ts`, `e2e-setup.ps1`, CI (both jobs derive); regression test `tests/unit/deploy-config.test.ts`. Operator: set `DATABASE_URL_DIRECT` in Railway env (boot-export is fallback only) |
| D-03 | Low | `AuditEvent.invoiceId/quotationId` onDelete Cascade + credit-note delete writes audit *after* hard delete → FK-fail swallowed → audit erasure + unrecorded delete | **Fixed (local, 2026-09-24)** — schema → `onDelete: SetNull` ×2; migration `20260924120000_audit_event_document_set_null`; DELETE route writes audit **before** `invoice.delete`; order test `tests/unit/credit-note-delete-audit.test.ts` (3 cases) |
| D-04 | Low | quoteSeq/invoiceSeq non-atomic read-modify-write (stale "single-writer SQLite" comment); unique indexes are the only backstop (live-verified) | **Fixed (local, 2026-09-24)** — atomic `{ increment: 1 }` + P2025→404 in `createQuoteDraft`, `copyQuoteToDraft`, `nextInvoiceNumber`; stale comment removed; `quote-flow.test.ts` updated to assert increment shape |
| D-05 | Low | App role `neondb_owner` = BYPASSRLS+CREATEROLE+CREATEDB — over-privileged **and blocks M-05 RLS permanently until role split** | **Script+runbook only (2026-09-24)** — `scripts/split-db-roles.ts` (prints catalog-driven GRANT SQL, never executes, never prints passwords) + `docs/playbook/database-roles.md`. Live cutover = operator action (after `db:backup`) |
| D-06 | Info | `env.databaseUrl` dead `file:./dev.db` fallback (0 consumers; P1012 fail-closed) | **Fixed (2026-09-24)** — field deleted; regression asserts in `tests/unit/env.test.ts` |
| D-07 | Info | Google `Account` OAuth tokens plaintext vs AES-GCM integration tokens | **Fixed (docs, 2026-09-24)** — SECURITY.md Database layer row documents the at-rest split + accepted boundary |
| A-03 (§5) | Med | carried — only `$executeRawUnsafe` site; SQLite dialect fail-closed; state never compared | Open (§5 unapproved batch) |
| M-05 (§7) | Info | carried — live-confirmed 0/82 RLS tables; sequencing now D-05 first | Open (operator decision, after D-05 live cutover) |

**Gates after fixes (2026-09-24):** lint ✅ · typecheck ✅ · **test 1465/108 green** (baseline 1456/106 + 9 new tests: D-06 ×2, D-02 ×4, D-03 ×3). Scratch ledger rehearsal ✅ (3 migrations apply clean, status up to date). Also fixed pre-existing typecheck failure: `scripts/test-bacs-workflow.ts` was a non-module whose global `main` collided (added `export {}`). Plan: `docs/plan-2026-09-24-sec8-fixes.md`.

**Surgery + commits approved and executed (2026-09-24):** prod ledger repaired (see D-01 row); seven commits staged by finding group (D-06, D-04, D-01+D-03, D-02, D-05, D-07, docs) — pushed. **Tracked operator follow-ups:** (1) ~~`DATABASE_URL_DIRECT` in Railway~~ **done 2026-09-24** (pooler workaround — true non-`-pooler` blocked on Neon direct path from Railway; see §9 deploy section), (2) §8 OQ 1–3 — Railway `DATABASE_URL` pooled?; local `DATABASE_URL` = production branch?; Neon PITR/backup automation?, (3) free a Neon snapshot slot (limit hit today; only the ledger JSON dump exists as today's backup).

DB-layer verified clean: no SQLi sinks (4 raw sites static/parameterized), zero functions/triggers/definers (live), 187 FKs + document-number uniques live, dedupe migrations scoped, restore confirm-gate, guarded purge/cleanup scripts, TwoFactor.verified default traced safe. §8 report has full inventory, safety-gate log (replay PoC NOT executed — ledger-pollution risk), 8 open questions (Railway URL shape, DATABASE_URL=prod?, backup automation, Neon allowlist, CI DB target…).

## §9 fix series + prod deploy recovery (2026-09-24)

**Committed & pushed:** `6899cd4` `fix(security): section-9 API security fixes AP-01..AP-06` (92 files: source fixes, 3 unit-test files, AP-03 codemod, report, inventory TSV, session state). Gates green pre-push: lint · typecheck · test **1503/111**.

**Railway deploy diagnosis (after push):** auto-deploy failed twice.

| Deploy | Commit | Error | Root cause |
|---|---|---|---|
| `c21fb93b` | `2ff213e` (pre-§9, post-D-02) | **P1012** `Environment variable not found: DATABASE_URL_DIRECT` | D-02 added `directUrl = env("DATABASE_URL_DIRECT")` to `prisma/schema.prisma:13`; Railway env never had the var (boot-export startCommand not applied — dashboard overrides to `npx prisma migrate deploy && next start`) |
| `ae4d5798` | `6899cd4` | **P1001** can't reach `ep-…neon.tech:5432` (direct/unpooled host) | After var was set to unpooled value: Railway container cannot route to Neon **direct** host. Matches [railwayapp/cli#907](https://github.com/railwayapp/cli/issues/907) — dual-stack Neon host, IPv6 `ENETUNREACH` in Railway, Prisma no IPv4 fallback. Local TCP to both direct + pooler succeeds; Railway historically only ever reached **pooler** (pre-D-02 deploys used pooled `DATABASE_URL`). Pooled vs unpooled Neon passwords differ. |

**Recovery applied (Railway env only, no code change):**
1. `DATABASE_URL_DIRECT` set to same value as `DATABASE_URL` (pooler host Railway can reach) — booleans only, values never printed.
2. `NODE_OPTIONS=--dns-result-order=ipv4first` set for future direct connects.
3. Redeploy `6899cd4` → **SUCCESS** `e821f6c2` (13:36 +01:00). Migrate used pooler, 3 migrations found, none pending; Next started; healthcheck passed.

**Verified live:** `GET /api/health` → 200 `{"status":"ok"}`; `GET /api/v1/health` → 200 `{"status":"ok","db":"up"}`.

**Config-drift residuals (documented, not blocking):**
- Railway dashboard `startCommand` = `npx prisma migrate deploy && next start` **overrides** `railway.toml:2` boot-export of `DATABASE_URL_DIRECT` (sed `-pooler.`→`.`). Property mapping exists but effective manifest uses the plain command.
- `healthcheckTimeout` in `railway.toml` (`600`) resolves to **`null`** in serviceManifest (Railway default ~5m used).
- Migrate therefore runs over **pooler** (D-02 DDL-footgun residual) until true direct path works from Railway — needs Neon IP allowlist (§8 OQ 4) or IPv4-only direct hostname / Railway IPv6 egress fix.
- Non-fatal boot log: `Invalid Sentry Dsn` (GlitchTip URL shape) — carried §18/`SENTRY_DSN` open question.
- Railway CLI deprecation warning: Config as Code (`railway.toml`) deprecated → prefer `.railway/railway.ts` by 2026-12-01.

**Known leaked-into-transcript note:** an earlier `railway variables` table dump printed secret *values* into the session transcript (DB passwords, `BETTER_AUTH_SECRET`, `EMAIL_PASS`, `OPENAI_API_KEY`). Not written to any file; do not re-run table dumps. Consider rotation if transcript is retained (ties to S-01/S-02).

## Commits this session

> §8 fix series committed and pushed 2026-09-24 (one group per finding).
> §9 fix series (AP-01…AP-06) **committed + pushed `6899cd4`**; prod redeployed healthy same day.
> §10 fix series (IV-01…IV-05) **committed + pushed `773d3d0`** (36 files, gitleaks clean; Railway auto-deploy triggered by push).

Prior (already on origin/main through `f596ff5`):

- `3959de0` fix(security): validate clientId on recurring invoice update (M-01)
- `d4e5509` fix(security): tenant-validate calendar assignment FKs and notify guards (M-02)
- `1efd2c5` fix(security): validate supplier bill supplier/po/job FKs (M-03)
- `df7a9e4` fix(security): validate certificate client/quotation FKs (M-04)
- `840f08c` docs(audit): section-7 multi-tenant isolation report with remediation status
- `f596ff5` fix(security): apply section-6 authorisation fixes; add audit reports 05-06 (sweeps remaining §6 worktree: R-01…R-14, reports 05/06, session-state 09-23, neon skills refresh + lock hashes, `start-app.mjs`)

§8 series (2026-09-24):

- `191dd51` fix(security): remove dead env.databaseUrl SQLite fallback (D-06)
- `cfb9469` fix(security): atomic quoteSeq/invoiceSeq increments (D-04)
- `c93413c` fix(security): PG migration baseline + AuditEvent SetNull (D-01, D-03)
- `6ac5933` fix(security): fail-closed deploys + DATABASE_URL_DIRECT provisioning (D-02)
- `5614410` feat(security): role-split SQL generator + runbook (D-05)
- `d9cdfe4` docs(security): document at-rest OAuth token split (D-07)
- `a986336` docs(audit): section-8 database security report, fix plan, session state (+ `export {}` on `scripts/test-bacs-workflow.ts`)
- session-state surgery/operator-follow-up amendment

§9 series (2026-09-24):

- `6899cd4` fix(security): section-9 API security fixes AP-01..AP-06 (92 files; pushed; Railway auto-deploy recovered → `e821f6c2` SUCCESS)

## Open items carried forward

- **S-02 rotation still OPEN** (user confirmed "not yet" 2026-09-23; location: §4 report S-02 + `scripts/inspect-test-users.ts` PROTECTED list).
- **§5 fixes unapproved** (user deferred 2026-09-23): A-01 Turnstile path, A-02 idle timeout, A-03 OAuth state (also M-07-adjacent), A-04 backup codes, A-05 email bomb, … (full table in `session-state-2026-09-23.md`).
- §6 product calls: R-09 remaining matrix normalization, R-11 invitations visibility, R-12 server-side settings gates, R-13 `can()` short-circuit.
- §7 open: M-05 RLS decision (now sequenced **after D-05 role split**); M-06 unscoped-helper scan; M-07 Stripe vestige cleanup.
- §8 open: **fixes D-01…D-07 landed** (committed + pushed; prod ledger repaired). Carried: CI empty-PG replay job (blocked OQ 5), D-05 live role cutover (operator runbook), M-05 RLS decision (after D-05 cutover).
- §9 open: **AP-01…AP-06 report + fixed + pushed `6899cd4` + prod healthy** (user: "make a plan, then fix them all" 2026-09-24). Gates: **lint ✅ · typecheck ✅ · test 1503/111 green** (baseline 1465/108 + 38 new tests: webhook-ssrf, api-key-scopes, certificate-pagination). Sweeps post-fix: `mutating_handlers_without_rl=0`, `no_zod_request_body=0`. Residuals carried: A-09 (in-memory limiter), dashboard startCommand drift, migrate-over-pooler until Neon direct path fixed from Railway (§8 OQ 4).
- §10 open: **IV-01…IV-05 reported + FIXED + pushed `773d3d0` 2026-09-24** (`docs/audit/10-input-validation-injection.md`, statuses flipped + applied-fix notes in report). Gates after fixes: **lint ✅ · typecheck ✅ · test 1530/115 green** (baseline 1503/111 + 27 new tests: `csv-escape`, `sms-schemas`, `request-size`, `ics`). Fixes: IV-01 hardened shared `csvEscape` (formula-prefix + number-aware `'` guard) + routed 6 hand-rolled sites; IV-02 `intParam` max-option + recurring-generated `limit`/`page` clamps + certificates `expiringWithinDays` sentinel-400/clamp + `take`/`skip` via `intParam`; IV-03 schemas extracted to `validators.ts` (`shareUrl` removed — routes always `createShareLink`, `.max(64)` numbers, E.164 `to` via `toE164`+regex; OQ-4 DB length limit still open); IV-04 `requireContentLength` before `formData()` in all 8 multipart routes + cert-upload check-order fix + cert-create metadata Zod validation + **proxy multipart exemption from 2MB cap (OQ-2 resolved — was breaking legit 10–20MB uploads)**; IV-05 `icsEscape` extracted to `src/lib/ics.ts` with CR normalisation. Also updated: `floor-plans.test.ts` mirror → real import, `cis.test.ts` expectations (conditional quoting). Carried: A-03, AP-04 (re-verified `no_zod_request_body=0`), AP-03/A-09, M-05, A-05 (email-side sibling).
- §11 open: **BS-01…BS-06 reported + FIXED + pushed `c214cf1` 2026-09-24** (`docs/audit/11-xss-csrf-cors-browser-security.md`; user approved "Full pass: audit + report + fix", then "git-push"). Gates after fixes: **lint ✅ · typecheck ✅ · test 1579/121 green** (baseline 1530/115 + 49 new tests: `origin-check`, `auth-trusted-origins`, `security-headers`, `stripe-return-url`, extended `client-api`). Fixes: BS-01 `trustedOrigins` http-twin + LAN gated via new `src/lib/trusted-origins.ts` `buildTrustedOrigins`; BS-02 proxy origin check on unsafe methods via new pure `src/lib/origin.ts` (`isWriteMethod`/`isTrustedWriteOrigin` — absent Origin passes for Stripe webhook/cron/API clients; 403 body `Cross-origin request blocked.`) + `clientApi` defaults `Content-Type: application/json` for string bodies (readJson enforcement deliberately deferred — ~15 text/plain callers, OQ-5); BS-03 `recurring-invoices/sweep` GET→POST + `Dashboard.tsx:70` caller (only remaining write-GET is CRON_SECRET-gated `cron/sweep`); BS-04 Stripe return URLs from `env.appUrl` via new `src/lib/portal-urls.ts` (Origin read deleted); BS-05 `noopener,noreferrer` on last 3 `window.open` sites (now 16/16); BS-06 static headers moved to new `src/lib/security-headers.ts` + `Cross-Origin-Opener-Policy: same-origin` + `X-XSS-Protection: 0`. Local adversarial probes executed (dev server :3000): foreign-Origin POST → **403**, same-origin Origin POST → passes gate (405 no-handler), no-Origin POST → passes, sweep GET → **405**, response headers show COOP + X-XSS-Protection. BS-07 CSP reporting / BS-08 Trusted Types = **deferred (documented)** — operator decisions OQ-3/OQ-4. Carried: A-03, F19, F20.
- Open questions across reports: Railway `DATABASE_URL` pooled? + is local `DATABASE_URL` = production branch? (§8 OQ 1–2, also gates e2e-setup safety); Neon PITR/backup automation (§8 OQ 3); Neon IP allowlist (§8 OQ 4); CI `secrets.DATABASE_URL` target (§21/§8 OQ 5); Railway `SENTRY_DSN` set? (§18); Turnstile keys on Railway? (A-01/A-05 residual); `trustedProxies`/XFF (A-09); host log query-string retention (A-10); full Railway env inventory (§21).
- S-01: key rotated but still in git history until optional `git filter-repo`.
- Operator: review `TeamMemberPermission` rows for unexpected grants (R-01).

## First actions for next session

1. **Operator follow-ups (tracked by request):** (a) ~~set `DATABASE_URL_DIRECT` in Railway env~~ **DONE 2026-09-24** — currently = pooler URL (Railway-reachable workaround); true non-`-pooler` value blocked on Neon direct-path from Railway (§8 OQ 4 / IPv6 issue #907). Prefer fixing allowlist/IPv4 then switch var back to unpooled. (b) answer §8 OQ 1–3 (Railway `DATABASE_URL` pooled?; does local `DATABASE_URL` = production branch?; Neon PITR/backup automation?); (c) free a Neon snapshot slot — `npm run db:backup` failed today with `snapshots limit exceeded`; only `backups/prisma-migrations-ledger-20260924-121314.json` exists as today's pre-surgery dump. (d) reconcile Railway dashboard `startCommand`/`healthcheckTimeout` with `railway.toml` (or migrate Config as Code → `.railway/railway.ts` before 2026-12-01).
2. Verify: `git status` clean, HEAD = `6899cd4`, `git log origin/main..` empty; optional `npx prisma migrate status` → up to date; prod `/api/health` + `/api/v1/health` green.
3. ~~Commit/push §10 fixes~~ **DONE 2026-09-24 — `773d3d0` pushed** (single series commit, explicit-path staging, gitleaks clean, gates 1530/115 green pre-push). Post-push operator check: one >2MB multipart upload smoke test (OQ-2 fix); watch Railway auto-deploy (history of P1012/P1001 failures — recovery env vars already set). ~~Next section on user **"go"**: §11~~ **§11 DONE 2026-09-24 — report + BS-01…BS-06 pushed `c214cf1` (gates 1579/121, probes green, gitleaks clean)**. Railway auto-deploy of `c214cf1` in progress — post-push checks: prod `/api/health` green; `curl -I https://quotetotax.com/` shows `Cross-Origin-Opener-Policy: same-origin` + `X-XSS-Protection: 0` (operator); a portal Stripe-Checkout test still redirects correctly (BS-04 URL source change). Next section on user **"go"**: §12 (check `Master Security Audit.md` for topic/line range).
4. D-05 live role cutover only on fresh explicit approval (runbook `docs/playbook/database-roles.md`; after a real `db:backup` succeeds); M-05 RLS sequenced after that cutover.
