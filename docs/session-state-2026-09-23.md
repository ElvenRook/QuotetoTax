# Session State — 2026-09-23 (Security Audit)

> **NO SECRETS IN THIS FILE.** Previous session-state (`docs/session-state-2026-09-19.md`,
> deleted) leaked a Resend key + a user password into git history — that is audit
> finding S-01/S-02. Never store key/password/token *values* here; reference
> locations (Railway env, `.env`, audit reports) instead.

## Mission & workflow

Work through `docs/Master Security Audit.md` one section at a time. User says
**"go"** to start each section; produce an evidence-based report per the §29–31
rules (evidence → finding ID + severity + status + exploitability + §30-format
details → verified-clean inventory → safety-gate log → open questions → operator
actions). Reports live in `docs/audit/NN-topic.md`.

## Safety gate (§0) — non-negotiable

- Local/read-only by default; never intrusive-test production without explicit auth.
- **Never print secret values** anywhere (reports, commands, output) — booleans/counts only.
- Prod-unsafe tests: mark "Not Executed — Production Safety Restriction".
- Smallest reversible changes; re-run gates after fixes.
- **Never commit** unless explicitly asked. **Never stage:** `.agents/skills/*`,
  `skills-lock.json`, `start-app.mjs`.

## Repo facts

- Root `D:\Quotation-Master\quotation-master`; `main` → `https://github.com/ElvenRook/QuotetoTax.git` (private — unauthenticated fetch 404s, caps S-01/S-02 at High).
- Railway auto-deploys; prod `https://quotetotax.com`. Stack: Next.js 16 proxy (`src/proxy.ts`), better-auth 1.7.2, Prisma/Neon (88 models, no RLS), Stripe Connect, 218 route files; four identity rails (`qtt_*`, portal, 192-bit share tokens, `qm_live_*`).
- Gates: `npm run lint` → `npm run typecheck` → `npm run test` (baseline was 1390 tests/100 files; after §4 fixes = **1398/102**; after §6 fixes = **1426/103**). `npm run security:secrets` = `gitleaks detect --no-banner --redact` (git-history mode; gitleaks 8.30.1).
- Test convention: **explicit `import { describe, it, expect, vi } from "vitest"`** in every test file (typecheck fails otherwise), even though vitest `globals: true`.
- Migration gotcha: `npm run db:migrate` fails P3006 → `prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` → hand-write folder → `migrate deploy` → `prisma generate`.
- Password hashing = plain salted scrypt (`@better-auth/utils`), **secret-independent**; `BETTER_AUTH_SECRET` rotation kills sessions + breaks OAuth/integration AES-GCM decrypt (`src/server/oauth.ts:19-21`) but never invalidates password hashes (S-08 docs now corrected).

## Progress

| Section | Report | Status |
|---|---|---|
| 2 Recon | `docs/audit/02-project-reconnaissance.md` | done |
| 3 Threat model | `docs/audit/03-threat-model.md` | done |
| 4 Secrets & config | `docs/audit/04-secrets-and-configuration.md` | done **+ fixes applied & pushed** |
| 5 Authentication | `docs/audit/05-authentication.md` | done — A-01…A-14 report-only (user declined fixes 2026-09-23) |
| 6 Authorisation | `docs/audit/06-authorisation.md` | **Report + fixes applied 2026-09-23 — R-01…R-10, R-14 fixed (gates green: lint/typecheck, 1426 tests/103 files); R-11/R-12/R-13 documented (product-call)** |

## Section 6 findings — status (2026-09-23)

