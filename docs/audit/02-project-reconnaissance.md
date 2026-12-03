# Section 2 — Project Reconnaissance (QuotetoTax)

> Evidence-based recon for `docs/Master Security Audit.md` §2. All inspection local & read-only (execution safety gate: LOCAL). Collected 2026-09-23 from the working tree at `main` (`7f708e1`).

## A. Technology inventory

| Layer | Technology | Evidence |
|---|---|---|
| Frontend | React 19.2.8, Next.js 16 App Router (Turbopack), Tailwind v4 | `package.json` |
| Backend | Next.js route handlers (Node runtime) + Edge proxy | `src/proxy.ts`, `src/app/api/**/route.ts` |
| Language | TypeScript strict (ESLint server/client boundary rules) | `tsconfig.json`, `eslint.config.mjs` |
| Edge layer | Next 16 "proxy" (no `src/middleware.ts`) — CSP nonce, x-request-id, stateless request rejection, cookie-presence redirect only | `src/proxy.ts:20-109` |
| Auth provider | better-auth 1.7.2 + Prisma adapter; plugins: `organization` (teams, RBAC), `twoFactor`, `nextCookies`; optional Google OAuth; emailOTP deliberately removed | `src/server/auth.ts:227-283` |
| Database | PostgreSQL (Neon) via Prisma 6.19.3; **88 models**; no RLS (documented deferral) | `prisma/schema.prisma:10-13`, model list |
| Authorisation | Custom RBAC: better-auth `createAccessControl` roles `owner/admin/member` + per-team custom `TeamMemberPermission`, enforced via `authorizeOrg()` | `src/server/auth.ts:40-129`, `src/server/authorize-org.ts` |
| Multi-tenancy | Organization → Business (via `organizationId`) → `businessId` scoping enforced in DAO layer; second tenant axis: team members within org | `src/server/org.ts:64-161` |
| API styles | Session-cookie app API (~218 `route.ts` files under `/api`); versioned API-key API `/api/v1/*` (`Bearer qm_live_*`, SHA-256 hashed at rest, scopes) | `src/server/api-keys.ts`, `src/app/api/v1/auth.ts` |
| Payments | Stripe Connect (`stripe` ^22.6.2) — onboarding + inbound webhook | `src/app/api/stripe/*`, `src/server/stripe/` |
| Email | nodemailer SMTP / Resend HTTP / `e2e` stub via `EMAIL_PROVIDER`; `EmailRecord` audit rows; inbound delivery webhooks | `src/server/email.ts`, `email-senders.ts` |
| SMS | Twilio or generic HTTP (`SMS_PROVIDER`) | `src/server/sms-transport.ts` |
| AI | OpenAI-compatible provider(s), optional `AI_PROVIDERS` multi-fallback chain; deterministic offline fallback (`OFFLINE_MODEL`); JSON-schema-validated outputs, **no tool calling**; per-biz privacy mode forces offline | `src/app/api/ai/route.ts`, `src/server/ai/` |
| File storage | Local filesystem `STORAGE_DIR` (default `./data/attachments`), traversal-guarded; org logo stored as DB BLOB; no S3/CDN | `src/server/storage.ts` |
| Cron | External scheduler → `GET /api/cron/sweep` gated by `CRON_SECRET` (constant-time compare), idempotent | `src/app/api/cron/sweep/route.ts` |
| Rate limiting / abuse | In-memory (single-instance): `rate-limit.ts` + escalation ladder `security-guard.ts` + stateless proxy rejections + optional Cloudflare Turnstile | `src/server/rate-limit.ts`, `security-guard.ts` |
| Monitoring | Structured JSON logs (`src/lib/log.ts`) + `AuditEvent` table; GlitchTip/Sentry via `@sentry/nextjs` (`SENTRY_DSN`); HetrixTools uptime (external) | `SECURITY.md`, `docs/playbook/alerting.md` |
| Hosting | **host** (`the old host start file`: `prisma migrate deploy; next start`, healthcheck `/api/health`); **Neon** Postgres (EU, `-pooler` + direct endpoints); prod origin `https://quotetotax.com` | `the old host start file`, `start.sh`, `.env` (host redacted) |
| CI/CD | GitHub Actions: `ci.yml` (lint → typecheck → test → npm audit; separate e2e job, 6 browser projects), `security.yml` (gitleaks + `npm audit --audit-level=high --omit=dev`), `dependabot.yml` | `.github/workflows/*` |
| Containers | **None** — host runs the Node process directly (no Dockerfile) | repo root |
| Secrets strategy | Server-only env via `src/lib/env.ts` (`server-only` import); `.env*` gitignored except `.env.example`; **zero** `NEXT_PUBLIC_*` secrets by design | `src/lib/env.ts:1-7`, `.gitignore` |
| Dependency mgmt | npm + lockfile; `overrides` pins `fast-uri`; `allowScripts` allowlist for postinstall (prisma/esbuild/sentry) | `package.json:91-102` |
| Tests | 100 unit/integration files (1,390 tests, Vitest) incl. tenant-isolation suite; 10 Playwright e2e specs × 6 browsers | `tests/`, `vitest.config.mts` |

