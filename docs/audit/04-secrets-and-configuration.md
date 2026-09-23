# Section 4 — Secrets & Sensitive Configuration Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §4. Method: local, read-only inspection of the working tree, git history (all refs), CI workflows, built client bundles, and the connected database (boolean verification only). Execution safety gate §0 observed: **no production login attempts, no rotations, no config changes**; secret values are identified by location/type only and are never printed in this report. Collected 2026-09-23 at `main` (`7f708e1`) + untracked working-tree state.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| S-01 | High | Live Resend API key committed in git | `docs/session-state-2026-09-19.md:16,90` (commit `2009cf6`) | Confirmed | Requires repo access (repo is private) | Send mail as your domain; read Resend email logs (recipient PII) |
| S-02 | High | Real production user password committed — still valid | same file, lines 7, 91 (same commit) | Confirmed (verified against prod DB row; live sign-in not attempted) | Requires repo access | Full account takeover of that user on quotetotax.com |
| S-03 | High | Default seed credential live on the production database | `prisma/seed.ts:16`, `README.md:91`, `AGENTS.md:48`, session-state:92 → `owner@example.com` credential row | Confirmed (verifyPassword=true on connected prod DB) | Requires repo access or docs knowledge + public URL | Authenticated prod session in the seed org (Acme Roofing Ltd) |
| S-04 | High | Secret-scanning control is inert — CI gitleaks cannot fail on anything | `.gitleaks.toml`, `.github/workflows/security.yml` | Confirmed (A/B/C/D experiment below) | n/a (detective control) | False assurance; enabled persistence of S-01/S-02 undetected |
| S-05 | Medium | SMTP TLS certificate validation unconditionally disabled | `src/server/email-transport.ts:71-74` | Confirmed | Network MITM on SMTP path (prod currently `EMAIL_PROVIDER=resend`, dormant there) | Interception of SMTP credentials + email content on any smtp deployment |
| S-06 | Medium | Error reporting may transmit token-bearing URLs / page URLs without scrubbing | `src/lib/client-error-monitor.ts:26-31`, `src/server/error-reporting.ts:42-55` | Potential (depends on Railway DSN config — unknown) | GlitchTip-side access | Reset/magic-link token disclosure if DSN set and an unhandled error fires |
| S-07 | Low | Structured logs contradict their "PII never logged" claim; no redaction layer | `src/lib/log.ts:1-18` vs `email-senders.ts:139,188,808,811,919,921` | Confirmed | Log-pipeline access | Email addresses in logs; future risk of secrets being logged by new call sites |
| S-08 | Low | Key-derivation docs are factually wrong (passwords vs `BETTER_AUTH_SECRET`) | `AGENTS.md:126-141`, `scripts/e2e-setup.ps1:46-47`, `prisma/seed.ts:70-79` | Confirmed vs `@better-auth/utils` source | n/a (incident-response accuracy) | Wrong rotation runbook: rotating the secret does **not** kill password hashes, but **does** silently break OAuth token decryption |
| S-09 | Low | Single unversioned AES key derived from `BETTER_AUTH_SECRET` — no rotation path | `src/server/oauth.ts:19-21` | Confirmed | Requires prior secret exposure | Permanent loss of stored OAuth tokens/client secrets on naive rotation |
| S-10 | Low | Infrastructure recon committed (Railway project/service/env UUIDs, internal host, full DNS table) | session-state §4–§5 | Confirmed | Repo access | Targeting aid only |
| S-11 | Informational | Tracked scratch artifacts with credential-shaped content | `cookie.txt`, `test-ids.txt`, `test-edge-cases.ps1` | Confirmed benign (see below) | n/a | Hygiene only |
| S-12 | Informational | Hard-coded e2e-only `BETTER_AUTH_SECRET` literal in CI | `.github/workflows/ci.yml` ×4 | Confirmed (explicitly labelled non-production) | Repo access | Acceptable if value never used outside e2e; open question on paired `secrets.DATABASE_URL` (§21) |
| S-13 | Informational | TOTP secrets + backup codes + outbound webhook HMAC secrets plaintext at rest | `prisma/schema.prisma:298-301,2557-2563` | Confirmed | Requires DB access (accepted trust boundary §TB-6) | Second-order exposure on DB compromise |

## Detailed findings

### [High] Live Resend API key committed in a tracked document

Status: Confirmed

