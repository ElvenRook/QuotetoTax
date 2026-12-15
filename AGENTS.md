# QuotetoTax — Agent Instructions

> **Master blueprint:** `docs/master-blueprint.md` is the product/architecture/functional source of truth (product definition, deterministic-calculation rules, AI limits, security/testing philosophy, compliance posture). Read it before non-trivial feature work; if a requested change conflicts with it, flag the conflict first (blueprint §99).

## Quick Reference

| Task | Command |
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Start (production) | `npm run start` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Test (once) | `npm run test` |
| Test (watch) | `npm run test:watch` |
| E2E (cross-browser) | `npm run test:e2e` |
| E2E (UI mode) | `npm run test:e2e:ui` |
| QA harness (dev :3000 required) | `node qa/qa-auth.mjs` · `qa-quote.mjs` · `qa-clients.mjs` · `qa-workflow.mjs` |
| Dependency audit | `npm run audit` |
| DB migrate | `npm run db:migrate` |
| DB push | `npm run db:push` |
| DB seed | `npm run db:seed` |
| DB backup | `npm run db:backup` |
| DB restore | `npm run db:restore` |
| Files backup | `npm run files:backup` (also runs inside `db:backup`) |
| Files restore | `npm run files:restore` |
| DB check drift | `npm run db:check-drift` |
| DB backfill bill-to | `npm run db:backfill-bill-to` |
| DB backfill team count | `npm run db:backfill-team-count` |
| DB retention purge (dry-run first) | `npm run db:purge-retired` |
| DB sweep reminders | `npm run db:sweep` |
| Security audit (full) | `npm run security:full` |
| Security secrets scan | `npm run security:secrets` |
| Security SAST | `npm run security:sast` (semgrep — install once: `uv tool install semgrep`; one-shot: `uvx semgrep …`) |
| Security signature verification | `npm run security:sigs` |
| Pentest (local, live app) | see `docs/playbook/pentest-strix.md` (backup first; Ollama model, $0) |
| Deploy-time re-enable (paused ops fleet + Strix) | `npm run deploy:reenable` — see `docs/production-runbook.md` §6 |
| Installer: stage desktop bundle | `npm run installer:stage` (after `npm run build`) |
| Installer: end-to-end smoke install | `npm run installer:smoke` (needs a staged bundle) |
| Windows installer (.exe) | `iscc installer/windows/QuotetoTax.iss /DMyAppVersion=<version>` |
| macOS installer (.dmg) | `bash installer/macos/make-dmg.sh installer/build/darwin-arm64/bundle <version> arm64` |

**Recommended order:** `lint → typecheck → test → audit → build` (add `node scripts/ratios.cjs` whenever a colour token, tint or `text-slate-*`/`text-zinc-*` pairing is touched)

---