| ID | Sev | Topic | Status |
|---|---|---|---|
| R-01 | High | Permission-grant endpoint: no allowlist + self-target → admin self-grants owner-equivalent perms (`team:update` gate) | **Fixed** — `src/lib/rbac-grantable.ts` allowlist, owner-only POST, self-grant 403, 404 on unknown target, TeamSettings `canEditPerms` owner gate |
| R-02 | High | `remove-member` 403 for ALL roles (app roles lack `member` resource; no creator bypass) — no in-app eviction; no user deletion (§5 A-11) | **Fixed** — `member: [create,update,delete]` in `ac` + owner role in `auth.ts`; UI remove button owner-only |
| R-03 | Med | Audit `businessId:null` rows → cross-tenant auth activity + IPs (emails NOT exposed — disproven, userId null) | **Fixed** — `OR: [{businessId}, {businessId:null, userId: caller}]` in `api/audit/route.ts` |
| R-04 | Med | Cross-tenant calendarEvent write via unvalidated `calendarEventId` (`time-tracking.ts:174-193`) | **Fixed** — pre-create `findFirst({id,businessId})` → 404; jobId same; update-path job/quote FK checks |
| R-05 | Med | Cross-org team-member PII read: `getTeamMembers(teamId)` no org check | **Fixed** — `getTeamMembers(teamId, organizationId)` org filter + route team-in-org 404 |
| R-06 | Med | GDPR erasure/export gated `client:read` → any member can irreversibly redact | **Fixed** — erasure `client:delete`, export `client:update` |
| R-07 | Med | 24 methods `requireOrg` without `authorizeOrg` (tax expense DELETE, import providers, integrations GET, sweep, interest, …) — vertical only | **Fixed** — `authorizeOrg` added across all targets; PO-pdf broken call repaired; 4-file allowlist documented (`import/status`, notifications×2, stripe return) + events uses custom session auth |
| R-08 | Med | PO update writes `jobId`/`quotationId` unvalidated (create path validates — update forgot) | **Fixed** — update-path `findFirst({id,businessId})` → 404; null clears allowed |
| R-09 | Low | 3-way matrix drift (MATRIX/auth.ts/routes) + test-email gated `invoice:update` (admin email abuse 5/min) | **Partially fixed** — `email:test` added to owner+admin in both MATRIXs + test-email route; remaining matrix normalization (admin business/settings) = product call |
| R-10 | Low | SSE residuals: no 2FA/mid-stream revalidation, owner-only; **no leak — T9 closed** | **Fixed** — require2fa on connect, per-heartbeat validate closure (session+2FA+emailVerified+ownership), deterministic `orderBy` |
| R-11 | Low | list-invitations membership-only → member sees pending invite emails/roles | Documented (product call) |
| R-12 | Low | Client-only nav filtering; settings pages no server role gate (API enforces) | Documented |
| R-13 | Info | `can()` owner short-circuit accepts any string | Documented |
| R-14 | Info | Client `rbac-utils.ts` MATRIX duplicate — divergence risk | **Fixed** — both MATRIXs exported + deep-equal regression test; admin visibility list synced (admin sidebar nav restored) |

Regression tests added: `tests/unit/authz-remediation.test.ts` (guard coverage, permission-literal drift, MATRIX sync, GRANTABLE exclusions), R-01/R-03/R-05/R-06 cases in `tests/integration/rbac-api.test.ts`, R-04 FK cases in `time-tracking.test.ts`, R-08 FK cases in `purchase-orders.test.ts`, updated `audit.test.ts` + `team-settings.test.tsx` for new scoping/owner-only gates. Gates re-run: lint ✓ typecheck ✓ test **1426/103** ✓.

Threat verdicts: **T1** three exceptions (R-04/05/08); **T7** one vector (R-01), role-column escalation blocked; **T8 closed clean** (portal `clientId+businessId` everywhere); **T9 closed** with residuals (R-10). Guard sweep: 218 routes — 13 public w/ own gate, 8 session-only (all self-scoped), 24 unauthorised among guarded.

§5 scope (Master Security Audit.md:262+): full auth lifecycle — sign-up/in/out,
verification, password create/reset/change, email change, session
create/refresh/expire, recovery, invitations, OAuth, 2FA, trusted device,
concurrent sessions, account deletion; look for bypass, enumeration, stuffing,
rate-limit gaps, fixation, theft, insecure token storage. Build on threat model
TB-2/TB-4 threats T2/T4/T5. Report: `docs/audit/05-authentication.md`.

## Section 5 findings — status (2026-09-23)

| ID | Sev | Topic | Status |
|---|---|---|---|
| A-01 | Med | TURNSTILE_PATHS `/forget-password/email` ≠ real `/request-password-reset` — reset Turnstile/limit/guard dead | OPEN — fix path in `route.ts:23` + RESET_LIMIT key |
| A-02 | Med | Idle timeout skipped by `requireOrg`; refresh (updateAge 24h) rewrites `updatedAt` → gaps >24h revive sessions; "7d absolute" is sliding | OPEN — code-trace confirmed |
| A-03 | Med | OAuth state: value never compared, `$executeRawUnsafe` count-only, SQLite dialect on PG (EXPLAIN → 42601) → connect dead, fail-closed | OPEN — needs Prisma rewrite + value check |
| A-04 | Med | Backup codes generated/promised in UI, no verify path anywhere (client forces 6-digit TOTP) → authenticator loss = lockout | OPEN |
| A-05 | Med | Sign-up dup hook + unauth `/send-verification-email` email-bomb; no per-email caps; guard misses 200-no-cookie | OPEN |
| A-06 | Low | `/auth/accept-invitation` page missing → emailed links 404 (library enforces email match — no hijack) | OPEN (functional) |
| A-07 | Low | `/list-sessions` freshSessionMiddleware → panel errors after 12h; bulk revoke still works (SecuritySettings) | OPEN |
| A-08 | Low | `change-password` live without app complexity rule; no UI; no session revoke default | OPEN |
| A-09 | Low | In-memory limiters; library getIP null on multi-value XFF (no trustedProxies) → shared bucket | OPEN (deploy note) |
| A-10 | Low | Reset/verify tokens in URL query (1h TTL, single-use — accepted) | Documented / accepted |
| A-11 | Info | Account deletion disabled — GDPR erasure ≠ deletion (§25) | Documented |
| A-12 | Info | Email change disabled — no takeover surface | Documented |
| A-13 | Info | freshAge library-only; no app step-up auth | Documented |
| A-14 | Info | `check2fa` duplicated session.ts/org.ts — divergence risk | Documented |