## B. Where the security-sensitive code lives

| Concern | Location |
|---|---|
| Edge enforcement, CSP, request rejection | `src/proxy.ts`, `src/lib/csp.ts` |
| Session guards (DB-verified) | `src/server/session.ts` (`requireUser`, `requireApiUser`, idle timeout, email-verified, 2FA) |
| Org/tenant resolution | `src/server/org.ts` (`requireOrg` → `OrgContext.businessId`), `src/server/business-id.ts` |
| RBAC | `src/server/rbac.ts`, `src/server/authorize-org.ts`, roles in `src/server/auth.ts` |
| Auth config (passwords, sessions, OAuth, 2FA, org invites) | `src/server/auth.ts` |
| Auth route wrapper (guard/Turnstile/complexity/rate-limit/audit) | `src/app/api/auth/[...all]/route.ts` |
| Portal (separate identity system) | `src/server/portal-auth.ts`, `client-auth.ts`; cookie `qtt.portal-session`; magic-link only |
| Public share links (capability tokens) | `src/server/shares*.ts`, page `/s/[token]` |
| API keys (v1) | `src/server/api-keys.ts`, `src/app/api/v1/auth.ts` |
| Inbound webhooks | `src/app/api/stripe/webhook/` (Stripe signature), `email/webhook` + `email/webhook/resend` (`WEBHOOK_SECRET`, Bearer/Basic, constant-time), `cron/sweep` (`CRON_SECRET`) |
| Outbound webhooks | `src/server/webhooks.ts` (HMAC signing via `createHmac` — verify details §13) |
| File upload / download | `certificates/[id]/upload` (magic-byte sniff, 10 MB), `receipts/[id]/image`, `clients/import` (CSV), `bank-imports`, `business/logo`, `storage.ts` |
| AI | `src/app/api/ai/route.ts` (requireOrg + authorizeOrg + rate limit + guard + single-flight), `src/server/ai/*` |
| Stripe / billing | `src/server/stripe/*` (server-side secret key expected — verify §14) |
| Privacy (GDPR) | `/api/privacy/export`, `/api/privacy/erasure` (requireOrg + rate limit + audit) |
| Audit trail | `src/server/audit.ts` + `/api/audit` (nullable-org fix `12c08a6`, live-verified 2026-09-23) |
| Logging / errors | `src/lib/log.ts`, `src/server/errors.ts`, `src/server/error-reporting.ts` |
| Static security headers | `next.config.ts` (HSTS prod, nosniff, DENY, Referrer-Policy, Permissions-Policy, CORP) |
| Migration state | `prisma/migrations/` (55 incl. `20260923090000_audit_organization_optional`); deploy runs at host boot |

## C. Trust-boundary map

