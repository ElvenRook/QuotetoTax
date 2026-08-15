# Security Architecture

Quotation Master follows a layered defense-in-depth model. This document maps the
architecture diagram below to the concrete implementation in this repository and
records status for each layer. **Status legend:** ✅ implemented · ⚠️ partial ·
⏳ deferred (locked in at deployment) · ❌ not implemented.

```
INTERNET
   │
 HTTPS / TLS
   │
 ┌─▼───▼─────┐
 │  WAF /    │
 │ Rate Limit│
 └─────┬─────┘
   │
 Authentication
   │
 Authorisation
   │
 Tenant Isolation
   │
 ┌─▼──────────▼─┐
 │ APPLICATION  │
 │     API      │
 └──────┬───────┘
   │
 ┌──┼──────────┐
 │  │          │
DB Storage  AI
 │  │          │
 RLS Private  Guardrails
 │  │          │
 │  │     Retrieval / Agents
 │  │          │
 │  │     Tool Permissions
 │  │          │
 └──┼──────────┘
   │
 Audit / Monitoring
   │
 Incident Response
```

## Layer status

| Layer | Status | Where it lives |
|---|---|---|
| TLS / HTTPS | ✅ (prod) | Terminated by host; `Strict-Transport-Security` header in `next.config.ts` |
| WAF / edge rate limiting | ⏳ | Deferred until a host is chosen. Cloudflare free plan recommended ($0). App-level rate limiter exists meanwhile (`src/server/rate-limit.ts`) |
| Rate limit (app-level) | ⚠️ | In-memory, single-instance: AI 30/min, email 10/min, status 30/min, sign-in 5/15min per email+IP |
| Authentication | ✅ | Better Auth, scrypt-hashed passwords, 30-day sessions, `SameSite=lax`, secure cookies over HTTPS, generic errors (no user enumeration), TOTP 2FA plugin, per-account sign-in lockout |
| Password reset | ✅ | `forgetPassword`/`resetPassword` pages under `/auth/*`, email via Gmail SMTP, 1h expiry, revokes sessions |
| Authorisation | ⚠️ | Single-owner model — every mutation server-side guards `requireApiUser()`; no role matrix (single operator by design) |
| Tenant isolation | ⚠️ | DAO-level: every query scoped by `businessId` derived from `ownerId`. **RLS ⏳** until Postgres host is chosen |
| Application API | ✅ | Zod validation on every mutation, whitelist `splitPatch` (no mass assignment), money as integer pence, 2 MB body cap |
| Database | ⚠️ | SQLite dev; Postgres-ready. RLS policies deferred |
| Storage | ⚠️ | Logo stored in DB (BLOB); PNG/JPEG/WebP only, ≤2 MB, magic-byte sniffed. No object storage |
| AI | ✅ | OpenAI-compatible JSON only, no tool calling; strict output Zod schemas; AI items unconfirmed until owner reviews; `AiGeneration` audit rows; 30/min rate limit |
| Audit | ✅ | `AuditEvent` table, all 17 mutation sites + failed/blocked sign-ins, append-only, no PII in metadata |
| Monitoring | ⚠️ | `x-request-id` correlation header + structured JSON error logs (`src/lib/log.ts`); no Sentry/APM yet |
| Incident response | ❌ | No policy/runbook yet (documented below) |
| Supply chain | ✅ | Dependabot + gitleaks + `npm audit` via GitHub Actions |
| Secrets | ✅ | Validated env access (`src/lib/env.ts`), no committed secrets, `.env` git-ignored, CI secret scan |

## Known gaps (accepted for now)

1. **Email verification off** — signup keeps friction low; identity is verified at sign-in. Reconsider if the app adds team members.
2. **No RLS / Postgres** — tenancy relies on disciplined DAO scoping. Add RLS when a Postgres host is chosen (Neon/Supabase free tiers support it).
3. **WAF / edge limiting** — only app-level, in-memory limiting today. Add Cloudflare free plan at deploy time.
4. **CSP** — `script-src` includes `'unsafe-inline' 'unsafe-eval'` (`next.config.ts`), largely for the Turbopack dev server. Tighten the prod CSP as a follow-up after deployment.
5. **No 2FA lockout hardening beyond plugin defaults** — the plugin's account lockout (10 attempts/15 min) and our per-account sign-in limiter cover brute force; both are in-memory (single-instance).
6. **No incident-response runbook** — see below for the short version.

## Incident response (short version)

- **Suspect a breach:** rotate `BETTER_AUTH_SECRET` immediately (invalidates all sessions/tokens), then `npm run db:migrate` is unaffected; revoke via DB if needed.
- **Password reset link abuse:** tokens expire in 1h and are single-use; resetting revokes all active sessions for that account.
- **Email / SMTP compromise:** rotate the Gmail app password; check `EmailRecord` rows for suspicious sends.
- **Rate-limit storms:** audit `AuditEvent` rows with action `auth.signin_failed` / `auth.signin_blocked` and `ai.generate`.

## Malware & virus defence

A web app is exposed to malware through three real surfaces — file uploads,
dependencies, and stored content. Endpoint-device protection is the owner's own
antivirus responsibility; the app cannot protect the user's computer.

### 1. File uploads

**Today:** only the business logo is uploaded (`POST /api/business/logo`) and it
is locked down — PNG/JPEG/WebP allowlist, ≤ 2 MB, magic-byte sniffing, and it is
served with `X-Content-Type-Options: nosniff` + private cache. SVG uploads are
rejected (SVGs can carry script payloads).

**Rule for the attachment feature** (the `Attachment` model is dormant until
then): follow the same pattern, plus these non-negotiable rules —

1. Strict MIME allowlist **and** magic-byte sniffing **and** a size cap.
2. Store with a **random server-generated filename** — never echo user-supplied
   filenames (path traversal / content-type confusion).
3. Serve only via `Content-Disposition: attachment` + `nosniff`; never render
   inline and never guess a type from the extension.
4. Treat uploads as untrusted bytes; if ever accepted from unauthenticated
   senders, add a virus scan (e.g. ClamAV). For owner-uploaded files the
   controls above are sufficient.

### 2. Dependencies (supply chain)

- `package-lock.json` is committed — installs are reproducible (`npm ci` in CI).
- CI runs `npm audit --audit-level=high`, Dependabot (weekly), and a gitleaks
  secret scan.
- Local check: `npm run audit`.
- `ignore-scripts=true` is **not** set globally because `prisma generate` runs
  in a `postinstall` script; disabling it would break the build. If this
  becomes a concern, scope it narrowly and add an explicit `prisma generate`.

### 3. Stored content (XSS / injection)

- No `dangerouslySetInnerHTML` / `innerHTML` usage anywhere — React auto-escapes
  all rendered content.
- No `eval` / `new Function` / `child_process` in app code.
- CSP: `script-src` is `'self' 'unsafe-inline'` in production (`unsafe-eval` is
  dropped; dev keeps it for Turbopack HMR). `'unsafe-inline'` remains because
  Next.js App Router injects inline bootstrap/RSC scripts — removing it needs a
  nonce-based CSP, tracked as a follow-up.
- AI output is schema-validated and held unconfirmed until the owner reviews it.

### 4. Host hardening (apply when deployment is decided)

- Run as a non-root user, minimal base image, no shell in the production image.
- HTTPS only, OS and dependency patching schedule.
- Put a free-tier WAF (e.g. Cloudflare) in front for edge rate limiting.

## Reporting a vulnerability

Open a private issue on the GitHub repository, or email the maintainer directly.
Never post secrets or exploit details in public issues.