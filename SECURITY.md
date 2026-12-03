# Security Architecture

QuotetoTax follows a layered defense-in-depth model. This document maps the
architecture diagram below to the concrete implementation in this repository and
records status for each layer. **Status legend:** ✅ implemented · ⚠️ partial ·
⏳ deferred (locked in at deployment) · ❌ not implemented.

> **Organisation-level certification:** readiness pack for UK Cyber Essentials
> (devices/accounts/cloud inventory, MFA and patching checklists, Danzell
> question mapping) lives in `docs/cyber-essentials-readiness.md`. This file
> covers product/application security; CE certifies the organisation's IT.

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
| TLS / HTTPS | ✅ (prod) | Terminated by host; `Strict-Transport-Security` header (prod-gated) in `src/lib/security-headers.ts`, applied from `next.config.ts` |
| WAF / edge rate limiting | ⏳ | No edge WAF yet — production hosting recommendation is VPS + Coolify (`docs/production-runbook.md`, not yet commissioned); Cloudflare free plan recommended ($0) when DNS moves (see gap 2). Bot challenge (Turnstile) + behavioural guard + app rate limits cover meanwhile |
| Rate limit (app-level) | ✅ | In-memory, single-instance: AI 30/min, email 10/min, status 30/min, sign-in 5/15min per email+IP, portal magic-link 5/15min per IP |
| Bot protection | ✅ (optional) | Cloudflare Turnstile on sign-in / sign-up / forgot-password / reset-password **and the portal magic-link request** when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` are set (`src/server/turnstile.ts`, `TurnstileWidget`); server-verified before Better Auth / any lookup; CSP allows `challenges.cloudflare.com` |
| Behavioural guard | ✅ | Escalation ladder per address (`src/server/security-guard.ts`): observe → throttle (429 + `Retry-After`) → temporary ban (5min → 30min → 2h → 24h). Signals weighted — repeated auth failures and AI-cost spikes count hardest; a successful sign-in earns a reward; strike history resets after 24h clean. Wired into auth + AI routes; every escalation emits a structured `guard.escalate` warn log (`hits`, `level`, `strikes`, `bans`) |
| Authentication | ✅ | Better Auth, scrypt-hashed passwords, 2h idle / 12h absolute sessions (browser-session cookies), `SameSite=lax`, secure cookies over HTTPS, generic errors (no user enumeration), **mandatory TOTP MFA** (no bypass, no env flag) **plus FIDO2/passkeys** (`userVerification: "required"`, platform + roaming) and single-use backup codes, per-account sign-in lockout; Google OAuth optional (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, button gated by `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`); `trustedOrigins` prod-gated to the canonical `APP_URL` only (§11 BS-01) |
| CSRF / origin checking | ✅ | Layered: `SameSite=lax` on both cookie rails (Better Auth + portal); Better Auth origin-check + form-CSRF on `/api/auth/*` (default-on); **proxy origin check on every unsafe method** (`src/lib/origin.ts` via `src/proxy.ts` — foreign `Origin` → 403, absent `Origin` passes for Stripe webhooks/cron/API clients; §11 BS-02); no state-changing GETs outside the CRON_SECRET-gated cron sweep (§11 BS-03); Stripe return URLs from canonical `APP_URL`, never `Origin` (§11 BS-04) |
| Browser hardening | ✅ | Static headers from `src/lib/security-headers.ts` (nosniff, XFO DENY, Referrer-Policy, Permissions-Policy, CORP, **COOP `same-origin`, `X-XSS-Protection: 0`** — §11 BS-06; HSTS prod-only) + per-request nonce CSP (below); all 16 `window.open` sites and both `target=_blank` anchors pass `noopener,noreferrer` (§11 BS-05); CORS: zero `Access-Control-*` grants anywhere (same-origin default) |
| Password reset | ✅ | `forgetPassword`/`resetPassword` pages under `/auth/*`, email via Gmail SMTP, 1h expiry, revokes sessions |
| Authorisation | ✅ | RBAC: 6 presets (`invoicing-admin`, `accounts`, `estimator`, `field-worker`, `credit-notes-admin`, `read-only`) + per-member custom permissions (`TeamMemberPermission`); every mutation route calls `authorizeOrg()` (role matrix × custom perms, `src/server/authorize-org.ts` → `src/server/rbac.ts`); grantable-permission allowlist in `src/lib/rbac-grantable.ts`; team permissions API under `/api/team-members/[id]/permissions` |
| Tenant isolation | ✅ (DAO-level) | Every query scoped by `businessId` from `requireOrg()`; proven by the tenant-isolation integration suite (`tests/integration/isolation.test.ts`, 16 tests — one tenant can never read/write another's rows). **RLS ⏳** as defence-in-depth — own workstream (schema-wide, needs per-table policy review) |
| Application API | ✅ | Zod validation on every mutation, whitelist `splitPatch` (no mass assignment), money as integer pence, 2 MB body cap |
| Database | ✅ | PostgreSQL 17 (local in dev; production = Postgres container per `docs/production-runbook.md`). RLS policies deferred (see above). Migration history is PostgreSQL-dialect (single baseline + hand-written migrations; §8 D-01 fixed 2026-09-24). At-rest token split: integration tokens (`OAuthConnection`/`IntegrationConfig`) are AES-256-GCM; better-auth `Account.accessToken/refreshToken/idToken` (Google federated sign-in) are **plaintext by library design** — same accepted boundary as TB-6/T15 (§8 D-07) |
| Storage | ✅ | Logo stored in DB (BLOB); files in local FS under random 24-hex names + `assertSafePath`; magic-byte sniffed type (never client MIME), extension from sniffed type, sanitised filenames/`Content-Disposition`, per-surface size caps, all download routes `requireOrg` + `authorizeOrg` (§12 FU-01…FU-06; AV scanning deferred — §12 FU-07). No object storage |
| AI | ✅ | OpenAI-compatible JSON only, no tool calling; strict output Zod schemas; AI items unconfirmed until owner reviews; `AiGeneration` audit rows; 30/min rate limit |
| Audit | ✅ | `AuditEvent` table (nullable `organizationId` since `20260923090000` — pre-auth `auth.*`, guard blocks and system events persist with null tenancy instead of being dropped); all mutation sites + failed/blocked sign-ins; append-only; no PII in metadata; the audit UI's Auth filter includes the null-tenant rows |
| Monitoring | ✅ | `x-request-id` correlation + structured JSON logs (`src/lib/log.ts`); every `auth.*` / `*.guard_blocked` audit action is mirrored to a structured log line (`warn` for failures/blocks, `info` for successes) so attacks are visible in the host even if the DB write fails; guard escalations log `guard.escalate`; Sentry-compatible error tracking via `@sentry/nextjs` + GlitchTip (`SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`), console fallback when unset; uptime: HetrixTools web monitors (1-min interval, London/Amsterdam/Tokyo) alerting to email |
| Incident response | ⚠️ | Runbook below (severity levels, triage, alerting, evidence, post-incident review) |
| Supply chain | ✅ (local + CI) | `npm run security:full` = `npm audit` + gitleaks secret scan + semgrep SAST + `npm audit signatures` (gitleaks/audits local; semgrep via `uv tool install semgrep` — `uvx semgrep` one-shot fallback — §11). CI gate (`.github/workflows/ci.yml`) runs lint · typecheck · test · build **and a prod dependency audit (high+)** on every push/PR to `main`; `.github/workflows/security.yml` runs gitleaks (full history) + dependency audits **+ a semgrep SAST job over `src/`** weekly and on push/PR; Dependabot (weekly npm, monthly github-actions) via `.github/dependabot.yml`; Actions pinned by commit SHA, `postgres:17` pinned by digest |
| Secrets | ✅ | Validated env access (`src/lib/env.ts`), no committed secrets, `.env` git-ignored; `npm run security:secrets` (gitleaks) as the local secret scan |
| Backup / restore | ✅ | `npm run db:backup` (pg_dump -Fc + attachment zip, keeps 14) / `npm run db:restore`; **restore drill** (`npm run restore:drill`) restores into a throwaway DB and verifies core tables — run monthly and after backup-method changes (`docs/production-runbook.md` §2–3) |

## Known gaps (accepted for now)

1. **No row-level security** — tenancy relies on disciplined DAO scoping (`requireOrg()` → `businessId`). Adding RLS (the database is self-hosted PostgreSQL 17 today, **not** Neon) needs a schema-wide per-table policy review and is its own workstream; do it as a hardening pass, not as a drive-by.
2. **No edge WAF yet** — hosting is *recommended* (self-hosted VPS + Coolify, `docs/production-runbook.md` §1) but **not commissioned**, so traffic would hit the app directly. App-level Turnstile + behavioural guard + rate limiting exist today; adding the Cloudflare free plan requires a DNS move (and the host-side edge rules we'd want are paywalled on the current plan). See `docs/playbook/ddos.md` for the full DDoS response plan.
3. **CSP** — prod `script-src` is strict (`'self' 'nonce-…' 'strict-dynamic'`; no `'unsafe-inline'`/`'unsafe-eval'`), emitted per-request from the proxy (`src/proxy.ts` via `src/lib/csp.ts`). Dev keeps `'unsafe-eval'` for Turbopack HMR. `style-src` retains `'unsafe-inline'` (inline style-attribute risk only) — audit finding F20, accepted.
4. **No MFA lockout hardening beyond plugin defaults** - the plugin's account lockout (10 attempts/15 min) and our per-account sign-in limiter cover brute force; both are in-memory (single-instance). Because MFA is mandatory, a lost authenticator needs the audited operator reset (`npm run auth:reset-mfa`); there is no self-service disable by design.
5. **In-memory rate limit / guard state** — single app instance today, so this is correct; the seams are documented for a future Redis/KV port if the app scales out.
6. **Dev server on `0.0.0.0` without TLS by default** — audit finding F19, accepted: LAN mobile testing is a deliberate dev feature; `DEV_HTTPS=true` enables the dual-protocol mode with self-signed certs. Production is HTTPS-only.
7. **Deliberately not built (security observability)** — GlitchTip ban-event capture (free-tier event quota), and a daily audit-anomaly digest (no cron trigger configured). Alerting instead rides on: host logs (`auth.*` / `guard.escalate` lines), GlitchTip error emails, HetrixTools uptime emails, and the in-app audit UI.

## Incident response runbook

Single-operator app: the owner is the only responder. Record actions in
`AuditEvent` (via the app) or a local log file when the app itself is the
problem.

### Severity levels

| Severity | Example | First response |
|---|---|---|
| SEV-1 — credential compromise / data exfiltration | Session tokens stolen, unexpected password change, client data exported | Rotate the exposed secret (Resend/SMTP/API keys); rotate `BETTER_AUTH_SECRET` only if auth signing is suspect — it ends all sessions and breaks OAuth/integration ciphertext decryption (see AGENTS.md Auth Gotcha); revoke sessions; inspect DB |
| SEV-2 — abuse or partial outage | Rate-limit storm, spam emails from the account, AI quota exhaustion | Contain (rate limits / suspend sign-in), then investigate `AuditEvent` |
| SEV-3 — low-risk anomaly | Unusual 4xx/5xx spikes, repeated failed logins | Log it, monitor, review at the next maintenance window |

### Triage: confirm → contain → eradicate → recover

1. **Confirm** — correlate the `x-request-id` from error logs
   (`src/lib/log.ts`) with `AuditEvent` rows (`auth.signin_failed`,
   `auth.signin_blocked`, `ai.generate`, mutations). Sentry/GlitchTip captures
   (when `SENTRY_DSN` is set) carry the same request id.
2. **Contain** — rotate any secret that may be exposed; revoke sessions
   (resetting a password revokes all sessions for that account); rely on the
   account lockout / sign-in limiter; stop the app if it must go down.
3. **Eradicate** — remove the root cause (compromised credential, quota abuse,
   malformed data) via Prisma Studio or targeted queries.
4. **Recover** — restore service, verify sign-in and email flows, confirm normal
   operation.

### Alerting

Out-of-band alerting is live (verified 2026-09-23), on three channels:

- **Uptime:** HetrixTools web monitors on the health endpoint — 1-minute
  interval, three locations (London / Amsterdam / Tokyo), failures email the
  Default Contact list (`docs/playbook/alerting.md`).
- **Errors:** GlitchTip (Sentry-compatible) emails the team on captured error
  bursts — 1 event in 1 minute → email; DSNs live in host env
  (`SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`).
- **Abuse / anomalies:** structured `auth.*` and `guard.escalate` warn lines in
  host logs, plus `AuditEvent` rows in the in-app audit UI (Auth filter).

Still deliberately absent (see gap 7): GlitchTip ban-event capture and a daily
audit digest. The app's own Gmail/Resend SMTP remains the delivery path for
user-facing emails (`EmailRecord` rows log every send).

### Evidence preservation

- `AuditEvent` is append-only, no PII in metadata — the first place to look.
- Structured JSON logs with `x-request-id` correlate one user action across
  handlers; keep them until the incident is closed.
- For AI incidents, `AiGeneration` rows record prompt, model, and outcome.

### Post-incident review

After each incident, update this runbook and the status table above with what
happened, what changed, and the standing gap that allowed it — keep the
document a truthful reflection of the system.

### Recurring playbooks

- **Suspect a breach:** rotate the exposed secret. Rotating `BETTER_AUTH_SECRET` ends all sessions and breaks OAuth/integration token decryption (`src/server/oauth.ts` — re-encrypt or have users re-connect); password hashes are plain scrypt and unaffected. `npm run db:migrate` is unaffected; revoke sessions via DB if needed.
- **Password reset link abuse:** tokens expire in 1h and are single-use; resetting revokes all active sessions for that account.
- **Email / SMTP compromise:** rotate the Gmail app password; check `EmailRecord` rows for suspicious sends.
- **Rate-limit storms:** audit `AuditEvent` rows with action `auth.signin_failed` / `auth.signin_blocked` / `auth.guard_blocked` / `auth.challenge_failed` / `ai.guard_blocked` and `ai.generate`; `guardStats()` reports live entries/bans.
- **DDoS / abuse storm:** follow `docs/playbook/ddos.md` (preparation, during-attack response, recovery, tabletop checklist).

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
- CI (`.github/workflows/ci.yml`) runs `npm audit --omit=dev --audit-level=high`
  on every push/PR; `.github/workflows/security.yml` adds a full informational
  `npm audit` plus gitleaks (full history) weekly and on push/PR; Dependabot
  (weekly npm, monthly github-actions) opens update PRs.
- Local check: `npm run audit` (prod, high+); `npm run security:secrets`
  (gitleaks); `npm run security:sast` (semgrep — install once with
  `uv tool install semgrep`, or one-shot via `uvx semgrep scan --config=auto src/ --error --quiet`);
  `npm run security:sigs` verifies registry signatures/attestations for
  installed packages. CI runs gitleaks, the dependency audits **and semgrep**
  (`.github/workflows/security.yml`) on every push/PR.
- Two accepted-risk findings have no fixed release (re-check monthly):
  - `braces` (high, GHSA-vfj7-8cjw-p6xm) — dev-only chain through
    `eslint-config-next`; stack-exhaustion DoS in lint, not reachable in prod.
  - `postcss-selector-parser` (moderate, GHSA-rj75-hqrm-r3gf) — build-time
    only via `@tailwindcss/typography`; parsing attacker-controlled input is
    not a scenario here.
- ESLint stays on **v9** (9.39.x) for now: `eslint-config-next@16.4.1` hard-depends
  on `eslint-plugin-import@^2.32.0`, whose peer range caps at ESLint 9. When a
  newer `eslint-config-next` ships a 10-compatible (or dropped) import plugin,
  bump `eslint` to v10 in the same PR — typescript-eslint and
  eslint-plugin-react-hooks already declare ESLint 10 peers. ESLint 9 is still
  a supported release (N-1 policy), so this is an ecosystem constraint, not a
  vulnerability.
- `ignore-scripts` is **not** set globally; instead npm's `allowScripts`
  allowlist in `package.json` gates install scripts — only `prisma`,
  `@prisma/client`, `@prisma/engines`, `esbuild`, `unrs-resolver` and
  `@sentry/cli` are permitted (keys are unversioned so version bumps do not
  silently re-block them).

### 3. Stored content (XSS / injection)

- No `dangerouslySetInnerHTML` / `innerHTML` usage anywhere — React auto-escapes
  all rendered content.
- No `eval` / `new Function` / `child_process` in app code.
- CSP: `script-src` is `'self' 'nonce-…' 'strict-dynamic'` in production — the
  proxy generates a fresh nonce per request and Next.js applies it to its inline
  bootstrap/RSC scripts, so `'unsafe-inline'`/`'unsafe-eval'` are dropped. Dev
  keeps `'unsafe-inline' 'unsafe-eval'` for Turbopack HMR. `style-src` keeps
  `'unsafe-inline'` (React/Tailwind style attributes are pervasive; the script
  vector is the meaningful risk).
- AI output is schema-validated and held unconfirmed until the owner reviews it.

### 4. Host hardening (target: self-hosted VPS + Coolify — **not yet commissioned**)

- When commissioned: production runs behind TLS, HTTPS-only with HSTS
  (prod-gated in `src/lib/security-headers.ts` — confirm on a real response).
- Put a free-tier WAF (e.g. Cloudflare) in front for edge rate limiting — the
  remaining hardening step, gated on a DNS move (gap 2).
- Full checklist: `docs/production-runbook.md` §1 (commissioning) and §7
  (pre-deploy security).

## Reporting a vulnerability

Open a private issue on the GitHub repository, or email the maintainer directly.
Never post secrets or exploit details in public issues.