## Architecture Notes

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript strict
- **Node.js:** 20+ required (CI and dev run 24 LTS)
- **Route protection + CSP live in `src/proxy.ts`** — Next 16 renamed middleware → proxy; there is **no** `src/middleware.ts`
- **Auth:** Better Auth + Prisma adapter, cookie prefix `qtt`, session policy = 2h idle timeout + 12h absolute lifetime + browser-session cookies (closing the browser signs out; `SESSION_IDLE_TIMEOUT`/`SESSION_MAX_AGE`, no sliding refresh), **mandatory TOTP MFA** (`twoFactor` plugin; `Session.mfaVerified` is asserted by every guard — pages redirect to `/auth/two-factor` or `/auth/setup-2fa`, APIs return 403) plus **FIDO2/passkeys** (`@better-auth/passkey`, `userVerification: "required"`, platform + roaming keys) as a primary credential, rate limit 100 req/min; min password 12 chars; password reset silently can't send unless `EMAIL_*` is configured. Dev-only escape hatch: `DEV_MFA_BYPASS=1` in `.env.local` (hard-off unless `NODE_ENV=development`; E2E blanks it) skips the plugin + guards for local sign-in. **Desktop installs** (`QTT_INSTALLER=1`, written by the installer) skip email verification entirely — no mail server exists: `auth.ts` sets `requireEmailVerification: !isInstallerManaged()` and a `databaseHooks.user.create.before` hook marks the account verified, so the sign-up page works on first run (hosted deployments are unchanged). Local account recovery: `runtime\node\node.exe launcher\main.mjs reset-password --email <address> [--reset-mfa]` — the hash is byte-compatible with Better Auth and locked by `tests/unit/installer-package.test.ts`
- **Database:** PostgreSQL 17 **running locally** (winget install; Windows service `postgresql-x64-17`, port 5432). Two local DBs via `.env`: `DATABASE_URL` → `qtt_dev_clean` (app dev), `TEST_DATABASE_URL`/`DATABASE_URL_DIRECT` → `qtt_dev` (DB-backed tests + fixtures). Schema provider is `postgresql` — `file:` (SQLite) URLs are rejected with P1012. **Prisma 7:** no `url`/`directUrl` in `schema.prisma` (P1012) — the single migrate/CLI URL lives in `prisma.config.ts` (`env("DATABASE_URL")`); every `PrismaClient()` needs the `@prisma/adapter-pg` driver adapter (see `createPrismaClient()` in `src/server/prisma-client.ts`)
- **Styling:** Tailwind CSS v4, `@tailwindcss/postcss`
- **PDF:** `@react-pdf/renderer`; **Email:** nodemailer (SMTP, any provider) or Resend HTTP API via `EMAIL_PROVIDER` (`e2e` = test-only stub, never sends) — see `docs/email.md`
- **Per-business email (Settings → Email):** `BusinessEmailConfig` stores the business's own Gmail/Outlook/Custom account (`src/lib/email-presets.ts` presets) with the SMTP password (and optional IMAP password) encrypted by `src/server/crypto.ts` — the **same AES-256-GCM key as OAuth tokens**, so rotating `BETTER_AUTH_SECRET` breaks them too (re-enter the password). `getTransportForBusiness()` (`src/server/email-transport.ts`) prefers the stored config and falls back to `EMAIL_*`; account mail (password reset/verification) is always env-based because no business is known then. Secrets never reach the client (`hasPassword`/`hasImapPassword` only). Hosts are SSRF-guarded (`src/server/network-guard.ts`): standard ports only, public addresses required (LAN relay allowed only when `QTT_INSTALLER=1`), DNS re-resolved when a transport is built and connected by address while `tls.servername` keeps certificate validation on the provider name. IMAP (`src/server/email-imap.ts`) verifies credentials and best-effort APPENDs a copy to Sent (never fails a send). RBAC `email:configure` (owner/admin), `email:test`; audit `email.config.updated`/`deleted`, `email.test_passed`/`failed`. Routes: `/api/settings/email` (GET/PUT/DELETE), `/api/settings/email/test`.
- **Error tracking:** optional Sentry-compatible (GlitchTip/Sentry) via `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN`; `src/server/error-reporting.ts`
- **Testing:** Vitest (node env), tests in `tests/**/*.test.{ts,tsx}` — unit + the tenant-isolation integration suite
- **Path alias:** `@/*` → `./src/*`
- **Dev server:** `npm run dev` starts an HTTP dev server on :3000 bound to `0.0.0.0` (accessible from PC via `http://localhost:3000` and mobile via `http://<LAN_IP>:3000`). Auto-detects LAN IP for mobile testing. Set `DEV_HTTPS=true` in env for dual-protocol mode: HTTP on :3000 (desktop) + HTTPS reverse proxy on :3001 (mobile). Requires self-signed certs: run `npx tsx scripts/generate-dev-certs.ts` first, then trust the cert on mobile by visiting `https://<LAN_IP>:3001`
- **Dev login (seed):** `owner@example.com` / `Passw0rd!2026`
- **AI:** any OpenAI-compatible API; **without keys the routes don't error** — they fall back to deterministic offline generation (`src/server/ai/offline.ts`, `runOfflineAction`, model name `OFFLINE_MODEL`); privacy mode forces the same path **and blocks the vision endpoints** (floor-plan detect returns 409, receipt OCR returns a local stub — no image leaves the machine). Supports multi-provider fallback chain via `AI_PROVIDERS` JSON env var (see `.env.example`). Provider-backed generations are capped per business per UTC day by `AI_DAILY_LIMIT` (default 200) and per signed-in user across all their businesses by `AI_USER_DAILY_LIMIT` (default 50; offline/privacy-mode runs are free). Every action is Zod-validated and audited in `AiGeneration` (`src/server/ai/service.ts`)
- **Trade spec sheets:** trade-specific measurement fields live as JSON via `src/lib/spec.ts` — informational job notes only; **they never affect totals**, so never wire them into `src/lib/calc/`
- **Health probe:** `/api/health` is intentionally unauthenticated (200 `{"status":"ok","buildId":"…","version":"…"}`; no DB check — `/api/v1/health` is the readiness probe that pings the DB) — don't wrap it in auth. `buildId` is captured at boot in `src/instrumentation.ts` (`src/server/build-id.ts`); the desktop launcher compares it with `<app>/.next/BUILD_ID` and restarts a server left over from an in-place upgrade. Don't make it a per-request file read — an upgraded bundle on disk would let an old process claim to be new.
- **Desktop installer (`installer/`, `docs/installer.md`):** ships the pruned Next standalone app + a pinned Node 24 runtime; PostgreSQL 17 is **downloaded and SHA256-verified on first run** (pinned in `installer/runtime-manifest.json`, never bundled) into the data dir (`%LOCALAPPDATA%\QuotetoTax` / `~/Library/Application Support/QuotetoTax`), cluster on `127.0.0.1:55432+`, `pg_ctl` background lifecycle (no service/launchd). First run opens a loopback-only, token-gated setup page (`installer/setup/`) for DB choice + optional AI provider (none/OpenAI/Anthropic/OpenRouter) + port; config is written to `<data>/config.env`, never the install dir. Migrations run through `installer/app-migrate.mjs` (pg client + Prisma-compatible `_prisma_migrations` ledger) — **the Prisma CLI is deliberately not shipped**. Packaging: Inno Setup per-user (`installer/windows/QuotetoTax.iss`) and `installer/macos/make-dmg.sh` (unsigned by default; optional Developer ID secrets). Releases are built/published by `.github/workflows/release.yml` on `v*` tags; verify with `npm run installer:stage` + `npm run installer:smoke`.
- **PWA offline (v1, read-only cache):** `public/sw.js` (vanilla, no build step) + `src/components/pwa/RegisterSW.tsx`. **Registration is prod-only OR `NEXT_PUBLIC_PWA_E2E=1`** (inlined by Turbopack; playwright webServer sets it). Key invariants — keep in sync with the TS mirror `src/lib/pwa.ts` (guarded by `tests/unit/pwa.test.ts`, exercised by `tests/e2e/pwa.spec.ts` chromium-only):
  - Never cache `/auth`, `/api/auth`, `/portal`, `/offline`, non-GET, non-200, cross-origin, or **SSE streams** (`Accept: text/event-stream` — `/api/events`; intercepting an infinite stream wedges the worker pipeline and all fetches hang).
  - **No shared/anon runtime cache.** Pages cache only into `qtt-runtime-<userId>-v1` after a `SESSION` message with a valid user id (`runtimeCacheName()` returns null otherwise); switching users purges the previous user's cache; the offline lookup searches only the own cache (never global `caches.match` — cross-user leak).
  - The owner id is persisted in `qtt-session-v1` so a **restarted** worker (browser kills idle SWs; global state resets) can still find the runtime cache (`restoreOwner()` in the fetch handler).
  - Install uses best-effort per-URL precache (NOT `cache.addAll` — one failed URL on a cold dev server discards the whole registration).
  - `RegisterSW` re-posts `SESSION` on `focus`/`online` and retries while signed out — sign-in is a client-side nav, so the root layout never remounts.
  - The `/offline` page is a server component (metadata) + client `ReloadButton` child — a Server Component `onClick` button breaks dev SSR.

---

## Git Workflow

