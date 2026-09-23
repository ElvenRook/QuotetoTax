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
- Gates: `npm run lint` → `npm run typecheck` → `npm run test` (baseline was 1390 tests/100 files; after §4 fixes = **1398/102**). `npm run security:secrets` = `gitleaks detect --no-banner --redact` (git-history mode; gitleaks 8.30.1).
- Test convention: **explicit `import { describe, it, expect, vi } from "vitest"`** in every test file (typecheck fails otherwise), even though vitest `globals: true`.
- Migration gotcha: `npm run db:migrate` fails P3006 → `prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` → hand-write folder → `migrate deploy` → `prisma generate`.
- Password hashing = plain salted scrypt (`@better-auth/utils`), **secret-independent**; `BETTER_AUTH_SECRET` rotation kills sessions + breaks OAuth/integration AES-GCM decrypt (`src/server/oauth.ts:19-21`) but never invalidates password hashes (S-08 docs now corrected).

## Progress

| Section | Report | Status |
|---|---|---|
| 2 Recon | `docs/audit/02-project-reconnaissance.md` | done |
| 3 Threat model | `docs/audit/03-threat-model.md` | done |
| 4 Secrets & config | `docs/audit/04-secrets-and-configuration.md` | done **+ fixes applied & pushed** |
| 5 Authentication | — | **NEXT (await user "go")** |

§5 scope (Master Security Audit.md:262+): full auth lifecycle — sign-up/in/out,
verification, password create/reset/change, email change, session
create/refresh/expire, recovery, invitations, OAuth, 2FA, trusted device,
concurrent sessions, account deletion; look for bypass, enumeration, stuffing,
rate-limit gaps, fixation, theft, insecure token storage. Build on threat model
TB-2/TB-4 threats T2/T4/T5. Report: `docs/audit/05-authentication.md`.

## Section 4 findings — status after remediation (2026-09-23)

| ID | Sev | Topic | Status |
|---|---|---|---|
| S-01 | High | Resend key in session-state doc | **Fixed** — user rotated key in Railway; doc deleted; pointer fixed. Key still in git history until optional `git filter-repo` |
| S-02 | High | Named user's password in same doc | **OPEN — user must rotate that account's password** (email location: report S-02 + `scripts/inspect-test-users.ts` PROTECTED list) |
| S-03 | High | Seed credential `owner@example.com` verifies on prod | **OPEN — user decision** (changing breaks documented e2e/README constants) |
| S-04 | High | Gitleaks allowlist-only config = scan could never fail | **Fixed** — `[extend] useDefault = true` + allowlist; canary proven; history scan 0 findings; historical path allowlisted until purge |
| S-05 | Med | SMTP `rejectUnauthorized: false` | **Fixed** — gated behind `SMTP_INSECURE_TLS` (default validate) |
| S-06 | Med | No Sentry scrubbing | **Fixed** — `src/lib/error-scrub.ts` wired as beforeSend/Transaction both inits + tests |
| S-07 | Low | `log()` no redaction + false "PII never logged" claim | **Fixed** — key-based redaction + tests; emails in ops fields still logged (documented) |
| S-08 | Low | Key-derivation docs myth (6 sites) | **Fixed** — AGENTS×2, e2e-setup, seed.ts, SECURITY×2 |
| S-09 | Low | Single unversioned AES key `SHA-256(BETTER_AUTH_SECRET)` | Deferred — key-versioning feature (§6/§25 revisit) |
| S-10 | Low | Infra recon in session-state §4–§5 | Fixed (doc deleted) |
| S-11 | Info | cookie.txt / test-ids.txt tracked scratch | Fixed — deleted + gitignored |
| S-12 | Info | CI e2e secret literal | Open — §21 scope (CI `secrets.DATABASE_URL` target question) |
| S-13 | Info | Plaintext TOTP/webhook secrets in DB | Open — §6/§18 scope |

Open questions carried forward (in report): CI `secrets.DATABASE_URL` target (§21);
Railway `SENTRY_DSN` set? (§18, decides S-06 exploitability); `TwoFactor.backupCodes`
hashed? (§6/§25); full Railway env inventory (§21).

## Verification evidence available in report §4

- `.env*` never in git (0 objects, all refs); client bundles 0 secret values (98 files).
- Stripe/cron/email-webhook fail-closed + timing-safe; reset/magic tokens never in `EmailRecord`.
- `cookie.txt`/`test-ids.txt` were benign (earlier "historical session cookie" hypothesis disproven).
- Gitleaks A/B/C/D experiment + canary results (see remediation log in report).

## First actions for next session

1. Confirm §4 fixes pushed (`git log --oneline -8`) and user actions S-02/S-03 status.
2. On user "go": execute §5 per rules — read Master Security Audit.md §5 fully (lines 262+), map auth surfaces (`src/server/auth.ts`, `src/app/auth/*`, `src/app/api/auth/*`, `src/proxy.ts` auth prefixes, portal session, invitation/OAuth routes), evidence-first, write `docs/audit/05-authentication.md`.