Risk:
A working email-provider API key (prefix `re_`, 36 chars) is stored in plaintext in a git-tracked file and in every commit since. Anyone with repository access can send email as `@quotetotax.com` (phishing your customers from your own domain) and read Resend's email log (recipients, subjects, delivery status — customer PII).

Affected Area:
`docs/session-state-2026-09-19.md` lines 16 and 90 (the latter under a heading that literally reads "Credentials Reference (DO NOT COMMIT)"); introduced in commit `2009cf6` (2026-09-19), never scrubbed (empty path-log from `2009cf6..HEAD`); present at HEAD. A second tracked file, `docs/plan-2026-09-23.md:67`, instructs future sessions to fetch "Bearer key: see `docs/session-state-2026-09-19.md`" — a pointer to the secret. Repo visibility: **private** (unauthenticated fetch of `github.com/ElvenRook/QuotetoTax` → 404), which caps exposure at collaborators/history-leak scenarios.

Evidence:
- File read confirms two occurrences (env-dump style line 16; credentials-reference line 90). Values deliberately omitted here.
- Pattern scan of the whole file: 2× `re_[A-Za-z0-9_\-]{16,}`, 1× `API_KEY\s*[=:]\s*…` (same key), 0× Stripe/GitHub/AWS/JWT/postgres-URL/Bearer shapes elsewhere in the file.
- `gitleaks detect --no-git --source docs` (defaults ruleset) → 1 finding: `generic-api-key` at `docs/session-state-2026-09-19.md:16`.
- Client-bundle value scan (below): the key appears in **0** built files.

Attack Scenario:
Repo collaborator (or anyone obtaining the private repo / a copy of history) extracts the key → `POST https://api.resend.com/emails` as your domain, or enumerates the Resend API for message logs. No app-layer controls apply — the key is third-party-privileged.

Impact:
Domain-reputation damage, customer phishing from a trusted sender, disclosure of historical email recipients/subjects. Rotating is the only real fix (app code reads the key from `RESEND_API_KEY` env only — `src/server/email-transport.ts:121-128`).

Reproduction / Test:
Local, read-only: locate the two lines; run filesystem-mode gitleaks against `docs/` (1 finding). **No API call made with the key.**

Root Cause:
Session-state/notes documents committed wholesale; credential material written into working notes; secret scanning unable to catch it (see S-04).

Recommended Fix:
1. **Rotate the Resend API key now** (Resend dashboard → API keys; revoke the exposed one) and update `RESEND_API_KEY` on Railway — user action, not performed per safety gate §0.
2. Remove the key material from the file (replace with `RESEND_API_KEY=<set in Railway>`), fix the `plan-2026-09-23.md:67` pointer, and consider deleting `docs/session-state-2026-09-19.md` from HEAD entirely (its operational value is exhausted; a scrubbed summary can live in the plan).
3. History purge (`git filter-repo`) is optional while the repo stays private, but recommended once S-04 is fixed so the scanner's clean result is truthful.

Regression Test:
After rotation + scrub: repo-root `gitleaks detect` (with a fixed config — S-04) reports 0 findings, and a canary commit containing a fake `re_…` 36-char key is caught by CI.

Verification:
- Resend dashboard shows the old key revoked and Railway env updated (user-side).
- `gitleaks detect` at repo root → 0; CI security workflow green **and demonstrably able to fail** (S-04 regression).

---

### [High] Real production user password committed — still valid against production

Status: Confirmed (local verification against the production database row; the live sign-in step at `https://quotetotax.com` was **Not Executed — Production Safety Restriction**)

Risk:
The same session-state document records, in plaintext, the password assigned during a manual password reset for a real, named production account (`jackdaniels4me@proton.me`), including the instruction that the user "can now sign in at https://quotetotax.com/auth/signin". Passwords in git are effectively permanent once history is copied.

Affected Area:
`docs/session-state-2026-09-19.md` lines 7 and 91 (value redacted here); commit `2009cf6`; the account's `Account` row (`providerId: "credential"`) in the connected Neon database, `emailVerified=true`.

Evidence:
- File read (location only in this report).
- Read-only local check: extracted the documented password from the file in-memory and ran better-auth's `verifyPassword({ password, hash })` against the account row → **`true`**. Script deleted afterwards; value never printed.
- Hashing is environment-independent plain salted scrypt (see S-08), so verification success locally implies the same password works through the production sign-in path against the same row.

Attack Scenario:
Repo access → credentials → normal sign-in at the public origin → full user session (30-day cookie, whatever org/tenant that user owns).