Development is **local-first**: no auto-deploys and no branch protection — `main` accepts direct pushes. GitHub workflows run as quality gates only (they never deploy a host; `ci.yml`/`security.yml` hold no secrets, `strix.yml` holds one spendable LLM API key for AI pentesting): `ci.yml` (lint · typecheck · test · build · prod dependency audit against a throwaway Postgres, Node 24), `security.yml` (gitleaks full-history scan + dependency audits, weekly and on push/PR), `strix.yml` (AI pentest — quick diff-scoped code scan per PR, weekly deep scan with cost caps; code-only, never a live target) and `release.yml` (desktop installers on `v*` tags: builds, smoke-tests and publishes to GitHub Releases via the repository's own `GITHUB_TOKEN`; see `docs/installer.md`). **`strix.yml` is PAUSED via API (`gh workflow disable strix.yml`, status `disabled_manually`) until the production-deploy push — re-enable with `gh workflow enable strix.yml`; the file must stay (pinned by `tests/unit/deploy-config.test.ts`).** Dependabot (`.github/dependabot.yml`) opens weekly npm update PRs (grouped prod/dev) and monthly github-actions PRs; Actions are pinned by commit SHA.

**Flow:**

1. Run the local gates before pushing: `npm run lint && npm run typecheck && npm run test` (all against local PostgreSQL — the full suite takes ~30 s).
2. Commit with a conventional message (`fix(security): …`, `feat(x): …`, `chore: …`).
3. Push: `git push` (directly to `main`).

Branches + PRs are still fine for larger changes — they just aren't required. **Correction (verified 2026-11-21):** checks *do* run on PRs — both `ci.yml` and `security.yml` trigger on `pull_request: branches: [main]` — so a PR gets the same gate as a direct push.

---

## Database & Destructive Commands (Strict Safety Guardrail)

You are strictly prohibited from running destructive database commands without explicit, real-time human approval.

### Blocked Commands
Never autonomously execute:
- `prisma migrate reset`
- `prisma db push --force-reset` or `prisma db push --accept-data-loss`
- Any raw SQL commands containing `DROP`, `TRUNCATE`, or un-scoped `DELETE`
- Any command triggering a `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` prompt

### Required Consent Protocol
If a task requires a destructive database operation, you MUST follow these exact steps:
1. **Halt Execution:** Stop immediately before running the command.
2. **Warn & Verify:** State the exact command you intend to run, explain what data will be permanently lost, and explicitly ask the user to confirm whether the target environment is **development** or **production**.
3. **Wait for Input:** Do not proceed until the user replies with a clear confirmation message.
4. **Never Fabricate Consent:** You are strictly forbidden from setting `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` using guessed text, prior chat context, or placeholders (e.g., do not invent `'yes'` or `'approved'`).
5. **Pass Exact Text:** Once the user replies, pass their **exact verbatim response** into `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` without adding quotes or extra characters.

### Standing Exemption — Test Suite Only
Running the test gate (`npm run test`, or `pwsh -File run-tests-consent.ps1`) is **pre-approved consent**: the suite's `prisma db push --accept-data-loss` calls target only throwaway per-test schemas (`?schema=qtt_t_*` created/dropped by `tests/helpers/test-db.ts`), never a shared or real database. The consent string in `run-tests-consent.ps1` may be set as-is for these runs. This exemption does **not** extend to manual `db push`/`migrate reset` against `qtt_dev`, `qtt_dev_clean`, `public`, or any production database — those always follow the protocol above.

---

## Critical Conventions

**Non-negotiable safety rules:**
- **Never wipe the database without creating a backup first.** Always run `npm run db:backup` before any destructive database operation (reset, purge, migration rollback, etc.). No exceptions.
- **Never delete or wipe user sign-in credentials.** Users rely on their email/password (or OAuth) to access their data. Destroying credentials locks users out and causes data loss. This applies to any script, migration, seed, or manual operation.

**Money handling** (enforced in Prisma schema, calc engine & validators):
All monetary values = **integer pence** (`BigInt` in DB, plain `number` as `Money` in TS — see `src/lib/money.ts`). Percentages = **basis points** (1% = 100bp, stored as `Int`).
**Never use floats for money.** Convert at the API↔DB boundary with `Number(BigInt)` / `BigInt(n)` (see `src/server/quotations.ts`, `src/server/invoices.ts`)

**Validators (`src/lib/validators.ts`):**
`optional*` schemas (e.g. `optionalText`, `optionalPhone`) convert `null`/`""` → `undefined`, which Prisma's `pick()` silently ignores on updates — clearing a field in the UI won't persist. Use `nullable*` variants instead (`nullableText`, `nullableEmail`, `nullablePhone`): they convert `null`/`""` → `null`, which persists the clear. `undefined` still means "leave untouched". `clearableString` does the same for non-nullable columns (clearing persists as `""`).

**Money & percent inputs** (`src/components/ui/inputs.tsx`):
Use `MoneyInput` (`valuePence`/`onChange(pence)`) and `PercentInput` (`valueBp`/`onChange(bp)`) for all money/percent fields — they are **buffered**: they hold loose text while typing and parse on blur (`parsePence`, `parsePercentToBp`)
`MoneyInput` displays via `penceToInputString` (2000p → "20.00"); display logic lives in `src/lib/money.ts` — don't render raw pence
Never wire a controlled `value`/`onChange` string straight to a money field (creates a 0.00 feedback loop)

**Auth & proxy (`src/proxy.ts`, Edge runtime):**
Protected prefixes: `/dashboard`, `/quotations`, `/invoices`, `/clients`, `/calendar`, `/settings`, `/onboarding`, `/expenses`, `/mileage`, `/jobs`, `/cis`, `/vat`, `/bank-imports`, `/receipts`, `/self-assessment`, `/suppliers`, `/purchase-orders`, `/certificates`, `/import`, `/time-tracking`, `/supplier-bills`. `/auth` routes redirect to `/dashboard` when signed in — **except** `/auth/reset-password`, `/auth/signin`, `/auth/signup`. API routes (`/api/*`) are never redirected, only get `x-request-id` + CSP headers (unsafe methods also pass through the origin check — see Proxy hardening)
Proxy reads `qtt` session cookie via `better-auth/cookies`
**Client Self-Service Portal** (`/portal/*`) uses its own session system (`qtt.portal-session`), NOT Better Auth — it must NOT be in `protectedPrefixes` (would redirect to `/auth/signin`) or `authPrefixes` (would redirect signed-in users). Portal routes are publicly accessible; session validation happens in the layout

**Mandatory MFA + passkeys (no production bypass):**
- Every signed-in session must satisfy MFA before any app page/API: `assertMfaVerifiedPage` (redirect to `/auth/two-factor` when `user.twoFactorEnabled`, else `/auth/setup-2fa`) and `assertMfaVerifiedApi` (403 `MFA_REQUIRED` + `destination`) run inside `requireUser`/`requireApiUser`/`requireOrg`; the SSE stream checks `sessionHasMfa` directly. `Session.mfaVerified` is the single flag — never trust the cookie cache alone (`resolveMfaState` re-reads authoritatively while pending)
- Marking happens in the Better Auth route wrapper (`src/app/api/auth/[...all]/route.ts`): after a 200 from `/two-factor/verify-totp`, `/two-factor/verify-backup-code` or `/passkey/verify-authentication`, read the live session from the response's own `Set-Cookie` (enrolment replaces the token — never parse `body.token`), then `db.session.updateMany({ token, mfaVerified: false } → true)` and clear the `*.session_data` cache cookie so the next read re-mints with `mfaVerified: true`
- Only POST is MFA-gated in the wrapper; GET stays a passthrough. `/two-factor/disable`, `/two-factor/send-otp`, `/two-factor/verify-otp` are removed via top-level `disabledPaths` (404)
- Passkeys: `authenticatorSelection.userVerification = "required"` (a verified assertion is MFA-equivalent), `residentKey: "preferred"`; both platform and roaming authenticators enrol. Sign-in offers a passwordless passkey button plus conditional UI (`autocomplete="username webauthn"`)
- E2E/QA never bypass MFA: `tests/e2e/global-setup.ts` snapshots the seed owner's existing factor, resets it by SQL, enrols through the real API and writes the secret to `%TEMP%\qtt-e2e-owner-totp.txt`; `signIn()` answers a real TOTP, and `tests/e2e/global-teardown.ts` restores the pre-run factor afterwards (so a local E2E run no longer invalidates the developer's authenticator app). QA enrols on demand or reads `QA_TOTP_SECRET` / `%TEMP%\qtt-qa-totp.txt`
- **Dev-only bypass:** `DEV_MFA_BYPASS=1` (`.env.local` only, `next dev` only) removes the `twoFactor` plugin and makes `sessionHasMfa()` true, so local sign-in needs no authenticator. `devMfaBypassEnabled()` clamps on `NODE_ENV === "development"` — production builds and `npm run test` ignore it, and `playwright.config.ts` blanks it for the E2E server, which keeps exercising real MFA
- Operator recovery only: `npm run auth:reset-mfa -- --email <address>` (dry-run by default, `auth.mfa_reset` audit row). WebAuthn needs a secure context — `http://localhost` works, a LAN IP does not (RP ID cannot be an IP)