```
                    ┌──────────────────────────────────────────────┐
                    │ Internet (unauthenticated attacker)          │
                    └───────────────┬──────────────────────────────┘
                                    │ HTTPS (host TLS, HSTS)
                    ┌───────────────▼──────────────────────────────┐
         TB-1       │ Edge proxy (src/proxy.ts, Edge runtime)      │
                    │ + x-request-id, CSP nonce, scanner/malformed │
                    │ + cookie-presence redirect (NOT real auth)   │
                    └───┬───────────────┬──────────────────┬───────┘
                        │               │                  │
        TB-2 pages      │    TB-3 APIs  │     TB-4 public  │
   ┌────────────────────▼─┐ ┌────────────▼─────┐ ┌──────────▼─────────────┐
   │ Page guards          │ │ Route handlers   │ │ Public endpoints       │
   │ requireUser/         │ │ requireOrg →     │ │ /auth/* (Better Auth   │
   │ requireOrgPage       │ │ authorizeOrg     │ │  + Turnstile + guard)  │
   │ (session DB check,   │ │ (membership,     │ │ /api/health, /s/[tok], │
   │  emailVerified, 2FA) │ │  role+custom     │ │ /privacy, /terms,      │
   │                      │ │  permissions)    │ │ /api/portal/*, webhooks│
   └──────────┬───────────┘ └────────┬─────────┘ │  (secret-gated), cron  │
              │                      │           └──────────┬─────────────┘
              └───────────┬──────────┘                      │
                          ▼                                 ▼
        TB-5 ┌────────────────────────┐      TB-6 ┌──────────────────────┐
             │ DAO layer              │◄───────── │ Inbound integrations │
             │ businessId scoping     │           │ Stripe sig / WEBHOOK │
             │ (NO Postgres RLS —     │           │ _SECRET / CRON_SECRET│
             │  single DB role)       │           └──────────────────────┘
             └───────────┬────────────┘
                         ▼
        TB-7 ┌────────────────────────┐      TB-8 ┌──────────────────────┐
             │ Neon Postgres          │      │   │ Local FS storage     │
             │ (all 88 models, PII,   │      │   │ STORAGE_DIR +        │
             │  money, audit trail)   │      │   │ traversal guard      │
             └────────────────────────┘      │   └──────────────────────┘
                                             ▼
        TB-9 ┌────────────────────────┐  TB-10 ┌──────────────────────┐
             │ AI providers (outbound)│  │      │ Stripe / Resend /    │
             │ JSON-only, no tools,   │  │      │ SMTP / Twilio        │
             │ privacy-mode off-switch│  │      │ (outbound secrets)   │
             └────────────────────────┘  │      └──────────────────────┘
                                         ▼
                                  TB-11 Outbound webhooks → customer URLs
                                  (SSRF surface; F04 fix to re-verify §13)

  Parallel identity rails (do not mix):
  • App users      → Better Auth session cookie `qtt_*`        → requireOrg
  • Portal clients → `qtt.portal-session` (own table/session)  → requirePortalSession (clientId+businessId)
  • Share viewers  → `/s/[token]` capability token (30-day)    → share queries only
  • Machine callers→ `Authorization: Bearer qm_live_*`         → /api/v1/* + scopes
```

### Boundary notes (trust assumptions to test later)

1. **TB-1 is convenience, not security** — proxy checks *cookie presence only*; real enforcement claimed at TB-2/TB-3 (`src/proxy.ts:61-67` comment states this explicitly).
2. **Tenancy = one Postgres role, no RLS** — every tenant boundary lives in application code (`businessId` in DAO `where` clauses). Isolation suite `tests/integration/isolation.test.ts` is the regression guard.
3. **Two session systems + two capability tokens** — portal and share links bypass Better Auth entirely; each must be tested for scope containment (§5/§6/§7).
4. **Webhooks and cron are the only secret-authenticated public writers** — Stripe (signature over raw body), email webhooks (`WEBHOOK_SECRET`, constant-time), cron (`CRON_SECRET`, constant-time).
5. **SSE `/api/events` deliberately uses a lightweight guard** (session + mandatory MFA (`sessionHasMfa`) + `business.ownerId` lookup; skips `requireOrg` and custom-permission checks — `src/app/api/events/route.ts`) — flagged for §5/§6 follow-up: verify no over-broad event fan-out across orgs. *(MFA check added 2026-12-02 when MFA became mandatory.)*
6. **`.env.local`** holds a dev `DATABASE_URL` + `BETTER_AUTH_SECRET` (gitignored — confirmed not tracked). `roots.sst` (885 KB CA bundle) is gitignored. **`cookie.txt` (135 B) IS git-tracked** — deferred to §4 secrets audit; contents not printed here per safety gate.