Impact:
Direct account takeover of a real user; all data/actions available to that account.

Reproduction / Test:
Local DB read + `verifyPassword` (done, boolean only). Production login deliberately not attempted.

Root Cause:
Operational notes written into a tracked doc under a "DO NOT COMMIT" header that was then committed in the same change (`2009cf6` added all 93 lines at once).

Recommended Fix:
1. **Rotate this user's password immediately** — user action (have the person sign in and change it, or run `npx tsx scripts/reset-password.ts <email> <new-password>` against prod env and deliver the new password out-of-band). Not performed here per safety gate.
2. Delete/redact the document per S-01 fix.
3. Treat this as a signal: any other manual password resets recorded in similar notes should be rotated too (searched tracked files — this is the only such record found).

Regression Test:
Gitleaks (fixed config) flags a fixture containing `**New password:** <32 chars>` style lines; a doc-lint test rejects tracked `docs/**` for password/key regexes.

Verification:
User confirms password changed; old value no longer verifies (re-run of the boolean check); scanner green.

---

### [High] Default seed credential exists and verifies on the production database

Status: Confirmed

Risk:
The demo account `owner@example.com` with a password hardcoded in `prisma/seed.ts` (and printed by README/AGENTS/docs) exists in the **production** database with `emailVerified=true`, and `verifyPassword` returns `true` for the documented password. Because hashing is not keyed to any environment secret (S-08), this default credential is valid on production exactly as it is locally.

Affected Area:
`prisma/seed.ts:16` (`SEED_PASSWORD`, also allowlisted from scanning — `.gitleaks.toml:21`), `README.md:91`, `AGENTS.md:48`, `docs/session-state-2026-09-19.md:92`; credential `Account` row for `owner@example.com` on the shared Neon DB (the same DB serving production — see §2/§3).

Evidence:
- Read-only `verifyPassword(documentedSeedPassword, storedHash)` (value lives in `seed.ts:16`; not reproduced here) → **`true`**; account exists, verified.
- `scripts/e2e-setup.ps1:46-54` force-refreshes this hash on every e2e run against `DATABASE_URL`, keeping the credential perpetually alive.
- Live production sign-in **not attempted** (safety gate).

Attack Scenario:
Repo/docs access (or any leak of the widely-published demo password) → sign-in at quotetotax.com → authenticated session in the seed organisation ("Acme Roofing Ltd") with whatever data resides there (mock data + any real activity accumulated since).

Impact:
Unauthorised production session; likely limited tenant blast radius (demo org), but still a real foothold: audit-event pollution, pivot surface, abuse of org-scoped features (webhooks/API keys could be created by a session in that org).

Reproduction / Test:
Local `verifyPassword` against the connected DB (done). Prod login not attempted.

Root Cause:
Seed designed for local dev but pointed at the shared/prod `DATABASE_URL`; seed values documented in tracked files; no environment guard in `seed.ts` refusing to seed production.

Recommended Fix:
1. **Rotate or disable this credential on production** — user action (password change via reset script, or delete/disable the `owner@example.com` credential account on prod while keeping local seed working; never wipe other credentials — AGENTS safety rule).
2. Add a guard to `prisma/seed.ts`: refuse (or require `SEED_ALLOW_PROD=1`) when `DATABASE_URL` host matches the production host.
3. Longer term: dedicated e2e database so CI never force-refreshes hashes on the production instance (cross-ref §21 open question).

Regression Test:
Unit test asserting `seed.ts` throws when `APP_URL=https://quotetotax.com` (or prod host marker) unless explicitly overridden.

Verification:
`verifyPassword` returns `false` for the old documented password on the prod row; local seed still works on a local DB.

---

### [High] Secret-scanning control is inert — CI gitleaks cannot fail on anything

Status: Confirmed