S-13 correction: TOTP secret + backup codes are **encrypted at rest** (better-auth
`two-factor/index.mjs:134-148`, symmetric w/ app secret) — §4 open question
"`TwoFactor.backupCodes` hashed?" answered: **encrypted, not hashed, not
plaintext** (webhook-HMAC half of S-13 still open → §18/§25).

## Section 4 findings — status after remediation (2026-09-23)

| ID | Sev | Topic | Status |
|---|---|---|---|
| S-01 | High | Resend key in session-state doc | **Fixed** — user rotated key in Railway; doc deleted; pointer fixed. Key still in git history until optional `git filter-repo` |
| S-02 | High | Named user's password in same doc | **OPEN — user confirmed 2026-09-23 "not yet" rotated** (email location: report S-02 + `scripts/inspect-test-users.ts` PROTECTED list) |
| S-03 | High | Seed credential `owner@example.com` verifies on prod | **Accepted risk — user decision 2026-09-23 "keep as-is"** (e2e/README depend on the documented constant; formally documented here) |
| S-04 | High | Gitleaks allowlist-only config = scan could never fail | **Fixed** — `[extend] useDefault = true` + allowlist; canary proven; history scan 0 findings; historical path allowlisted until purge |
| S-05 | Med | SMTP `rejectUnauthorized: false` | **Fixed** — gated behind `SMTP_INSECURE_TLS` (default validate) |
| S-06 | Med | No Sentry scrubbing | **Fixed** — `src/lib/error-scrub.ts` wired as beforeSend/Transaction both inits + tests |
| S-07 | Low | `log()` no redaction + false "PII never logged" claim | **Fixed** — key-based redaction + tests; emails in ops fields still logged (documented) |
| S-08 | Low | Key-derivation docs myth (6 sites) | **Fixed** — AGENTS×2, e2e-setup, seed.ts, SECURITY×2 |
| S-09 | Low | Single unversioned AES key `SHA-256(BETTER_AUTH_SECRET)` | Deferred — key-versioning feature (§6/§25 revisit) |
| S-10 | Low | Infra recon in session-state §4–§5 | Fixed (doc deleted) |
| S-11 | Info | cookie.txt / test-ids.txt tracked scratch | Fixed — deleted + gitignored |
| S-12 | Info | CI e2e secret literal | Open — §21 scope (CI `secrets.DATABASE_URL` target question) |
| S-13 | Info | Plaintext TOTP/webhook secrets in DB | **Partially resolved §5:** TOTP/backup codes encrypted at rest; webhook HMAC claim still Open — §18/§25 |

Open questions carried forward (in report): CI `secrets.DATABASE_URL` target (§21);
Railway `SENTRY_DSN` set? (§18, decides S-06 exploitability); ~~`TwoFactor.backupCodes`
hashed?~~ (resolved §5: encrypted); full Railway env inventory (§21);
**new §5:** Turnstile keys set on Railway? (decides A-01/A-05 residual);
Railway single-entry X-Forwarded-For + edge CIDR for `trustedProxies` (A-09);
host access-log query-string retention (A-10).

## Verification evidence available in report §4

- `.env*` never in git (0 objects, all refs); client bundles 0 secret values (98 files).
- Stripe/cron/email-webhook fail-closed + timing-safe; reset/magic tokens never in `EmailRecord`.
- `cookie.txt`/`test-ids.txt` were benign (earlier "historical session cookie" hypothesis disproven).
- Gitleaks A/B/C/D experiment + canary results (see remediation log in report).

## First actions for next session

1. §6 report written; gates green 2026-09-23 (lint ✓, typecheck ✓, test 1398/102 ✓).
2. Operator actions §6: review TeamMemberPermission rows for unexpected grants (R-01);
   DB-eviction runbook until R-02 fixed; product intent needed for R-09/R-11 admin/membership
   questions. S-02 rotation still OPEN; §5 fixes still unapproved (user deferred).
3. On user "go": **§7 Multi-Tenant Isolation Audit** — systematic re-verification of
   R-04/R-05/R-08 class across all 218 routes + portal/share/v1 rails; read Master
   Security Audit.md §7 fully first (lines 349+).
4. Apply §6 fixes (R-01…R-08 priority) when user approves — smallest diffs, regression
   tests per report, gates after.