## D. Attack-surface inventory (concise)

**Public routes (no session):**
- `/` marketing, `/terms`, `/privacy`
- `/auth/*` — sign-in, sign-up, forgot/reset password, verify-email, enter-code, accept-invitation (Better Auth + Turnstile on 4 form paths + guard + in-memory rate limits)
- `/portal/*` — login/verify/quotes/invoices/jobs (magic-link; own session)
- `/s/[token]` — public share pages (quotation/invoice/credit-note/certificate)
- `/api/health`, `/api/v1/health` — liveness (no DB ping on `/api/health`)
- Inbound webhooks: `/api/stripe/webhook`, `/api/email/webhook`, `/api/email/webhook/resend`
- `/api/cron/sweep` (secret), `/api/portal/auth/*` (Turnstile + rate-limited)
- Better Auth internals under `/api/auth/*`

**Authenticated app surface:**
- ~24 protected page prefixes in `proxy.ts:5` (dashboard through help) — enforced again at layout via `requireOrgPage`
- ~218 API route files; dominant pattern `requireOrg()` → `authorizeOrg(permission)` → DAO `findFirst({ id, businessId })`
- Notable sub-surfaces: `/api/ai` (cost + prompt-injection), `/api/import/[...slug]` + provider OAuth connect/callback (third-party integrations), `/api/bank-imports` + CSV, `/api/certificates/*` (upload/sign/download/share), `/api/receipts/*` (image upload, OCR process), `/api/privacy/*` (export/erasure), `/api/api-keys`, `/api/webhooks` (outbound config), `/api/stripe/onboarding*`, `/api/self-assessment/*` + `/api/export/*` (tax/financial exports), `/api/gps-logs`, `/api/events` (SSE)

**Machine API:** `/api/v1/{quotations,invoices,clients,health}` — Bearer API key + scope checks

**File-upload surfaces:** certificate upload (magic-byte + 10 MB), receipt image, client CSV import, bank statement import, org logo (BLOB), quotation attachments (`storage.ts`)

**Admin surfaces:** none platform-level; org `owner/admin` manage team, settings, API keys, webhooks. Single-operator deployment assumption in `SECURITY.md`.

**Third-party integrations:** Stripe Connect, Google OAuth, Resend/SMTP, Twilio/HTTP SMS, OpenAI-compatible AI, Xero/QuickBooks/FreeAgent import (OAuth), HetrixTools + GlitchTip (monitoring), Neon, host, cron-job.org-style external scheduler.

## E. Recon observations deferred to later sections (not findings yet)

| # | Observation | Section |
|---|---|---|
| 1 | `cookie.txt` git-tracked (135 B) — classify content without printing; rotate if live | §4 |
| 2 | `BETTER_AUTH_SECRET: e2e-only-secret-not-for-production-use-…` literal in `ci.yml` — test-only value, but classify | §4/§21 |
| 3 | CI e2e jobs consume `secrets.DATABASE_URL` — determine whether that points at shared Neon data | §21 |
| 4 | `/api/events` SSE skips `requireOrg`/custom permissions; scopes by `business.ownerId` (MFA is asserted since 2026-12-02) | §5/§6 |
| 5 | Generic `/api/email/webhook` passes `secret` **in body** vs Resend route's header auth — verify comparison + fail modes | §13 |
| 6 | Outbound webhook URL validation (F04) and HMAC format — re-verify at enforcement point | §13 |
| 7 | Stripe webhook: `businessId` query-param lookup path for signature verification — confirm per-account secret selection logic | §13/§14 |
| 8 | No RLS / single DB role — tenancy depends entirely on DAO discipline | §7/§8 |
| 9 | `env.databaseUrl` falls back to `file:./dev.db` in code, but Prisma rejects `file:` (P1012) — dead fallback, informational | §23 |
| 10 | Trusted-origins include `http://` rewrite of `APP_URL` always (`auth.ts:142`) — CSRF/origin implications | §11 |

---
*Section 2 complete. Next: §3 Threat Model (builds on TB-1…TB-11 above).*