Risk:
`.gitleaks.toml` contains **only an allowlist and no rules**. When gitleaks discovers this file (any scan rooted at the repository — including the git-history mode that `security.yml`'s `gitleaks-action@v2` runs), the built-in ruleset is replaced by an effectively empty one, so **zero findings are possible**. The "Secret scan (gitleaks)" CI job therefore provides false assurance and could never have caught S-01/S-02/S-03.

Affected Area:
`.gitleaks.toml` (22 lines, `[allowlist]` only); `.github/workflows/security.yml:12-22`.

Evidence (A/B/C/D experiment, gitleaks 8.30.1, local):

| # | Scan | Config state | Result |
|---|---|---|---|
| A | `--no-git --source docs` (config **not** discovered from source root) | default rules | **1 finding**: `generic-api-key` @ `docs/session-state-2026-09-19.md:16` |
| B | `--no-git --source .` (config discovered) | repo config | **0 findings** across 12.15 MB |
| C | `--no-git --source .`, config temporarily renamed away | default rules | **34 findings** across 8.63 GB — including `docs/session-state-2026-09-19.md:16`, local `.env`/`.env.local` (untracked), `.next*` build artifacts, gitignored `certificates/localhost-key.pem` |
| D | git-history mode, 179 commits (CI-equivalent) | repo config | **0 findings**, "no leaks found" |

Config was restored after the rename test (`git status` clean). Among tracked files, the default ruleset flags only `docs/session-state:16` — the password in lines 7/91 matches **no** default rule, so even a fixed scanner will not catch S-02 without an added pattern or review step.

Attack Scenario:
n/a — control failure. Any future secret committed to this repo passes CI silently.

Impact:
All secret-detection is decorative; recurrence of S-01/S-02 class issues is unchecked.

Reproduction / Test:
The A/B/C/D table above (fully local, reversible).

Root Cause:
Allowlist-only config file treated by gitleaks as a complete configuration (no `[rules]`, no extend of defaults).

Recommended Fix:
Extend the defaults rather than replace them — for 8.30.x, add:
```toml
[extend]
useDefault = true
```
(verify syntax against the installed gitleaks version docs), then re-add only the intentional allowlist entries (`prisma/seed.ts`, `.env.example`, build dirs). Expect an initial wave of findings from `.env*` working-tree files and `.next*` artifacts — add those paths to the allowlist (they are untracked/gitignored, but filesystem-mode scans see them).

Regression Test:
CI must fail when a fixture secret is present: temporarily commit a fake `re_[A-Za-z0-9]{36}` line to a scratch tracked file on a branch — `security.yml` must go red. This is the standing test that the control is alive.

Verification:
Repo-root `gitleaks detect` currently reports ≥1 real finding (S-01) until that doc is scrubbed; after scrubbing, 0 — and the canary test above keeps it honest.

---

### [Medium] SMTP TLS certificate validation unconditionally disabled

Status: Confirmed

Risk:
`tls: { rejectUnauthorized: false }` is set for every SMTP transport with the comment "common in dev / self-hosted relays". STARTTLS is still enforced (`requireTLS: !useSecure`) but **unauthenticated**, so an active network attacker can MITM the SMTP session: steal `EMAIL_USER`/`EMAIL_PASS` and read/modify outgoing email (password resets, invoices, share links — i.e. capability URLs).

Affected Area:
`src/server/email-transport.ts:56-75` (esp. 71-74).

Evidence:
Code read above. Production currently runs `EMAIL_PROVIDER=resend` (session-state:15; Resend path is HTTPS to `api.resend.com` and unaffected), so exploitability **today** is zero on prod and real on any smtp-configured deployment (self-hosters per README, or a future rollback to SMTP).

Attack Scenario:
On an smtp deployment: attacker on path (compromised router, malicious LAN, upstream) presents any cert → captures SMTP auth and full message bodies including reset links.

Impact:
Credential theft, email content disclosure, interception of reset/share tokens.

Reproduction / Test:
Not executed (would require an SMTP target; local code inspection suffices — the setting is unconditional).

Root Cause:
Debug-era workaround made permanent.

Recommended Fix:
Gate it: `rejectUnauthorized: process.env.SMTP_INSECURE_TLS === "true"` (default **true**), document the escape hatch for self-hosters with broken relays.

Regression Test:
Unit test asserting the transport options include `rejectUnauthorized: true` by default and only flip on the explicit env flag.

Verification:
`npm run lint && npm run typecheck && npm run test`; config grep shows the flag gated.

---

### [Medium] Error reporting may transmit sensitive URLs without scrubbing

Status: Potential — depends on whether `SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_DSN` are set on Railway (not inspectable from here)

Risk:
Neither the client nor the server Sentry init defines `beforeSend`/`beforeSendTransaction` scrubbing. The client SDK's default integrations attach the full page URL to events; an unhandled React error on `/auth/reset-password?token=…` (or `/portal/verify?token=…`) would send the live token to GlitchTip. Server-side, `captureServerError` includes `req.url` in `extra` — portal handlers pass it (portal URLs carry no tokens), auth/share handlers do not call it with the raw URL (checked).

Affected Area:
`src/lib/client-error-monitor.ts:26-31` (init options: dsn/environment/sample rates only), `src/server/error-reporting.ts:42-55`.

Evidence:
Code reads; `captureClientError`'s own `extra.url` comes from `clientApi` request paths (`/api/...`, no query secrets) — the exposure is from the SDK's *default* page-URL capture, not from our explicit fields. Unknown: DSN configuration state; whether GlitchTip already holds such events.

Attack Scenario:
Requires GlitchTip project access (or a compromised GlitchTip account) + an error having fired on a token-bearing page while a token was in the URL.

Impact:
Reset/magic-link token disclosure → account/portal takeover for the affected flow.

Reproduction / Test:
Not executed (depends on prod DSN; would risk leaking a real token).

Root Cause:
Default SDK configuration without a scrubbing hook.

Recommended Fix:
Add `beforeSend`/`beforeSendTransaction` on both inits that strip query strings from `request.url` (allowlist params; deny `token`, `secret`, `key`, `session`) — cheap, correct even when DSN is unset (no-op).

Regression Test:
Unit test feeding an event with `?token=abc` through the scrubber → URL truncated.

Verification:
Tests green; after deploy, trigger a deliberate local client error on the reset page with DSN set to a scratch project → event arrives without token.

---

### [Low] Structured logs contradict their no-PII claim; no central redaction layer

Status: Confirmed

Risk:
`log()` spreads caller fields verbatim into JSON lines while its header promises "PII is never logged". Multiple call sites log email addresses (`to`, `email` fields in `email-senders.ts` test/reset/verification/magic-link/login-notification paths). No `log()` call in the audited tree logs passwords, tokens, or key material (token-bearing flows log only IDs and error strings — verified across `auth.ts`, `email-senders.ts`, `client-auth.ts`, `portal/*`, `shares*.ts`, `api-keys.ts`), but nothing structurally prevents a future call site from doing so.

Affected Area:
`src/lib/log.ts:1-18`; `src/server/email-senders.ts:139,141,188,230,279,282,808,811,919,921` (representative).

Evidence:
Code reads above; grep of `log(` call sites for token/secret/password keys returned only IDs/errors.

Impact:
PII retention in log pipelines (Railway log retention) contrary to documented posture; latent secret-logging risk.

Root Cause:
Claim made in a comment without an enforcement mechanism.

Recommended Fix:
Add a small denylist redactor in `log()` (keys matching `/pass|secret|token|key|authorization|cookie/i` → `[redacted]`; optional email hashing), and soften the header comment to match reality until then.

Regression Test:
Unit test: `log("info", "x", { token: "abc" })` → output contains `[redacted]`.

Verification:
Tests green; spot-check a captured log line still useful for debugging.

---

### [Low] Key-derivation documentation is factually wrong

Status: Confirmed

Risk:
`AGENTS.md` ("Auth Gotcha: Changing `BETTER_AUTH_SECRET`"), `e2e-setup.ps1:46-47`, and `seed.ts:70-79` state that `hashPassword` derives key material from `BETTER_AUTH_SECRET` and that rotating the secret invalidates stored password hashes. The actual implementation (`better-auth/dist/crypto/password.mjs` → `@better-auth/utils` `password.node.mjs`) is **plain scrypt over password + random salt** — no environment secret involved. The wrong model leads to two real errors: (a) believing a secret rotation locks out all users (it does not), and (b) **overlooking what rotation actually breaks** — sessions/cookies signed with the secret, and AES-256-GCM decryption of OAuth tokens/integration secrets (`oauth.ts:19-21`).

Affected Area:
`AGENTS.md:126-141`, `scripts/e2e-setup.ps1:46-48`, `prisma/seed.ts:70-79`, and by extension `SECURITY.md` incident guidance built on the same assumption.

Evidence:
Module reads: `password.mjs` is a 14-line re-export of `@better-auth/utils/password`; `password.node.cjs/.mjs` implement `scrypt(password, salt)` with a per-hash random salt, format `salt:hex(key)`. Corroborated empirically: `verifyPassword` succeeds/fails independent of which `BETTER_AUTH_SECRET` is loaded (S-03 verification ran under the local env's secret against a hash written under other contexts).

Impact:
Incorrect incident-response runbooks; unnecessary fear of secret rotation; missed OAuth re-encryption step.

Recommended Fix:
Correct the three comments/sections: password hashes are secret-independent; rotation invalidates sessions/cookies and **requires re-encrypting OAuth/integration ciphertext** (or accepting re-connect); update `SECURITY.md` SEV-1 steps accordingly.

Regression Test:
Doc-lint optional; the factual check is the module source cited above.

Verification:
Human review of the edited sections.

---

### [Low] Single unversioned encryption key for OAuth/integration secrets

Status: Confirmed

Risk:
AES-256-GCM key = `SHA-256(BETTER_AUTH_SECRET)` with no key-id/version column and no re-encryption path. Any rotation or compromise of the auth secret either bricks all stored OAuth access/refresh tokens and integration client secrets (permanent — tokens cannot be recovered) or, if the old secret leaks, decrypts everything.

Affected Area:
`src/server/oauth.ts:12-38`; consumers `src/server/integrations.ts:112-113`.

Evidence:
Code read.

Impact:
Availability of integrations vs confidentiality of stored tokens — forced trade-off with no middle path today.

Recommended Fix:
Introduce `ENCRYPTION_KEY` (independent of auth secret) with a `keyVersion` column and a lazy/migration re-encrypt script; document in the rotation runbook (ties to S-08).

Regression Test:
Round-trip unit test using key v1 → migrate → decrypt with v2.

Verification:
Script dry-run against a backup DB.

---

### [Low] Infrastructure reconnaissance committed

Status: Confirmed

Risk:
session-state §4–§5 records Railway project/service/environment UUIDs, the internal host, start command, and the full Cloudflare DNS table. No credentials, but it is a ready-made targeting map.

Affected Area:
`docs/session-state-2026-09-19.md:41-59`.

Impact:
Recon shortcut for anyone with repo access; contributes to removal decision for the file (S-01).

Recommended Fix:
Fold into the same doc deletion/scrub as S-01/S-02.

---

### [Informational] Tracked scratch artifacts

Status: Confirmed benign

- `cookie.txt` (commit `aacf3e1`): 135 bytes, Netscape header **comments only** — zero cookie records in HEAD and worktree (tab count 0).
- `test-ids.txt` (commit `cddee14`, sole commit): `SESSION_COOKIES=` placeholder with **empty value both in that commit's blob and at HEAD** (value length 0 — earlier hypothesis of a historical live session value disproven).
- `test-edge-cases.ps1`: tracked; contains the same seed password as S-03 (no new credential).
- `scripts/reset-password.ts`: tracked, takes the new password as a CLI argument, contains no hardcoded credential (usage example only).

Recommended Fix:
`git rm --cached` the first two (or delete); low priority.

---

### [Informational] Hard-coded e2e secret literal in CI

Status: Confirmed — acceptable per its own labelling

`.github/workflows/ci.yml` sets `BETTER_AUTH_SECRET: e2e-only-…` in four places; the value is explicitly non-production and only signs e2e cookies/builds. Standing rules: never copy this value into Railway or any real environment; note for §21 that the same jobs pair it with `secrets.DATABASE_URL` whose target (dedicated e2e DB vs shared prod) is an **open question** — `e2e-setup.ps1` mutates that database (db push + seed refresh).

---

### [Informational] Plaintext sensitive columns at rest

`TwoFactor.secret` + `TwoFactor.backupCodes` (`schema.prisma:298-301`) and `WebhookSubscription.secret` (HMAC key, `:2557-2563`) are stored without application-layer encryption. TOTP secrets must be recoverable to verify codes; webhook HMAC secrets must be recoverable to sign. Consistent with the documented "DB access = game over, no RLS" trust boundary (§TB-6); recorded here for the at-rest encryption section (§25) and insider-threat residual (T15). API keys are SHA-256 at rest ✓ (`api-keys.ts:27-29`).

## Verified-clean inventory (§4 checklist coverage)

| Check | Result | Evidence |
|---|---|---|
| API keys / service-role keys | ✅ app keys SHA-256, shown once; only live key-shaped literal in tracked files = S-01 | `api-keys.ts`, pattern scan |
| Database credentials in git | ✅ `.env` / `.env.local`: **0 commits, 0 objects across all refs**; only `.env.example` ever committed (placeholders) | `git rev-list --all --objects` filter; `git log --all -- .env` = 0 |
| JWT / session signing secrets | ✅ `BETTER_AUTH_SECRET` env-only; **absent from all 98 client bundles at value level** (0 matches); 1 bundle contains the env-var *name* string only | value-level bundle scan |
| OAuth client secrets | ✅ env (Xero/QB/FreeAgent/Google) + DB ciphertext; none in tracked files | pattern scan, `oauth.ts` |
| SMTP / Resend credentials in code | ✅ env-only in code; leak is documentation-only (S-01) | `email-transport.ts:121-128` |
| Payment secrets | ✅ `STRIPE_SECRET_KEY` read server-side `process.env` only; webhook signature verified, **fail-closed** when unset | `stripe/index.ts:25-28`, `stripe/webhooks.ts:40-51` |
| Webhook secrets | ✅ email webhook: timing-safe `secretsEqual`, fail-closed 401 when `WEBHOOK_SECRET` unset; outbound HMAC per subscription, secret returned only to the owning org's authenticated UI | `email-webhook.ts:19-21,52-60`, `api/webhooks/[id]/route.ts:25-27` |
| Cron secrets | ✅ `CRON_SECRET` fail-closed (503 when unset), timing-safe compare | `api/cron/sweep/route.ts:23-41` |
| Cloud credentials | ✅ no AWS/GCP/Azure/GitHub token shapes in tracked files (pattern scan) | scan |
| Private keys | ✅ `certificates/` gitignored, untracked; `.next` `private-key` hits are gitignored build artifacts (dev server bundle / localhost key) | `git check-ignore`, `git ls-files certificates/` = empty |
| Access tokens at rest / in email rows | ✅ reset / verification / magic-link / invitation emails are fire-and-forget — **no `EmailRecord` row stores those tokens**; OAuth tokens AES-GCM at rest | `email-senders.ts:158-195,201+,771,817` (raw `send.send`, no create); `oauth.ts:320-321` |
| Hard-coded passwords | ❌ S-02 (real user), S-03 (seed) — the two confirmed findings above | — |
| Test credentials usable in real envs | ❌ S-02, S-03 (+ S-12 as guardrail-only literal) | — |
| Secrets in client bundles | ✅ 0 value-level matches (Resend key, auth secret, Stripe `sk_`/`whsec_`, `qm_live_`, Neon, Twilio, cron/webhook secrets); 2 `re_*` regex hits were false positives (11/13-char matches, ≠ leaked key); `BETTER_AUTH_SECRET` name-only match is safe | 98-file scan, counts only |
| Excessive `NEXT_PUBLIC_*` | ✅ only `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (public by design), `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` (flag), `NEXT_PUBLIC_SENTRY_DSN` (public DSN) | src grep |
| Insecure fallback secrets | ✅ no default/weak-secret fallback branches; better-auth throws on missing secret; e2e secret is opt-in for tests only | `env.ts`, `auth.ts` |
| Secrets in logs / error responses | ✅ none found in audited `log()` / `handleApiError` / audit paths (S-07 = PII-not-secrets; S-06 = URL caveat) | greps across `src/` |
| Repo visibility | ✅ private (unauthenticated GitHub fetch → 404) | web fetch |

## Safety-gate compliance log (§0)

- All scans local/read-only; no production endpoint was modified, no high-volume requests.
- **S-02/S-03 live production sign-in: Not Executed — Production Safety Restriction.** Proof limited to `verifyPassword` against the connected DB row (smallest non-destructive step, local).
- No secret values printed in this report; verification scripts extracted values in-memory and printed booleans only; temp scripts (`.audit-seedcheck.cjs`, `.audit-usercheck.cjs`) deleted.
- `.gitleaks.toml` rename experiment restored immediately; `git status` verified clean for that file.
- No rotations, revocations, or account changes performed — all rotation items above are **user actions**.
- The full contents of `docs/session-state-2026-09-19.md` were read during evidence gathering (it is a tracked file); its credential values are referenced by location only here.

## Immediate actions for the operator (before §5 proceeds)

1. Rotate the Resend API key; update Railway `RESEND_API_KEY`. (S-01)
2. Rotate the password of the named production user from S-02. (S-02)
3. Rotate or disable `owner@example.com`'s password on production. (S-03)
4. Fix `.gitleaks.toml` (`[extend] useDefault = true` + allowlist) and prove CI can fail with a canary. (S-04)
5. Scrub/delete `docs/session-state-2026-09-19.md` + fix the `plan-2026-09-23.md:67` pointer. (S-01/S-02/S-10)

## Open questions carried forward

- What database does CI's `secrets.DATABASE_URL` point at? (§21 — determines whether e2e mutates production.)
- Are `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` set on Railway? (§18 — determines S-06 exploitability; check GlitchTip for retained token-bearing events.)
- Are `TwoFactor.backupCodes` stored hashed or plaintext? (§6/§25 — column is `String`; better-auth's default storage format to be confirmed in §6.)
- Full Railway env inventory + rotation history (§21) — not inspectable from local access.

## Remediation log (2026-09-23, post-report fixes)

Fixes applied locally after the report was written; **not committed** (awaiting operator instruction). All values verified empirically — no secret values printed.

| Finding | Action | Evidence |
|---|---|---|
| S-01 | User rotated the Resend API key in Railway; `docs/session-state-2026-09-19.md` **deleted** from worktree; `docs/plan-2026-09-23.md:67` pointer now says "read `RESEND_API_KEY` from Railway env — keys are never stored in this repo" | user-confirmed rotation; file absent from worktree; `git status` shows `D docs/session-state-2026-09-19.md` |
| S-04 | `.gitleaks.toml` rewritten: `[extend] useDefault = true` + original allowlist + `certificates/` + historical-path entry for the deleted session-state file. **Control:** scan *without* the historical entry → exactly 1 finding (`generic-api-key` @ `docs/session-state-2026-09-19.md:16`, commit `2009cf6`) — proves detection; *with* entry → 0. **Canary:** fake `re_…` key file at repo root → caught (`generic-api-key`) under both intermediate and final configs, then deleted. End state: `gitleaks detect` (git history, 179 commits) → **no leaks found**; canary still caught → scanner can fail again | gitleaks 8.30.1 runs, counts printed only |
| S-05 | `email-transport.ts` TLS gate: `rejectUnauthorized: env.smtpInsecureTls` (default = validate); new `SMTP_INSECURE_TLS` flag in `src/lib/env.ts` + documented in `.env.example` | code edits, typecheck green |
| S-06 | New `src/lib/error-scrub.ts` (`stripUrlQuery`, `scrubErrorEvent` — strips `?query` from `request.url`, `transaction`, `extra.url`, breadcrumb `data.url`); wired as `beforeSend` + `beforeSendTransaction` in **both** SDK inits (`client-error-monitor.ts`, `error-reporting.ts`); unit tests `tests/unit/error-scrub.test.ts` (5 cases) | full suite green |
| S-07 | `src/lib/log.ts` now redacts secret-shaped field **keys** (`pass\|secret\|token\|credential\|authorization\|cookie\|key$`, case-insensitive) to `[redacted]`; header comment corrected to the true claim (emails in operational fields still logged); unit tests `tests/unit/log.test.ts` (3 cases) | full suite green |
| S-08 | Key-derivation myth corrected at all four sites: `AGENTS.md` Auth Gotcha rewritten (hashes = plain salted scrypt, secret-independent; rotation breaks sessions + OAuth/integration ciphertext at `oauth.ts:19-21`, tracked as S-09); `AGENTS.md` e2e bullet; `scripts/e2e-setup.ps1:46-47`; `prisma/seed.ts:70-79`; plus `SECURITY.md:89` SEV-1 response and `SECURITY.md:139` breach playbook no longer prescribe blind `BETTER_AUTH_SECRET` rotation without the OAuth caveat | edits + typecheck green |
| S-11 | `cookie.txt` and `test-ids.txt` deleted; both names added to `.gitignore` | `git status` shows both `D` |
| S-09, S-12, S-13 | **Not remediated (by design):** S-09 = key-versioning feature (deferred); S-12 = CI e2e literal, guardrail-only, §21 scope; S-13 = DB-at-rest schema work, §6/§18 scope | — |
| S-02, S-03 | **Still open — user actions:** named-user password rotation (S-02), seed-credential decision (S-03; changing it breaks documented e2e/README constants, so needs operator choice) | — |

**Gates after fixes:** `npm run lint` ✓ (exit 0) · `npm run typecheck` ✓ (exit 0) · `npm run test` ✓ **1398/1398** across 102 files (1390 baseline + 8 new) · `gitleaks detect` git-history ✓ **0 findings** · canary ✓ caught.

Historical exposure note: the deleted files and the Resend key/password remain in git history (`2009cf6` et al.) until an optional `git filter-repo` purge — the gitleaks allowlist entry marks that follow-up.

---

*Section 4 complete (report + remediation). Next: §5 Authentication Security Audit (sign-up → session lifecycle, enumeration, stuffing, 2FA, invitation acceptance, OAuth — build on TB-2/TB-4 threats T2/T4/T5).*