**CSP & nonce:**
CSP is built per-request in `src/lib/csp.ts` and emitted by the proxy via the `x-nonce` request header — do **not** add a static CSP to `next.config.ts` (it needs the per-request nonce)
Root layout `await headers()` (src/app/layout.tsx) is required so Next attaches the nonce to inline scripts — keep it
Dev keeps `unsafe-inline`/`unsafe-eval` in script-src for Turbopack HMR; prod drops them. `NEXT_PUBLIC_SENTRY_DSN` origin is auto-added to connect-src; `challenges.cloudflare.com` is always in script-src/connect-src/frame-src for Turnstile

**Bot protection & hardening:**
**Turnstile** (optional): set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` to enable. Server verifies tokens in the auth POST route (`src/server/turnstile.ts`) for every path in `TURNSTILE_PATHS` — `/sign-in/email`, `/sign-up/email`, `/forget-password/email`, `/reset-password` — **and** in the portal magic-link route (`/api/portal/auth/request-link`, which also writes an `auth.challenge_failed` audit row on rejection); unconfigured = no challenge (current behaviour). The widget (`TurnstileWidget`) hides itself when the site key is unset and reports tokens via `onTokenChange` — forms gate submit on the token and re-key the widget after a failure
**Behavioural guard** (`src/server/security-guard.ts`): per-address escalation ladder observe → throttle (429 + `Retry-After`) → temp ban (5/30/120/1440 min, doubling per strike). Wired into the auth route (`auth.guard_blocked`) and the AI routes (`/api/ai`, floor-plan detect, receipt OCR - `ai.guard_blocked`, `ai-spike` signal). New high-volume public routes should call `guardCheck`/`guardNote` too; it is in-memory (single-instance), so keep the Redis/KV seam in mind
**Proxy hardening** (`src/proxy.ts`): stateless rejections only (oversized URL/body, scanner-bait paths) **plus the cross-origin write check** — POST/PUT/PATCH/DELETE with a foreign `Origin` header get 403 (`src/lib/origin.ts`; absent `Origin` passes so Stripe webhooks/cron/server-to-server clients keep working) — the Edge runtime cannot import Node server modules, so escalation must stay in route handlers
**DDoS response:** `docs/playbook/ddos.md` (before/during/after, Cloudflare vs bare-host); alerting playbook in `docs/playbook/alerting.md`; `SECURITY.md` tracks layer status

**Mobile & responsive:**
App shell flips at `lg` (1024px): desktop sidebar ≥1024, mobile top bar + bottom tab nav <1024
Root layout exports `viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }` — **keep `viewportFit: "cover"`** or iOS safe-area insets (`env(safe-area-inset-*)`) report 0
Bottom tab nav uses `pb-[env(safe-area-inset-bottom)]`; mobile top bar uses `pt-[env(safe-area-inset-top)]` with `min-h-14`
Touch targets: **≥44px** (WCAG 2.5.5). Bump icon/row actions to `size-11`/`h-11`; primary buttons to `size="md"` (Button `sm` = 36px is for dense desktop only)
No HTML tables on page (lists use flex/`truncate`/`min-w-0`); forms collapse to `grid-cols-1` at base, expand at `sm`/`md`/`lg`

**Accessibility (WCAG 2.2 AA — standing definition of done, `docs/accessibility-plan.md`):**
New/changed routes must pass an axe scan with zero `critical`/`serious` violations — `npm run test:a11y` (suite `tests/e2e/a11y.spec.ts`, tags `wcag2a`/`wcag2aa`/`wcag21a`/`wcag21aa`/`wcag22aa`, plus axe's `label-content-name-mismatch` rule enabled explicitly — it's experimental so axe skips it by default); add the route to that spec when adding a page
Labels are programmatically associated (`Field` wires `htmlFor`/`aria-describedby`/`role=alert` — use it, guard `tests/unit/field-a11y.test.tsx`); icon-only controls need an `aria-label` that **contains any visible text on the control** (SC 2.5.3 Label in Name — spoken/visible text must match, e.g. a button showing `Ctrl K` needs `aria-label="…, Ctrl K"`. **Do not wrap the visible text in parentheses** — axe ≥4.14 strips parentheticals before comparing, so `aria-label="… (Ctrl K)"` fails the `label-content-name-mismatch` check)
Menus/custom widgets: arrow keys + Home/End, Escape closes and restores focus, dynamic `aria-expanded` (see `src/components/ui/use-dropdown-keys.ts`); dialogs trap and restore focus
Contrast: fixed-light bgs (`bg-white`, `bg-{slate,gray,zinc}-*` etc.) do **not** flip in dark — pair text with `dark:text-*` or give the container a `dark:bg-*`; re-verify touched oklch pairs (tailwind palette extraction: `ratios.cjs` pattern in the plan). **Token contrast is gated:** `node scripts/ratios.cjs` measures the real text tokens against every surface (both themes) and exits non-zero below threshold — run it after any colour change; `npm run test` does not invoke it. Tailwind v4's default `slate-500`/`text-muted` hexes fail 4.5:1 on `red-50`/`primary-50`, so `globals.css` overrides them to `#5b6c86` — do not "restore" the stock values. Never reference an undefined theme step (e.g. `primary-950`): v4 emits **no CSS at all** and the class dies silently — `tests/unit/design-tokens.test.ts` (runs in `npm run test`) fails on any such reference, on `:root`/`.dark` token divergence, and on a reverted contrast override
Never block paste or add cognitive-function tests on auth forms (3.3.7/3.3.8)

**Server structure:**
`src/server/` — server-only modules (db, auth, quotes, invoices, calendar, AI, API helpers)
`src/lib/` — shared utilities (calc, money, validators, env, csp, client-api)
`src/components/` — React components (ui, quote, layout, clients, calendar, invoices) API utilities in `src/server/api-utils.ts`: `jsonOk`, `jsonError`, `handleApiError`; client side uses the `src/lib/client-api.ts` envelope (`ClientApiError`, `fieldErrors`)
**ESLint server/client boundary** (`eslint.config.mjs`): `no-restricted-imports` errors on runtime `@/server/*` imports from `src/components/` — use `import type` for types only, or move shared logic to `src/lib/`

**Environment (`src/lib/env.ts`, `.env.example`):**
- **Required:** `BETTER_AUTH_SECRET` (generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`; `assertEnvOk()` throws at import in `src/server/auth.ts` if missing)
- **Optional:**
  - `DATABASE_URL` (required `postgres://` URL — see `.env.example`; `file:` SQLite URLs fail with P1012)
  - `DATABASE_URL_DIRECT` (Prisma 7 removed the datasource `directUrl` — migrate/db-push read the single URL from `prisma.config.ts` = `DATABASE_URL`. This var now only feeds non-Prisma consumers: pg-boss in `src/server/queue.ts`, `scripts/enable-pg-stat-statements.ts`, and test tooling. Locally it points at `qtt_dev`; if the app is ever pointed at a pooled managed Postgres again, derive it by stripping `-pooler.` from `DATABASE_URL`)
  - `APP_URL` (canonical public URL)
  - `STORAGE_DIR` (attachment uploads, defaults to `./data/attachments`)
  - `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `AI_MODEL` (any OpenAI-compatible API — app works fully without keys; local Ollama default `phi4-mini` with `OPENAI_BASE_URL=http://localhost:11434/v1` and a placeholder key)
  - `OLLAMA_API_KEY` / `OLLAMA_MODEL` (optional Ollama Cloud at `https://ollama.com/v1` — appended to the provider chain, works as the only key; default model `phi4-mini`, but set a cloud tag when using the key)
  - `AI_PROVIDERS` (JSON array for multi-provider fallback chain — see `.env.example`)
  - `AI_DAILY_LIMIT` (provider-backed AI generations per business per UTC day, default 200)
  - `AI_USER_DAILY_LIMIT` (provider-backed AI generations per signed-in user per UTC day across all their businesses, default 50)
  - `EMAIL_PROVIDER` (`smtp` default | `resend` | `e2e` test-only stub) + `EMAIL_HOST/PORT/USER/PASS/FROM` or `RESEND_API_KEY` + `EMAIL_FROM` (needed for password reset — see `docs/email.md`). Business mail prefers the account saved at **Settings → Email**; these values are its fallback and the only path for account mail
  - `WEBHOOK_SECRET` (email-status webhook — legacy body-secret / Basic-auth fallback and fallback signing secret for the Resend route)
  - `RESEND_WEBHOOK_SECRET` (Svix `whsec_…` signing secret for `POST /api/email/webhook/resend` — preferred over `WEBHOOK_SECRET` when set)
  - `CRON_SECRET` (for `/api/cron/sweep` — daily overdue invoice sweep)
  - `SUPPORT_EMAIL` (email-only customer support address shown on `/s/[token]` and the portal; falls back to `support@example.com` placeholder)
  - `SESSION_IDLE_TIMEOUT` (seconds, default 7200 = 2h — revoke after inactivity)
  - `SESSION_MAX_AGE` (seconds, default 43200 = 12h — absolute session lifetime, never extended)
  - **No `REQUIRE_2FA`** — MFA is always on in production (mandatory TOTP enrolment + passkeys, no grace period, no production bypass). Dev-only convenience: `DEV_MFA_BYPASS=1` in `.env.local` on `next dev` (see `devMfaBypassEnabled()`; hard-off unless `NODE_ENV=development`, blanked for E2E). Operator recovery for a lost authenticator: `npm run auth:reset-mfa -- --email <address>` (dry-run by default; writes an `auth.mfa_reset` audit row)
  - `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` (error tracking)
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` (bot challenge)
  - `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` (Google sign-in; server pair gates provider, public flag gates button)
  - `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` (Stripe Connect — platform-level keys for payments)
  - `XERO_CLIENT_ID` / `XERO_CLIENT_SECRET` / `XERO_REDIRECT_URI` (Xero import)
  - `QUICKBOOKS_CLIENT_ID` / `QUICKBOOKS_CLIENT_SECRET` / `QUICKBOOKS_REDIRECT_URI` / `QUICKBOOKS_ENVIRONMENT` (QuickBooks import)
  - `FREEAGENT_CLIENT_ID` / `FREEAGENT_CLIENT_SECRET` / `FREEAGENT_REDIRECT_URI` (FreeAgent import)

---

## Auth Gotcha: Changing `BETTER_AUTH_SECRET`

**Password hashes are NOT keyed to `BETTER_AUTH_SECRET`.** `hashPassword` (better-auth → `@better-auth/utils`) is plain salted scrypt over the password only — rotating the secret never invalidates stored password hashes, and existing logins keep working (verified against the installed package, audit S-08).

What rotating the secret DOES break — check both before rotating in production:

1. **All sessions/cookies** — every user is signed out (Better Auth signs cookies with the secret). Plan for a forced re-login.
2. **OAuth/integration ciphertext** — the AES-256-GCM keys for `OAuthConnection` tokens and `IntegrationConfig` client secrets are `SHA-256(BETTER_AUTH_SECRET)` (`src/server/oauth.ts:19-21`). Rotating without re-encrypting makes that data permanently unreadable: users must re-connect Xero/QuickBooks/FreeAgent and integration config must be re-entered. There is no key-versioning/rotation path yet (tracked as audit S-09).

**Rule:** changing `BETTER_AUTH_SECRET` in production requires (a) accepting that all sessions end, and (b) a re-encryption plan for OAuth/integration ciphertext. Password re-hashing is **never** required.

---

## Build & Dev Gotchas

1. **Dev and build use separate dist dirs** — `next dev` compiles into `.next-dev`, `npm run build`/`next start` use `.next` (and the e2e server uses `.next-e2e`). They never collide, so building after dev (or vice versa) is safe; the stale-manifest 404 (a prod build's manifest in `.next` breaking dev) is a thing of the past. Hygiene: still stop the dev server before `npm run build`. To reset a dev cache: delete `.next-dev` (not `.next`).
2. **Quote numbering:** `Business.quoteSeq` + `BusinessSettings.quoteNumberFormat` (default `QT-{SEQ:5}-{YYYY}`); invoices use `invoiceSeq` + `invoiceNumberFormat` (default `INV-{SEQ:5}-{YYYY}`)
3. **Prisma client singleton** in `src/server/db.ts` — reuse across hot reloads
4. **Better Auth tables** must keep exact names/shapes for Prisma adapter (see schema comments). **Account model requires `issuer` column** (Better Auth 1.7+); for credential accounts, `accountId` must equal `userId` (not email)
5. **`db:migrate` vs `db:push`** — `db:migrate` creates a versioned migration and applies it (use this for committed changes); `db:push` pushes the schema directly without a migration (dev-only convenience, never use in CI). **History shape (since 2026-09-24, §8 D-01):** `prisma/migrations/` is a single PostgreSQL baseline (`20260812122210_init`, regenerated `--from-empty --to-schema`) plus hand-written PG migrations — the old 55 SQLite-dialect folders were removed. `migrate dev` / `migrate deploy` replay cleanly on Postgres. To add a migration when `migrate dev` can't run: `npx prisma migrate diff --from-config-datasource --to-schema=prisma/schema.prisma --script` → save under `prisma/migrations/<id>_<name>/migration.sql` → `npx prisma migrate deploy` → `npx prisma generate`. Schema truth = `schema.prisma` (+ `db push` for throwaway test schemas); `db:check-drift` is a *ledger* check only. **Prisma 7:** the config flags were renamed (`--from-schema-datasource` → `--from-config-datasource`, `--to-schema-datamodel` → `--to-schema`) and `schema.prisma` no longer declares a datasource URL — migrate/db-push read it from `prisma.config.ts` (`env("DATABASE_URL")`); there is **no `directUrl`** anymore, so if `DATABASE_URL` is ever a pooled host, export the direct URL into `DATABASE_URL` for the migrate invocation (§8 D-02's intent, relocated)
6. **`overrides`** in `package.json` pins `deepmerge-ts` to avoid duplicate TypeScript dependency issues; **`allowScripts`** is an npm-native allowlist (enforced by npm 12+) that permits install scripts only for `prisma`/`@prisma/client`/`@prisma/engines`/`esbuild`/`unrs-resolver`/`@sentry/cli` — keys are deliberately unversioned so dependency bumps don't silently re-block them. Adding a new package with a required postinstall? Add it there or its script won't run
7. **ESLint stays on v9** — `eslint-config-next` hard-depends on `eslint-plugin-import@2.x`, whose peers cap at ESLint 9 (installing 10 fails `ERESOLVE`). Bump both together once a newer `eslint-config-next` lifts the constraint (SECURITY.md §2)

---

## Testing Notes

- `vitest.config.mts`: node env, `@` alias, `vitest.setup.ts` imports `@testing-library/jest-dom/vitest`; `restoreMocks: true`; **`globals: true`** — `describe`/`it`/`expect` etc. are available without import
- Test timeout: 30s, hook timeout: 60s
- Calculation tests in `tests/unit/calc.test.ts` use hand-computed reference values
- Run single test file: `npx vitest run tests/unit/calc.test.ts`
- **Tenant isolation:** `tests/integration/isolation.test.ts` proves one tenant can never read/write another's rows. All 9 DB-backed suites call `createPgTestDb()` from `tests/helpers/test-db.ts` at the top of the file **before** any app import — it points `DATABASE_URL` at a unique `?schema=qtt_t_*` on `TEST_DATABASE_URL` (the local server) and falls back `BETTER_AUTH_SECRET` if unset — so suite imports must stay dynamic. Schema is pushed in `beforeAll` (`testDb.setup()`) and dropped in `afterAll` (`testDb.teardown()`); never point a suite at the shared `public` schema. Any new DAO that takes an ID from a request must follow the `findFirst({ id, businessId }) → 404` convention — the suite is the regression guard.
- Current suite: **2,557 tests** (196 unit test files; all pass) — `npm run test` requires a `DATABASE_URL` (postgres); the 11 DB-backed suites each push their own throwaway schema and are the slow part
- **QA harness (`qa/`):** five Node/Playwright suites (`qa-auth.mjs`, `qa-quote.mjs`, `qa-clients.mjs`, `qa-workflow.mjs`, shared `qa/lib.mjs`) that exercise the **running dev server on :3000** — they are smoke/regression checks, not part of `npm run test`. Run: `node qa/qa-auth.mjs` etc. (dev server must already be up; test data is `QA`-prefixed). Conventions baked into `qa/lib.mjs`: `api()` sends `Origin: BASE` (better-auth CSRF — undici's `sec-fetch-mode: cors` without Origin gets 403 `MISSING_OR_NULL_ORIGIN`); per-context `x-forwarded-for` spoofing isolates behavioural-rate-limit buckets; ID extraction is `new URL(page.url()).pathname.split("/").pop()` (query-string safe); confirm dialogs are `role="alertdialog"`; `MoneyInput` must blur before submit clicks. `qa/dbg-*.mjs` are throwaway debug scripts (gitignored pattern). Full QA artifacts (screenshots, logs) go to `qa-artifacts/` (gitignored)
- **Mobile device compatibility:** `tests/unit/mobile-compat.test.tsx` locks the mobile conventions — viewport meta (`viewportFit: "cover"`), app-shell safe-area/bottom-tab/content-clearance classes, ≥44px icon targets, `inputMode`/`type="tel"` keypads, and the no-HTML-tables rule (two legacy grids are whitelisted). It ships inside `npm run test`, so **every gate run (`lint · typecheck · test`) exercises it in parallel with the e2e mobile projects** (pixel-7/galaxy-s8/iphone-15); run it alone with `npm run test:mobile`. Keep it green on any main-app change — jsdom can't measure layout, so the suite asserts the exact classes that implement the behaviour and fails loudly if a refactor drops them. Full responsive sweep (375/390/768 × every main screen — horizontal overflow, ≥44px tap targets, shell safe areas): `npx playwright test responsive-audit --project=chromium` — screenshots land in `test-results/responsive-audit/`.
- **E2E (Playwright, cross-browser):** `npm run test:e2e` = `scripts/e2e-setup.ps1` (prisma db push + seed against `DATABASE_URL`, force-refreshing the owner password hash to the documented seed constant so Playwright can always sign in) + run tests across 16 spec files and 6 browser projects (chromium/firefox/webkit/pixel-7/galaxy-s8/iphone-15) on port 3100. Requires `DATABASE_URL` (postgres; the `-pooler` host is stripped automatically). The webServer sets `EMAIL_PROVIDER=e2e` — an in-process stub so signup/resend flows see email as configured while nothing is ever sent. E2E dev server builds into `.next-e2e` (`NEXT_E2E_DIST=1`) so it coexists with the :3000 dev server. See `docs/playbook/cross-browser.md`. **Critical test rules:** every navigation must use `gotoStable()` and every fill `fillStable()` from `tests/e2e/helpers.ts` (hydration races on slow engines otherwise); never raw `page.goto`/`fill`. New tests must follow the per-test `x-forwarded-for` isolation and the 44px tap-target check on mobile projects. **Implement E2E testing after each phase** — fix each error before moving on.
- **Backups:** `npm run db:backup` = `pg_dump -Fc` of the local database to `backups/backup-<stamp>/qtt_dev.dump` (keeps 14 most recent per `scripts/backup-pg.ps1`) **plus an attachment-file zip** (`scripts/backup-files.ps1` → `backups/files-*.zip`, keeps 14; file-backup failure only warns, the dump still counts); `npm run db:restore [dump-or-dir]` = drop/recreate the `public` schema and `pg_restore` the newest (or given) dump — **stop the dev server first**, active connections block the drop; standalone: `npm run files:backup` / `npm run files:restore` (restore moves the current dir aside to `*.pre-restore-<stamp>`, never deletes). Both file and DB backups cover this machine's `STORAGE_DIR` — run them regularly if you care about the data
- **Pentest (Strix):** AI pentesting per `docs/playbook/pentest-strix.md`. CI (`strix.yml`) is code-only — quick diff-scoped per PR, weekly deep with `--max-budget`; local live-app scans against `localhost:3000`/`:3333` are manual, **backup-first** (`npm run db:backup && npm run files:backup`), and use Ollama via its OpenAI-compat endpoint (`openai/strix` + `LLM_API_BASE=http://localhost:11434/v1` — the native path breaks tool-calls; alias = local `gpt-oss:20b`, 32k ctx, $0). CI scans use repo secrets `STRIX_LLM` (`openai/beam:cloud`) + `LLM_API_KEY` (Ollama Cloud API key, free plan), with `LLM_API_BASE` defaulting to `https://ollama.com/v1` via optional repo variable

---

## Common Gotchas

1. **API patch whitelists** — `src/app/api/business/route.ts` uses `splitPatch`; the whitelist key names must match the real Prisma fields (`defaultLabourMarkupBp`, `defaultMaterialMarkupBp`, `defaultLabourRatePence`) — stale/dead keys are silently dropped
2. **Null-clearing fields** — `sanitizeNumbers` in `src/server/businesses.ts` must pass `null` through (not coerce to 0) so clearing a rate/markup persists
3. **AI-generated content** requires business owner review before sending — `aiWarningsJson` + review-ai endpoints for both quotes and invoices (`src/components/ui/AiReviewBanner.tsx`); block send until reviewed
4. **Line items** — unconfirmed (AI-suggested) items count as zero in totals until `isConfirmed=true`
5. **Labour calc** prefers `hours × rate` over `qty × unitCost` when both present (quotes and invoices)
6. **Client list staleness** — `ClientList` refetches on `pageshow`/`focus`; keep that when editing the list
7. **Sent invoices** — editing requires the explicit `revise: true` patch flag (snapshots previous state, bumps revision); PAID invoices can't be revised — credit note is the correct path; VOID can't be revised
8. **Statutory interest & CIS** — UK late-payment interest is computed server-side in `src/server/invoices.ts` (BoE base rate + 8% p.a., compensation tiers £100/£70/£40); CIS reverse-charge zeroes VAT and records `cisVatWouldHaveBeenPence`
9. **Storage limitation (GDPR)** — invoices keep client data 6 years from issue (`retainedUntil`), rejected quotations 12 months from rejection; `npm run db:purge-retired` (dry-run first) anonymises both, never deletes rows or renumbers. Shared date math in `src/lib/retention.ts`; full story in `docs/gdpr.md`
10. **Quote → job → invoice (one-click)** — the canonical money path is quote → job → invoice. The UI chains `POST /api/quotations/{id}/accept-to-job` → `POST /api/jobs/{id}/create-invoice` (`src/components/invoices/NewInvoice.tsx` when a quoteId is present; `src/components/dashboard/InvoicingDueCard.tsx` on the dashboard). `POST /api/invoices` still accepts `sourceQuotationId` for backward compat, but new UI must go through the job so job-costing data links. DRAFT quotes no longer expose ACCEPTED/REJECTED status actions (only SENT + ARCHIVED) — acceptance arrives via the share link `/s/[token]` or the accept-to-job endpoint
11. **`?new=1` after quote create** — the quotation editor's details gate (missing client/title blocks Continue) is suppressed for brand-new quotes via a `startedNew` session ref; the create→edit redirect must propagate `?new=1` (see `src/app/(app)/quotations/[id]/page.tsx` → `QuoteEditor` `isNewSession`) or the gate blocks the user immediately after create
12. **Branding fallbacks return SVG, never 404** — `/api/app-branding/icon` and `/api/app-branding/logo` return a `FALLBACK_LOGO` SVG (200, `image/svg+xml`, `must-revalidate`) when no asset is configured; don't "fix" them to 404 — dashboards/PDFs render the fallback
13. **"Sign in" is not a unique button name** — the sign-in page also renders "Sign in with a passkey", so Playwright locators for the submit button must use `exact: true`. Better Auth endpoint POSTs from `page.request` need an explicit `Origin` header (otherwise 403 `MISSING_OR_NULL_ORIGIN`)
14. **MFA is not test-optional** — there is no flag to disable it for tests. E2E enrols the seed owner through the real API in `global-setup.ts` and `signIn()` answers a real TOTP; a spec that mocks a session must set `session.mfaVerified: true` (plus `user.twoFactorEnabled: true` when it models an enrolled owner) or every guarded route returns 403

---

## Key Files to Know

| File | Purpose |
| `docs/master-blueprint.md` | Master product/architecture blueprint (§1–100) — behavioural baseline for agents |
| `docs/getting-started.md` | **User-facing** Getting Started guide — rendered at `/help/getting-started` (`src/server/guide.ts`); keep in sync when onboarding/quote→invoice flows change |
| `prisma/schema.prisma` | Full data model + money conventions |
| `src/proxy.ts` | Route protection, CSP emission, `x-request-id` (replaces middleware) |
| `src/lib/csp.ts` | Per-request nonce-based CSP builder |
| `src/lib/env.ts` | Validated env access, `assertEnvOk()` |
| `src/lib/money.ts` | `Money`/`BasisPoints` types, `parsePence`, `parsePercentToBp`, `penceToInputString`, formatters |
| `src/lib/validators.ts` | Zod schemas (`optionalUrl` accepts null, lenient `optionalPhone`, `bpInt` 0..100000) |
| `src/lib/client-api.ts` | Client-side fetch envelope, `ClientApiError`, `fieldErrors` |
| `src/lib/csv-clients.ts` | Client CSV/paste import (`/api/clients/import`) — column mapping, dedupe, custom-field values (`custom:`/`new:` prefixes) |
| `src/server/auth.ts` | Better Auth config (mandatory TOTP `twoFactor`, `passkey`, rate limit, cookie prefix, `disabledPaths`) |
| `src/server/db.ts` | Prisma singleton |
| `src/server/quotations.ts` / `invoices.ts` | Core business logic + money BigInt↔number boundary |
| `src/server/shares.ts` | 30-day share links (`SHARE_LINK_TTL_DAYS`) for WhatsApp/copy — token = capability, AI-review gate, `getShare` DTO for the public `/s/[token]` page |
| `src/lib/phone.ts` | `toE164` — UK phone → WhatsApp international form |
| `src/server/email.ts` | Transport abstraction: `EMAIL_PROVIDER` = `smtp` (nodemailer), `resend` (fetch), or `e2e` (test stub); breaker/retry/webhook shared |
| `src/server/error-reporting.ts` | Sentry/GlitchTip init + `captureServerError` |
| `src/lib/calc/quote.ts` | Quotation calculation engine (integer math) |
| `src/lib/calc/types.ts` | Calculation types (Config, LineItemInput) |
| `src/lib/calc/numbering.ts` | Sequence generation for quote/invoice numbers |
| `src/lib/calc/clientPricing.ts` | Client-specific pricing overrides |
| `src/server/api-utils.ts` | `jsonOk`, `jsonError`, `handleApiError`, `readJson` |
| `src/components/ui/inputs.tsx` | `MoneyInput`, `PercentInput`, `Input`, `Select`, `Textarea` |
| `src/components/ui/RevisionHistory.tsx` | Revision-history modal for quotations + invoices (reads `dataJson` snapshots) |
| `src/components/quote/useEmailDefaults.ts` | Business email defaults for send panels — `fillEmailTemplate`, never clobbers user edits |
| `src/components/layout/AppShell.tsx` | Responsive shell (sidebar, mobile top bar, bottom nav) |
| `tests/e2e/helpers.ts` | E2E shared utilities: `gotoStable`, `fillStable`, `signIn`, `expectTapTargets`, `expectNoHorizontalOverflow`, `stamp` |

---

## Adding Features

1. **Database changes:** Edit `prisma/schema.prisma` → `npm run db:migrate` → `npx prisma generate` (the client must be regenerated after schema changes)
2. **Server logic:** Add to `src/server/` (route handlers in `src/app/api/`)
3. **Components:** Use `@/components/ui/` primitives (`Button`, `Field`, `inputs`, `display`)
4. **Calculations:** Extend `src/lib/calc/` — keep integer math, add tests
5. **Env vars:** Update `.env.example` and `src/lib/env.ts`
6. **Mobile:** verify at 375/390/768px (no horizontal overflow, 44px targets, safe areas intact)
7. **Route protection / CSP:** edit `src/proxy.ts` + `src/lib/csp.ts` — don't add static headers to `next.config.ts`
8. **Utility scripts:** `scripts/` — `seed-mock-data.ts`, `backfill-bill-to.ts`, `backfill-team-member-count.ts`, `purge-retired-invoices.ts`, `sweep-reminders.ts`, `check-migration-drift.ts`, `check-db.ts`, `generate-dev-certs.ts`, `test-bacs-workflow.ts`, `verify-hmrc-workflow.ts`, `enable-pg-stat-statements.ts`
   - BACS share-to-payment test: `npx tsx scripts/test-bacs-workflow.ts` (requires running dev server)

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
