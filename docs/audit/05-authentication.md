# Section 5 — Authentication Security Audit (QuotetoTax)

> Per `docs/Master Security Audit.md` §5 (lines 262–313), findings format §30, false-positive control §31, severity §29. Method: local, read-only source inspection of the application **and the installed better-auth 1.7.2 package source** (`node_modules/better-auth`, `node_modules/@better-auth/core`), plus one runtime SQL **parse test** (EXPLAIN — no execution) against the connected Postgres database. Execution safety gate §0 observed: **no production sign-in attempts, no production endpoint calls, no config/secret changes, no high-volume requests, no secret values printed.** Collected 2026-09-23 at `main` (`92965d0`).

Scope: full auth lifecycle — sign-up/in/out, verification, password create/reset/change, email change, session create/refresh/expire, recovery, invitations, OAuth, 2FA, trusted device, concurrent sessions, account deletion — against §5's explicit threat list (bypass, enumeration, stuffing, rate limits, fixation, theft, token storage, JWT, token lifetime/invalidation, reset/recovery tokens, verification bypass, email-change takeover, linking, open redirects, cookies, CSRF, races). Builds on threat model TB-2/TB-4 threats **T2** (stuffing), **T5** (stolen session); T3 portal leg covered here, `/s/[token]` leg → §16; T4 → §13.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| A-01 | Medium | Forgot-password protections are dead code — endpoint path mismatch | `src/app/api/auth/[...all]/route.ts:23,73-80` vs actual `/request-password-reset` | Confirmed | Unauthenticated; today only library 3/min/IP remains | Reset-email flood; silent Turnstile gap creates false assurance when enabled |
| A-02 | Medium | Idle timeout not enforced on `requireOrg` routes and defeated by session refresh for gaps > 24 h | `src/server/org.ts:66`; `src/server/session.ts:40-46`; better-auth `session.mjs:171-207` | Confirmed (code-trace; live session ageing Not Executed — Production Safety Restriction) | Stolen cookie used against APIs; idle gaps > 24 h | Stolen sessions outlive the documented 12 h idle window (T5) |
| A-03 | Medium | Integration OAuth (Xero/QuickBooks/FreeAgent) state verification non-functional — value never compared, SQLite-dialect SQL fails on Postgres | `src/server/oauth.ts:180-206,229-253` | Confirmed (runtime parse test) | Currently fail-closed (feature dead); latent CSRF if storage naively fixed | Broken connect feature + non-functional CSRF control |
| A-04 | Medium | 2FA backup codes unusable in UI — recovery promise is false; device loss = lockout | `signin/page.tsx:70-86`, `SecuritySettings.tsx:221-233`; library endpoint exists unused | **Fixed 2026-12-02** — backup codes + passkeys + audited operator reset | n/a (availability) | Account lockout on authenticator loss; no admin reset path |
| A-05 | Medium | Auth-triggered email flooding: per-address limits absent on sign-up/verification paths; guard never observes them | `sign-up` hook, `/send-verification-email`, `route.ts:116` | Confirmed (bounded by library per-IP caps) | Unauthenticated | Victim inbox flooding, Resend quota burn, Verification-row write amplification |
| A-06 | Low | Invitation acceptance UI missing — emailed links 404 | `auth.ts:243`, `api/team/invite/route.ts:53`; no page under `src/app/**/accept-invitation` | Confirmed | n/a (no bypass found) | Broken invite flow; invitations expire unused (functional) |
| A-07 | Low | Session list/individual revoke gated by 12 h session freshness — UI broken for long-lived sessions | better-auth `session.mjs:340-343` (`freshSessionMiddleware`), `auth.ts:203` | Confirmed | n/a | Cannot inspect/revoke individual stolen sessions after 12 h (bulk revoke workaround exists) |
| A-08 | Low | `change-password` endpoint live without the app's complexity policy; no UI; no session revocation default | `route.ts:116` fall-through; better-auth `update-user.mjs:159-177` | Confirmed | Requires existing session | 12-char non-complex passwords settable; policy inconsistency |
| A-09 | Low | All rate limiters in-memory single-instance; better-auth IP resolution returns null on multi-value X-Forwarded-For (no `trustedProxies`) → shared bucket | `rate-limit.ts:10`, `security-guard.ts:49`, `create-context.mjs:174`, `@better-auth/core` `ip.mjs:172-191` | Confirmed | Deployment-dependent | Limits reset on redeploy; inconsistent IP strategies (app uses rightmost, library needs exactly one entry) |
| A-10 | Low | Reset/verification tokens transmitted in URL query strings | `email-senders.ts:164,305` | Confirmed (accepted pattern) | Log/browser-history access | Token disclosure window (1 h, single-use) |
| A-11 | Informational | Account deletion unavailable (library guard: disabled) | better-auth `update-user.mjs:294-297` | Confirmed | n/a | GDPR erasure ≠ account deletion (§25 cross-ref) |
| A-12 | Informational | Email change unavailable (library guard: disabled) — no email-change takeover surface | better-auth `update-user.mjs:440-442` | Confirmed | n/a | No feature; no risk |
| A-13 | Informational | `freshAge` has no app-level step-up semantics; comment overstates coverage | `auth.ts:203`; library-wired only (`account.mjs:266`, `session.mjs:343`) | Confirmed | n/a | No re-auth step-up for sensitive app operations |
| A-14 | Informational | `check2fa` duplicated in two files — divergence risk | `session.ts` vs `org.ts` | **Resolved 2026-12-02** — replaced by the shared `sessionHasMfa`/`assertMfaVerified*` helpers | n/a | Future fix applied to one copy only |

---

### [Medium] Forgot-password protections never engage — endpoint path mismatch

Status: Confirmed

Risk:
The wrapper that implements Turnstile, the per-email reset flood limit, and the behavioural guard was written against an endpoint that does not exist. The real forgot-password endpoint runs with none of those app-layer protections, and the client faithfully sends a Turnstile token the server never validates. When the operator later enables Turnstile (currently unconfigured — see open questions), this path will silently remain unprotected, producing the same false assurance class as S-04.

Affected Area:
- `src/app/api/auth/[...all]/route.ts:23` — `TURNSTILE_PATHS = [..., "/forget-password/email", ...]`
- `route.ts:73-80` — `RESET_LIMIT` (3/15 min per email) keyed on `path.endsWith("/forget-password/email")`
- `route.ts:34-45,83-89` — `guardCheck`/`guardNote`/audit only run inside the `isAuthForm` branch; `route.ts:116` is the fall-through for every other POST
- Actual endpoint: better-auth `dist/api/routes/password.mjs:21` — `createAuthEndpoint("/request-password-reset", ...)`
- Client: `src/components/auth/ForgotPasswordForm.tsx:38-41` calls `requestPasswordReset({ email, redirectTo, fetchOptions: { body: { cfTurnstileToken } } })`

Evidence:
- Library source: the only password-reset request endpoint is `/request-password-reset` (`password.mjs:21`). `"/request-password-reset".endsWith("/forget-password/email")` is false (also false for `/reset-password` — no accidental match), so `isAuthForm` is false, and control flow falls to `route.ts:116`.
- Therefore, on this path: no `guardCheck` (route.ts:38), no Turnstile verification (route.ts:49-53), no `RESET_LIMIT` (route.ts:73-80), no `auth.signin_failed`/`auth.signin_success` audit or `guardNote` (route.ts:83-89).
- The form still gates UI submit on a token (`ForgotPasswordForm.tsx:33-36`) and sends it (line 41) — unverified server-side.
- Mitigations that DO apply: better-auth's built-in special rate rule `3 / 60 s` per IP+path (`dist/api/rate-limiter/index.mjs:310-315`), generic response + timing floor for unknown emails (`password.mjs:61-72`), `originCheck` on `redirectTo` (`password.mjs:50`), 1 h single-use token (`password.mjs:74-80`).

Attack Scenario:
An unauthenticated attacker POSTs `/api/auth/request-password-reset` in a loop for a chosen victim address: 3 requests/min/IP through the library limiter (vs the intended 3 per 15 min per email), each triggering a reset email to the victim when the account exists. No guard ladder escalation applies (this path never calls `guardNote`), so the observe→throttle→ban ladder never learns about this traffic. Once Turnstile keys are configured, the path still accepts tokenless requests.

Impact:
Victim-targeted email flooding; faster consumption of the Resend quota and domain-reputation damage than the code's own comment (`route.ts:18`) intended; bot-protection coverage gap that will be invisible when Turnstile is reported as "enabled on all auth forms".

Reproduction / Test:
Static: trace `ForgotPasswordForm` → `requestPasswordReset` → `POST /api/auth/request-password-reset` → `isAuthForm === false` → `route.ts:116`. Runtime flood test against production: **Not Executed — Production Safety Restriction.**

Root Cause:
`TURNSTILE_PATHS` and `RESET_LIMIT` were authored against a guessed/legacy endpoint name (`/forget-password/email`) rather than the endpoint the installed better-auth version actually exposes (`/request-password-reset`); no test asserts that every protected path in the wrapper matches a real endpoint.

Recommended Fix:
1. Change `TURNSTILE_PATHS` to include `"/request-password-reset"` (keep the others; they match).
2. Key `RESET_LIMIT` on that path (or simply rely on the library rule and add a per-email key for stricter intent).
3. Add `guardCheck`/`guardNote` coverage for this path (or move guard/Turnstile/limits outside the `isAuthForm` branch for all POSTs).
4. Add `/send-verification-email` and consider a per-email cap on `/sign-up/email` (see A-05).

Regression Test:
Unit-test the wrapper's path matcher: for a fixture list of every better-auth endpoint the UI calls (`/sign-in/email`, `/sign-up/email`, `/request-password-reset`, `/reset-password`), assert `isAuthForm === true` (or an explicit protected-paths set). Add an integration test that a Turnstile-configured instance rejects `request-password-reset` without a token.

Verification:
After the fix: `curl -X POST .../api/auth/request-password-reset` without a token (with Turnstile configured) → 400 challenge failure; 4th request within 15 min for the same email → 429; audit rows `auth.challenge_failed`/`auth.reset_blocked` appear.

---

### [Medium] Idle timeout not enforced on `requireOrg` routes; defeated by session refresh for gaps > 24 h

Status: Confirmed (code and library-source trace; live ageing of a production session Not Executed — Production Safety Restriction)

**Resolution (2026-10-05):** Fixed as recommended below — `session.disableSessionRefresh: true` (absolute `SESSION_MAX_AGE`, default 12 h, `expiresAt` never extended), activity tracked by a throttled `updatedAt` touch in the central `getSession({ headers, touch })` used by `requireUser`/`requireApiUser`/`requireOrg`/`isMemberOf`/`listMyOrganizations`/`/api/events` (SSE revalidation uses `touch: false` so an idle open tab still expires), idle default now `SESSION_IDLE_TIMEOUT=7200` (2 h). Unit coverage: `tests/unit/session-policy.test.ts`.

Risk:
`SESSION_IDLE_TIMEOUT` (default 12 h) is a primary control against stolen-cookie use (threat T5, TB-2/TB-3). It is enforced in exactly one place and is non-monotonic there. Result: (a) API-only stolen-cookie usage never triggers it; (b) even on guarded paths, a session idle for more than `updateAge` (24 h) is *refreshed before the idle check can see the old timestamp*, so the idle check passes — while a gap of 12–24 h is correctly killed. The documented "7 days absolute max" (`auth.ts:201` comment) is also wrong: refresh rewrites `expiresAt` to now+7 d indefinitely for active users (sliding expiry).

Affected Area:
- `src/server/session.ts:40-46` — the only idle check; runs after `auth.api.getSession`
- `src/server/org.ts:64-67` — `requireOrg()` calls `auth.api.getSession` directly, **no idle check**; used by 100+ API routes and `requireOrgPage` (the threat model's TB-2 line "idle-timeout only enforced on this path" is accurate for pages but misses that most APIs skip it entirely)
- better-auth `dist/api/routes/session.mjs:171-207` — refresh: `shouldBeUpdated = expiresAt - expiresIn + updateAge <= now`, on true writes `expiresAt = now+7d` **and `updatedAt = new Date()`** (lines 192-195)
- Side note: `org.ts:89-92` also writes the session row (activeOrganizationId), bumping `@updatedAt`

Evidence:
- Idle predicate: `idleMs = now - session.updatedAt > SESSION_IDLE_TIMEOUT*1000` (`session.ts:41-45`). `updatedAt` is precisely the field the library refresh rewrites.
- Refresh trigger math: at creation `expiresAt - expiresIn = createdAt`, so refresh first fires at `createdAt + updateAge` (24 h) and thereafter ≥ 24 h after each refresh. Sequence: sign-in t0 → idle at t0+13 h → next request: refresh threshold (t0+24 h) not met → `updatedAt` still t0 → idle 13 h > 12 h → session deleted ✓. Sign-in t0 → idle at t0+25 h → refresh threshold met → library updates `expiresAt`+`updatedAt` first → returns refreshed session → idle sees ~0 → passes ✗.
- `requireOrg` path (`org.ts:66`) never calls the idle logic at all — no gap length matters there.
- Cookie cache (`auth.ts:204`, 60 s) only adds ≤ 60 s staleness; irrelevant to the above.
- `dontRememberMe` sessions skip refresh (`session.mjs:163`) → idle works correctly for them.

Attack Scenario:
Attacker steals `qtt.session_token` (XSS elsewhere, device malware, physical access). If they drive API routes only (all `/api/*`, guarded by `requireOrg`), the idle timeout never runs. If they wait > 24 h after the victim's last activity and then use the cookie on any `getSession`-guarded path, the refresh revives the session before the idle check observes the gap. Session survives to the sliding expiry.

Impact:
Stolen sessions remain valid far beyond the documented 12 h idle window; incident-response runbooks assuming "12 h idle logout" are wrong; the "7 days absolute" claim is wrong for active sessions.

Reproduction / Test:
Code-trace (this report). Safe local equivalent: unit test with a mocked `auth.api.getSession` returning `updatedAt = now - 25 h` and `expiresAt = now + 6 d` → current `getSession()` returns a live session (bug); `now - 13 h` → session deleted (control passes). Production session ageing: Not Executed — Production Safety Restriction.

Root Cause:
Two-layer design drift: the app implements idle timeout *outside* the library on top of a field the library owns and rewrites; and one of the two session-resolving guards bypasses the app wrapper.

Recommended Fix:
1. Single `getValidatedSession()` used by **both** `session.ts` and `org.ts`, performing the idle check for every guarded entry point.
2. Track activity in a field the library never writes (dedicated `lastSeenAt`, or disable library refresh via `session.disableSessionRefresh` and implement sliding expiry explicitly), and compare idle against that.
3. Correct the `expiresIn` comment to "sliding 7 d expiry; idle enforced separately" — or enforce a true absolute cap by refusing refresh after `createdAt + N`.

Regression Test:
`tests/unit/session-idle.test.ts`: (a) `requireOrg` with idle-expired session → 401; (b) `getSession` with `updatedAt` older than timeout **and** refresh-due → null; (c) gap just under timeout → live. Integration: tenant suite stays green.

Verification:
After fix: set `SESSION_IDLE_TIMEOUT=60` locally, wait > 2 `updateAge`s worth of mocked time, confirm both a page load and an org API return 401/redirect and the DB row is deleted.

---

### [Medium] Integration OAuth state verification is non-functional (value never compared; SQLite-dialect SQL fails on Postgres)

Status: Confirmed (static + runtime parse test)

Risk:
The comment at `oauth.ts:195-196` claims "On callback, we verify the state matches" — it does not. Three defects compound: (1) the returned `state` parameter is never compared to the stored value (parameter named `_state`, unused); (2) the state lookup is executed via `$executeRawUnsafe`, which returns a **row count (number)**, not rows — even if it succeeded, `if (!storedState)` is an existence check only; (3) all three raw statements use SQLite syntax/placeholders (`INSERT OR REPLACE`, `datetime('now')`, `?`) against the Postgres datasource and fail at parse. Net effect today: fail-closed — but the control is broken in the unsafe direction, so the obvious repair (fix the SQL only) ships a live CSRF.

Affected Area:
- `src/server/oauth.ts:180-206` — `createAuthorizationUrl` state storage (`INSERT OR REPLACE ... datetime('now')`, `?` placeholders)
- `src/server/oauth.ts:229-253` — `exchangeCodeForTokens(businessId, provider, code, _state)`: `_state` unused; existence-only check at 240-248; delete at 250-253
- `src/app/api/import/providers/[provider]/callback/route.ts:21-45` — `requireOrg()` session + passes `state` through, never validated by value
- No test references: `grep -r "createAuthorizationUrl|exchangeCodeForTokens" tests/` → 0 matches

Evidence:
- `_state` parameter declared but never read (`oauth.ts:233`); no comparison against `scope` anywhere.
- Runtime parse test (EXPLAIN = parse only, **no execution, no write**; temp script deleted after): `EXPLAIN INSERT OR REPLACE INTO "OAuthConnection" ...` → Postgres error `42601: syntax error at or near "OR"`. The `?`-placeholder SELECT as written → `42601` as well. Baseline `SELECT count(*) FROM "OAuthConnection"` with `$n` placeholders → OK (connectivity fine; dialect is the fault).
- `$executeRawUnsafe("SELECT count(*)...")` returns `typeof === "number"` (test) → confirms the lookup could only ever be existence/count, never the stored value.
- Prisma adapter provider is `postgresql` (`auth.ts:135`); this is legacy SQLite-era code (the repo's init migration is also SQLite SQL — known gotcha).

Attack Scenario (latent — currently unreachable because both legs throw):
If someone fixes only the SQL (swap to Prisma model + `$1` placeholders) without adding value comparison: attacker completes consent at Xero for their own accounting account, obtains `code`, lures a signed-in victim to `/api/import/providers/xero/callback?code=ATTACKER&state=anything` → `requireOrg()` passes with victim session → code exchanged → victim's business connected to attacker's provider account (data-poisoning / wrong-account linkage). Conversely, today's actual behaviour: `createAuthorizationUrl` throws at the INSERT → connect returns error; if it ever reached callback, the SELECT throws → redirect "Connection failed" — fail-closed.

Impact:
Integration connect (Xero/QuickBooks/FreeAgent) is dead code on Postgres (functional defect likely unnoticed); CSRF protection for that flow is non-functional by design; false comment gives assurance.

Reproduction / Test:
EXPLAIN parse test above (read-only, executed 2026-09-23, output: `42601` ×2, baseline OK). No live OAuth flow attempted (would require provider credentials + session).

Root Cause:
Raw SQL written for SQLite never migrated when the datasource moved to Postgres; "verification" implemented as existence check; `_state` threaded through but never used; zero test coverage on the module.

Recommended Fix:
1. Replace raw SQL with the Prisma model (or `$executeRaw` with `$1` placeholders + `now()`); store state in a dedicated single-use record (id, businessId, state, expiresAt).
2. Compare `state` cryptographically (timing-safe) to the stored value; delete on use; enforce expiry (≤ 10 min).
3. Until fixed, surface the connect route as explicitly "integration connect unavailable" rather than a generic 500 — and tell the operator Xero/QB/FreeAgent connect cannot work today.
4. Add unit tests: state round-trip, mismatch rejected, replay rejected.

Regression Test:
`tests/unit/oauth-state.test.ts`: createAuthorizationUrl stores state → exchange with wrong state throws; with correct state proceeds to mock token endpoint; second exchange (replay) throws.

Verification:
Connect flow end-to-end against provider sandbox; tampered `state` query param → rejected with audit log.

---

### [Medium] 2FA backup codes unusable in UI - advertised recovery path is false; authenticator loss locks the account

Status: **Fixed 2026-12-02** (backup-code entry on `/auth/two-factor`, plus passkeys and an operator reset script)

> **Remediation (2026-12-02):** MFA is now mandatory and the challenge page
> (`src/components/auth/TwoFactorChallenge.tsx` → `POST /two-factor/verify-backup-code`)
> accepts single-use backup codes alongside TOTP and passkeys, so the promised
> recovery path is real. A verified passkey (`userVerification: "required"`) also
> satisfies MFA, and `npm run auth:reset-mfa -- --email <address>` gives support an
> audited (`auth.mfa_reset`) reset path. `REQUIRE_2FA` no longer exists — the gate
> is unconditional. E2E coverage lives in `tests/e2e/mfa.spec.ts`.

Risk:
During 2FA setup the UI shows backup codes with the explicit promise "Each code can be used once to sign in if you lose your authenticator app" (`SecuritySettings.tsx:224`). No screen accepts them: the sign-in 2FA step client-validates `/^\d{6}$/` and `maxLength={6}` (`signin/page.tsx:73-75,110-117`) and only ever calls `twoFactor.verifyTotp` (line 78). better-auth exposes `POST /two-factor/verify-backup-code` with full sign-in support (`backup-codes/index.mjs:89-233`, including attempt limiting and single-use rotation), but no app code calls it (`grep verifyBackupCode src/` → 0). The `emailOTP` plugin was deliberately removed (`auth.ts:231-235`) and `/auth/enter-code` is just a verify-email redirect — so there is **no** alternative self-service recovery, and no admin 2FA-reset path.

Affected Area:
`src/app/(auth)/auth/signin/page.tsx:70-86`; `src/components/settings/SecuritySettings.tsx:221-260`; absence of any `verifyBackupCode` call in `src/`.

Evidence:
- Client format gate blocks any backup code before it leaves the browser (backup codes contain dashes/alphanumeric shape ≠ 6 digits).
- Library endpoint verified present and sign-in capable (`isSignIn` branch, `beginAttempt(5)`, atomic code rotation at `backup-codes/index.mjs:199-227`).
- `grep -r "verifyBackupCode\|verify-backup-code" src/` → 0 matches.
- `REQUIRE_2FA` mode (`auth.ts` env, `session.ts` grace 7 d) makes this worse: enforced 2FA + unusable recovery = hard lockout.

Attack Scenario:
n/a — availability failure, not an attacker path. (An attacker with the password but no device is correctly blocked; the victim with the device lost is incorrectly blocked too.)

Impact:
Permanent account lockout for users who lose their authenticator (factory reset, new phone) despite having stored backup codes; support burden; with `REQUIRE_2FA=true`, organisational lockout risk.

Reproduction / Test:
Static trace; UI input constraints alone prove non-submittability. Live lockout test: Not Executed (would require a real account).

Root Cause:
Setup and verification flows implemented independently; backup-code generation wired via library defaults, verification UI never written; no test asserts the recovery path.

Recommended Fix:
Add a "Use a backup code" option on the 2FA step that calls `authClient.twoFactor.verifyBackupCode({ code })` (and a matching server path check so the wrapper's per-path rules stay correct); document admin recovery (e.g., support flow to clear `TwoFactor` row with audit) for `REQUIRE_2FA` deployments.

Regression Test:
E2E: enable 2FA → capture backup code → sign out → sign in → enter backup code → dashboard; second use of the same code → rejected. Unit: client accepts non-6-digit recovery input in that mode.

Verification:
Manual: lose the authenticator, recover with a backup code in the UI.

---

### [Medium] Auth-triggered email flooding — per-address limits absent on sign-up and verification-resend paths; guard never observes them

Status: Confirmed (bounded by better-auth's per-IP special rules)

Risk:
Three unauthenticated endpoints cause an email to be sent to an arbitrary address. None has a per-address limit; two are outside `TURNSTILE_PATHS` entirely (no guard, no Turnstile even when configured); the duplicate-signup path returns HTTP 200 without `set-cookie`, so the wrapper records **neither** `auth-fail` nor `auth-success` — the behavioural guard ladder never sees this traffic. Library defaults partially compensate per IP: `/sign-up/email` 3 per 10 s (≈18 emails/min/IP), `/send-verification-email` and `/request-password-reset` 3 per 60 s (`rate-limiter/index.mjs:302-315`).

Affected Area:
- Duplicate sign-up: better-auth `sign-up.mjs:163-212` — with `requireEmailVerification: true` the duplicate path returns a generic 200 (`buildGenericDuplicateResponse`), hashes the password for timing, then runs `onExistingUserSignUp` → `handleExistingSignUpEmails` (`auth.ts:172-184`, `email-senders.ts:295-311`) which sends a verification email (unverified victim) or an account-exists email (verified victim) **on every request**.
- `POST /api/auth/send-verification-email`: better-auth `email-verification.mjs:91-119` — **no session required**; body `{ email }`; if the user exists and is unverified → sends immediately (line 110-111); if not found/already verified → still writes a verification token row (line 109) for timing balance → per-request DB write for arbitrary addresses.
- Wrapper gap: both paths fall through `route.ts:116`; `/sign-up/email` matches `TURNSTILE_PATHS` (guard+Turnstile when configured) but has **no per-email rate key** and its 200-no-cookie outcome skips `guardNote` (`route.ts:83-89`).

Evidence:
- All call paths above traced; `grep` confirms no other email-sending auth endpoints.
- Anti-enumeration itself is correct (identical generic 200s, timing floor) — the finding is abuse volume, not disclosure.

Attack Scenario:
Attacker loops `POST /api/auth/sign-up/email` (valid-complexity dummy password, victim address): every request costs the attacker one 3-per-10 s slot per IP and triggers an email to the victim. Or loops `/api/auth/send-verification-email` at 3/min/IP for unverified addresses. IP rotation scales both. Goal: harass the victim, burn the Resend quota, erode domain reputation, bloat the `Verification` table.

Impact:
Email-bomb harassment; paid-email quota exhaustion; DB write amplification; guard ladder blind spot (escalation never triggers).

Reproduction / Test:
Static trace of the three paths + library special-rule windows. Live flooding of a real address: **Not Executed — Production Safety Restriction.** Safe local proof: run the unit-level wrapper with a stubbed transport counting sends (test below).

Root Cause:
Rate limits were designed per-endpoint around the forgot-password mental model; the sign-up side-effect email and the unauthenticated verification-resend endpoint were not modelled as email-sending surfaces; guard success criterion (`200 && set-cookie`) misses legitimate 200s without cookies.

Recommended Fix:
1. Per-email key on `/sign-up/email` (e.g., 3/15 min per address) and on `/send-verification-email` (stricter, e.g., 2/15 min per address) — reuse the `RESET_LIMIT` pattern.
2. Call `guardNote("auth-fail")` (or a dedicated signal) on duplicate-signup responses, or move guard observation outside the status heuristics.
3. Put `/send-verification-email` in `TURNSTILE_PATHS` (client already renders Turnstile on the verify page — server must verify it).
4. Confirm Turnstile is configured in production (open question).

Regression Test:
Unit: stub transport; 5 duplicate sign-ups for one address → 5th rejected by limiter (send count ≤ limit). Integration: tokenless `send-verification-email` with Turnstile on → 400.

Verification:
Local flood script against dev with `EMAIL_PROVIDER=e2e` stub counting invocations — bounded by new limits.

---

### [Low] Invitation acceptance UI missing — emailed links 404

Status: Confirmed (functional defect; **no security bypass found**)

Risk:
Both invitation emails build `…/auth/accept-invitation?id=${id}` (`auth.ts:243`, `api/team/invite/route.ts:53`) but no such page exists anywhere under `src/app` (glob `**/accept-invitation/**` → 0; `grep acceptInvitation src/` → only the two URL builders). Recipients click a 404. The library endpoint `POST /organization/accept-invitation` exists via the auth catch-all and is safe: it requires a session **and** exact email match (`crud-invites.mjs:269` — `YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION`), and listing/reading invitations requires a verified session email (`error-codes.mjs:27`). Invitation IDs are cuids (not secrets), but IDs alone are useless without the matching signed-in email — verified clean on hijack.

Affected Area:
`src/server/auth.ts:241-251`; `src/app/api/team/invite/route.ts:53`; missing `src/app/(auth)/auth/accept-invitation/page.tsx`.

Evidence:
Glob/grep results above; library enforcement quoted. 48 h expiry (`auth.ts:240`) means invites silently die.

Attack Scenario:
None identified for takeover. Residual social-engineering angle: users, finding the official link dead, may accept invitations through ad-hoc API calls or share screens — process risk only.

Impact:
Team onboarding broken; pending invitations expire; docs/recon report previously claimed the page exists (`docs/audit/02-project-reconnaissance.md:124` — correction noted).

Reproduction / Test:
`GET /auth/accept-invitation?id=...` locally → 404 (page absent). No live email sent.

Root Cause:
Page never implemented; email hook shipped against a planned route.

Recommended Fix:
Build the page: read `?id`, ensure signed in (and correct email), call `authClient.organization.acceptInvitation({ invitationId })`, handle expired/mismatch with clear copy — or temporarily suppress invitation emails until the page exists.

Regression Test:
E2E: owner invites test user → accept page → member appears in team list; accept with wrong-email account → rejected 403.

Verification:
Invite→accept round-trip in e2e.

---

### [Low] Session list / individual revocation requires a "fresh" session — panel errors for sessions > 12 h old

Status: Confirmed

Risk:
better-auth wires `GET /list-sessions` to `freshSessionMiddleware` (`session.mjs:340-343`), which rejects when `now - session.createdAt ≥ freshAge` (12 h, `auth.ts:203`). Refresh updates `expiresAt`/`updatedAt` but **not** `createdAt`, so any session older than 12 h can never list again until re-authentication. `SessionSettings` renders "Failed to load sessions." and, because the per-device list never loads, the individual revoke buttons and the panel's own "Sign out all" never render (`SessionSettings.tsx:59-70,146-192`). Workaround verified: `SecuritySettings` has an independent "Sign out all other devices" button (`SecuritySettings.tsx:280-284`) calling `revokeOtherSessions`, which uses `sensitiveSessionMiddleware` only (`session.mjs:443-446`) — bulk revocation still works; **visibility** and **targeted** revocation do not.

Affected Area:
better-auth `session.mjs:340-343`; `auth.ts:203`; `src/components/settings/SessionSettings.tsx`.

Evidence:
Middleware assignments quoted; UI conditional render traced. No library option to disable freshness on that endpoint.

Attack Scenario:
n/a directly. Security-ops impact: a user investigating a suspected cookie theft > 12 h into a session cannot see the attacker's device entry or revoke it individually — exactly the situation the panel exists for.

Impact:
Delayed detection/response to stolen sessions; user-visible errors on the security settings page.

Reproduction / Test:
Static; local reproduction: sign in, mock `createdAt` > 12 h, `authClient.listSessions()` → SESSION_NOT_FRESH.

Root Cause:
Library couples session listing to step-up freshness; app's `freshAge` config (12 h) inherited that coupling without a UI fallback.

Recommended Fix:
Options: (a) show an explanatory state with a "re-authenticate to view devices" action that re-signs-in silently then refetches; (b) reduce friction by listing sessions in a server component via `auth.api` (server-side calls bypass? verify — if not, file upstream); (c) at minimum, surface the bulk-revoke button from `SecuritySettings` into this panel's error state.

Regression Test:
Unit/e2e: stale-session `listSessions` failure renders the fallback with working bulk revoke.

Verification:
Age a local session past 12 h; panel shows fallback, not a dead end.

---

### [Low] `change-password` endpoint reachable without the app's complexity policy (and without any UI)

Status: Confirmed

Risk:
The catch-all passes non-form POSTs straight to better-auth (`route.ts:116`), so `POST /api/auth/change-password` is live: it correctly requires a session and verifies `currentPassword` (`update-user.mjs:159-177`), enforces min/max length — but **not** the app's 3-of-4 character-class complexity rule, which the wrapper only applies to `/sign-up/email` and `/reset-password` (`route.ts:56-62`). It also does not revoke other sessions unless the caller passes `revokeOtherSessions: true` (`update-user.mjs:92`), and the app provides no UI for it (password changes happen only via email reset, which *does* enforce complexity). Additionally this path gets no Turnstile/guard (though it requires an already-valid session — lower concern).

Affected Area:
`route.ts:116,56-62`; better-auth `update-user.mjs:88-177`.

Evidence:
Path trace; complexity branch shows exactly two matching suffixes; `grep` finds no app caller of `changePassword` (only library export).

Attack Scenario:
An attacker with a live session (malware, XSS elsewhere) downgrades the password to a 12-char single-class password (e.g., `aaaaaaaaaaaa1` passes length only — actually needs 12 chars; complexity classes are what's skipped) and omits `revokeOtherSessions`, leaving their other stolen sessions intact while the legitimate user believes a password change secured the account.

Impact:
Password-policy inconsistency; incomplete session eviction on manual password change (eviction *is* enforced on email reset — `revokeSessionsOnPasswordReset: true`).

Reproduction / Test:
Static; local: authenticated `POST /api/auth/change-password` with a length-only password → 200 (while the same password on `/reset-password` → 400 complexity).

Root Cause:
Complexity enforcement lives in the wrapper's path suffix list instead of a shared middleware on every password-mutating endpoint.

Recommended Fix:
Apply `validatePasswordComplexity` to `/change-password` too (add the suffix), default `revokeOtherSessions: true` in any future UI, or disable the endpoint if intentionally unsupported (route it to 404 with a comment).

Regression Test:
Wrapper unit test: complexity fires for `/change-password` as well as sign-up/reset.

Verification:
Local POST as above → 400 with the complexity message.

---

### [Low] In-memory rate limiting everywhere; library IP resolution collapses on multi-value X-Forwarded-For

Status: Confirmed (deployment constraint + hardening gap)

Risk:
Three independent limiters are process-memory only: app `rate-limit.ts:10` (Map), behavioural guard `security-guard.ts:49` (Map, single-instance documented), better-auth `rateLimit` storage (default `memory`, `create-context.mjs:174`). Fine for today's single app instance; limits reset on every redeploy and would silently split (weaken) across replicas. Separately, better-auth resolves client IP from `x-forwarded-for` and — with **no** `advanced.ipAddress.trustedProxies` configured (`auth.ts:211-215` sets only cookie options) — returns `null` unless the header has **exactly one** entry (`@better-auth/core` `ip.mjs:172-191`: `if (forwardedIps.length !== 1) return null`), then buckets all such requests under one shared `no-trusted-ip` key per path (`rate-limiter/index.mjs:239-245`, warns once). The app's own limiter deliberately takes the **rightmost** entry as spoof-resistant (`rate-limit.ts:52-58`) — two different, uncoordinated IP strategies in one request path.

Affected Area:
`src/server/rate-limit.ts:10,52-58`; `src/server/security-guard.ts:49`; `src/server/auth.ts:206-210,211-215`; library sources above.

Evidence:
All quoted. Note the spoofing direction is *conservative* (multi-entry → shared bucket, not per-attacker-fresh keys), so no clean bypass was demonstrated — hence Low, not Medium.

Attack Scenario:
Operator scales to multiple instances → limits become per-instance (effective capacity × N). Or platform appends/forwards multi-entry XFF → library special rules (3/10 s sign-in, 3/60 s reset) degrade to one global bucket per path (availability annoyance / lockout under legitimate load, or uniform small cap for everyone including attackers).

Impact:
Weakened or resettable brute-force protections; inconsistent lockout behaviour; future multi-instance deploy quietly reduces protection.

Reproduction / Test:
Static; local: send `X-Forwarded-For: a, b` to dev → better-auth limiter logs the "could not determine a client IP" warning (assert once).

Root Cause:
Single-instance assumption never externalised; `trustedProxies`/`ipAddressHeaders` left at defaults while the app already solved rightmost-parsing for its own limiter.

Recommended Fix:
Configure `advanced.ipAddress.trustedProxies` (the edge CIDR) or `ipAddressHeaders` consistent with the rightmost strategy; keep one documented limiter strategy; before any scale-out, move all three limiters to Redis/KV (seam noted in AGENTS.md).

Regression Test:
Unit: multi-entry XFF resolves to rightmost client IP under new config; single-entry unchanged.

Verification:
Dev: assert rate-limit key uses resolved IP; warning no longer fires.

---

### [Low] Password-reset and verification tokens travel in URL query strings

Status: Confirmed — accepted industry pattern, documented residual

Risk:
Reset link: `${appUrl}/auth/reset-password?token=…` (`email-senders.ts:164`); verification link: `/api/auth/verify-email?token=…` (`email-senders.ts:305`; library-built equivalents). Query-borne tokens land in browser history, possible reverse-proxy access logs, and (historically) error-reporting URLs — the last is already mitigated by S-06 scrubbing.

Affected Area:
`email-senders.ts:164,305`; better-auth `password.mjs:74-87`.

Evidence:
Code quotes. Mitigations verified: 1 h TTL (`password.mjs:74`), atomic single-use `consumeVerificationValue` (`password.mjs:158`), `revokeSessionsOnPasswordReset` (`auth.ts:166`), sentry scrub (S-06), SameSite=lax cookies, single-tenant origin.

Attack Scenario:
Attacker with access to browser history, shared-device, or host access logs within the 1 h window uses the link. For verification links the window yields `emailVerified=true` for an address the attacker would still need to control to benefit meaningfully; reset links are the higher-value case but revoked sessions + complexity + short TTL bound impact.

Impact:
Narrow token-disclosure window; realistic only with secondary access.

Reproduction / Test:
Static; logs Not Inspected (host log access not available locally — §21 open question).

Root Cause:
Email-link UX standard; library default.

Recommended Fix:
Accept and document (this entry). Optional hardening: ensure host access logs are not retained long-term (§21); consider hash-at-rest tokens if the library adds support (would be an upstream change).

Regression Test:
n/a (accepted); keep S-06 scrub regression tests green.

Verification:
N/A.

---

### [Informational] Account deletion unavailable

Status: Confirmed
better-auth's `POST /delete-user` guards on `options.user.deleteUser.enabled` (`update-user.mjs:294-297`) — not configured (`auth.ts` has no `deleteUser` block) → 404; no app UI exists. GDPR erasure (`/api/privacy/erasure`) redacts **client** data only and does not delete the account or its sessions. Cross-ref §25 (privacy) — an account-deletion workflow (with session invalidation) remains unimplemented.
Recommended Fix: decide product/privacy posture; if required, enable `user.deleteUser` with verification email + audit, and wire a settings UI. Regression: e2e delete → sessions gone, user row handled per policy.

### [Informational] Email change unavailable — no email-change takeover surface

Status: Confirmed
`POST /change-email` guards on `options.user.changeEmail.enabled` (`update-user.mjs:440-442`) — not configured → `CHANGE_EMAIL_DISABLED`; no app UI or client call anywhere. §5's "email-change takeover" threat is therefore **not applicable** in the current build (absence of feature = absence of attack path). Document the support process for users who must change email (today: manual/DB — record runbook in §21/ops).

### [Informational] `freshAge` has no application-level step-up semantics

Status: Confirmed
`freshAge: 12 h` (`auth.ts:203`, comment "sensitive ops require session < 12h old") is only consulted by library endpoints that opt in: account-link (`account.mjs:266`), list-sessions (`session.mjs:343`), and the delete-user inline check (`update-user.mjs:335-338`, feature disabled). The application never reads `session.fresh`; no app-defined sensitive operation (e.g., bank details, API-key creation, team-role changes) requires re-authentication. Recommended: introduce an explicit step-up (password re-entry) for high-impact settings changes — design for §6/§16; correct the comment meanwhile.

### [Informational] `check2fa` duplicated across two guards

Status: Confirmed
Identical logic (grace-period write, 7-day window) exists in `src/server/session.ts:128-153` and `src/server/org.ts:34-57`. Both currently agree; a future fix applied to one file silently diverges the page/API vs org guards. Recommended: export one implementation (session.ts) and import it in org.ts. Regression: typecheck + existing rbac/isolation suites.

---

## Verified-clean inventory (§5 checklist coverage)

| Check | Result | Evidence |
|---|---|---|
| Authentication bypass (pages) | ✅ proxy is presence-only **by design** (documented `proxy.ts:61-67`); real enforcement `requireUser`→`getSession` DB lookup + `assertEmailVerifiedPage` + `assertMfaVerifiedPage` (mandatory, no grace) | `session.ts` |
| Authentication bypass (APIs) | ✅ `requireApiUser`/`requireOrg` both do DB session + emailVerified + mandatory MFA (`session.ts`, `org.ts`); completeness of per-route guard coverage is §6/§9 scope (the SSE stream now checks `sessionHasMfa` too — TB-3b) | threat model TB-3 |
| Sign-up enumeration | ✅ duplicate returns **same generic 200** + synthetic user + password hash for timing (`sign-up.mjs:163-211`); `onExistingUserSignUp` never alters the response (`auth.ts:167-171`) | library source |
| Sign-in enumeration | ✅ unknown email / bad password → identical 401 `INVALID_EMAIL_OR_PASSWORD` + dummy hash (`sign-up`-style, `sign-in.mjs:321-338`); UI maps 401/400 to generic copy (`signin/page.tsx:228-233`) | library + UI |
| Verification-status leak on sign-in | ✅ `EMAIL_NOT_VERIFIED` thrown **only after** password verify succeeds (`sign-in.mjs:333-352`); `sendOnSignIn` likewise post-password — no unauthenticated email trigger | library source |
| Password policy | ✅ 12–128 length (`auth.ts:148-149`) + 3-of-4 classes on sign-up & reset (`route.ts:56-62`, `password-policy.ts`); ⚠️ not on `change-password` (A-08) | wrapper + config |
| Credential stuffing controls | ✅ per email+IP 5/15 min with audit (`route.ts:16,64-71`), library 3/10 s/IP on sign-in (`rate-limiter/index.mjs:304-308`), guard ladder observe→throttle→ban (`security-guard.ts`), Turnstile on `/sign-in/email` when configured; ⚠️ in-memory, reset paths partially dead (A-01, A-09) | wrapper + library |
| Session fixation | ✅ sessions server-minted opaque tokens; no client-supplied session identifier accepted anywhere; sign-in sets fresh cookie; portal session created only after single-use token consumption | `client-auth.ts:116-135`, `sign-in.mjs:354-362` |
| Session token storage | ✅ DB-backed opaque tokens (`Session.token @unique`), **no JWT in application code** (0 grep hits, no jose/jsonwebtoken dep); cookie-cache values signed/JWE by library | schema, grep |
| Cookie configuration | ✅ `httpOnly: true` default (`cookies/index.mjs:37`), `sameSite: "lax"` explicit (`auth.ts:213`), `secure` iff HTTPS (`auth.ts:131,214`), prefix `qtt`; portal cookie explicitly httpOnly/lax/secure/expires (`verify/route.ts:49-55,109-115`) | config + library |
| Token lifetime / invalidation | ✅ sessions 7 d (sliding — see A-02), idle 12 h partial (A-02), reset/verify 1 h, portal magic 15 min single-use atomic (`client-auth.ts:87-99`), invitations 48 h; **password reset revokes all sessions** (`revokeSessionsOnPasswordReset`, `password.mjs:173`); sign-out deletes row + cookie | quoted throughout |
| Password-reset token security | ✅ `generateId(24)` entropy, stored server-side under `reset-password:` identifier, atomic consume-on-use, 1 h expiry, generic responses + 500 ms timing floor for unknown emails (`password.mjs:61-72,157-159`), originCheck on `redirectTo` | library source |
| Recovery predictability | ✅ no security answers/questions; recovery = email token only (A-04 covers 2FA gap) | — |
| Email-change takeover | ✅ N/A — endpoint disabled (A-12) | `update-user.mjs:440-442` |
| Verification bypass | ✅ `requireEmailVerification: true` **plus** app guards closing the `autoSignIn` gap on every guard entry (`session.ts:56-81`, `org.ts:69-71`) — explicit comment documents the gap and fix | guards |
| OAuth account-linking (Google) | ✅ conditional registration (`auth.ts:216-226`); implicit link requires IdP-verified email or trusted provider (`callback.mjs:173`, `account.mjs:209`); only Google configured; link endpoint requires fresh session (`account.mjs:266`) | library + config |
| Open redirects in auth flows | ✅ `safeNext()` same-site-relative-only (`signin/page.tsx:238-246`) feeds both email and Google `callbackURL`; verify-email fixed `callbackURL: "/dashboard"`; portal redirect fixed `/portal`; library `originCheck` validates `callbackURL`/`redirectTo` on POSTs (global middleware `api/index.mjs:159`) and on GET query callbacks (`origin-check.mjs:71-90`, `email-verification.mjs:132`, `password.mjs:97`) | quoted |
| CSRF | ✅ SameSite=lax on all session cookies; global `originCheckMiddleware` validates Origin/Referer on cookie-bearing POSTs (`origin-check.mjs:43-70,96-118`); `formCsrfMiddleware` (Sec-Fetch-Site) on sign-in/sign-up (`sign-in.mjs:245`, `sign-up.mjs:26`); state tokens for OAuth (A-03 excepted) | library source |
| Authentication state races | ✅ reset/portal tokens atomically consumed (`consumeVerificationValue`, `verifyMagicLinkToken` usedAt stamp); session refresh failure deletes cookie instead of half-updating (`session.mjs:196-201`); backup-code rotation via compare-and-set (`backup-codes/index.mjs:216-227`) | library source |
| Concurrent sessions | ✅ allowed by design with full UI: list, per-device revoke, revoke-others (`SessionSettings.tsx`, `SecuritySettings.tsx:280-284`); ⚠️ list freshness (A-07) | UI source |
| Trusted device | ✅ not implemented; `rememberMe` checkbox → `dontRememberMe` session-cookie (no maxAge) vs 7 d cookie (`signin/page.tsx:28,171-179`, `sign-in.mjs:354`) | — |
| 2FA enforcement | ✅ Mandatory TOTP (no disable path, no env flag, no grace): `assertMfaVerifiedPage/Api` in `session.ts`/`org.ts` gate every page + API; `/two-factor/disable`, `/two-factor/send-otp`, `/two-factor/verify-otp` are removed via `disabledPaths`; TOTP 10-attempt lockout + `lockedUntil`; backup codes and passkeys (`userVerification: "required"`) satisfy the challenge; marking + stale-cache clear in the better-auth route wrapper; `auth.mfa_blocked`/`auth.mfa_verified` audit rows *(2026-12-02)* | quoted |
| 2FA secrets at rest | ✅ **TOTP secret and backup codes encrypted** (symmetric with app secret): `two-factor/index.mjs:134-148` (`symmetricEncrypt`, `encryptedBackupCodes`), plugin default `storeBackupCodes: "encrypted"`. **Corrects §4 open question and part of S-13:** the TwoFactor columns are ciphertext, not plaintext (webhook HMAC claim in S-13 unaffected — §18/§25). Passkey public keys/credential IDs live in the new `Passkey` model (no secrets) | library source |
| Portal session integrity | ✅ 192-bit `randomBytes` tokens (magic + session), DB-validated every request (`portal-auth.ts:17-22`, layout `portal/layout.tsx:23-35`), 15 min / 30 d TTLs, atomic single-use, per-IP 5/15 min + 10/15 min limits, generic responses, Turnstile hook (unconfigured today), fixed redirect | `client-auth.ts`, routes |
| Invitation security | ✅ 48 h expiry, accept requires session + exact recipient email, listing requires verified email, cancel/roles RBAC-gated (`create` owner/admin only, `auth.ts:59,83,105,126`) | library + config |
| Sign-out | ✅ server session row deletion + cookie clear; CSRF-protected (SameSite + origin check); portal signout clears cookie `maxAge:0` | `sign-out` via catch-all, `signout/route.ts:21-27` |
| Guard/Turnstile wiring that DOES match | ✅ `/sign-in/email`, `/sign-up/email`, `/reset-password` match `TURNSTILE_PATHS` (library endpoints confirmed at `sign-in.mjs:242`, `sign-up` + `password.mjs:130`); portal `request-link` has its own Turnstile+limit+audit | wrapper + library |
| Tests covering auth | ✅ e2e `auth.spec.ts` (bad creds, redirect, complexity, signup→verify, unverified redirect), `rbac.spec.ts`, **`mfa.spec.ts` (mandatory challenge, TOTP, backup code, passkey enrolment, settings, reset script smoke)**; unit `password-policy`, `security-guard`, `client-auth` (portal), `existing-signup-emails`, **`session-gate.test.ts` (MFA state/destination/guards)**; integration `portal-api`, `rbac-api`. **Gaps:** no test for `TURNSTILE_PATHS`↔real-endpoint matching, idle timeout, invitation accept, OAuth state | test tree grep |

Threat-model cross-check: **T2 (stuffing)** — controls confirmed with residuals A-01/A-05/A-09 + Turnstile-config open question. **T5 (stolen cookie)** — cookie flags, revoke tools, reset-revocation confirmed; idle-timeout weakness = A-02, targeted-revoke visibility = A-07. **T3 portal leg** — verified clean here; `/s/[token]` leg remains §16. **T4** — §13. Correction to threat model TB-4 row: Turnstile's "4 paths" include one phantom path (A-01), and the sign-up path has no per-email limit (A-05).

## Safety-gate compliance log (§0)

- Local/read-only by default: all evidence from working-tree source, installed package source, and greps/globs. No production authentication endpoint was called; **no sign-in attempt against quotetotax.com** (S-02 live verification remains Not Executed — Production Safety Restriction).
- One runtime DB interaction: EXPLAIN (parse-only, never executes, zero writes) ×2 against the connected Postgres + one read-only `count(*)`. Both EXPLAINs failed at parse as expected; baseline succeeded. Temp script `.audit-oauth-sql-check.mts` created at repo root, run, **deleted** (`Test-Path` → False).
- No high-volume requests, no exploit attempts against live users, no emails sent, no sessions/accounts created or modified, no config or secret changes.
- No secret values printed anywhere; DB output reduced to booleans/type names and an error code (`42601`).
- No application code modified — this report and the session-state update are the only file changes. Gates re-run after writing (see below).
- Findings that would require intrusive live testing (production flood timing, live session ageing, provider OAuth round-trip) are marked **Not Executed — Production Safety Restriction** with safe local equivalents provided.

## Immediate actions for the operator

1. **A-01/A-05 (do together):** fix `TURNSTILE_PATHS` to `/request-password-reset`; move `RESET_LIMIT` to that path; add per-email caps on `/sign-up/email` + `/send-verification-email`; extend guard observation beyond `200+set-cookie`.
2. **Confirm Turnstile configuration on the host** (open question — decides residual risk for A-01/A-05 and the §2 threat-model row).
3. **A-02:** centralise session retrieval so `requireOrg` applies idle timeout, and stop relying on `updatedAt` (library-rewritten) for idleness; fix the "absolute 7 d" comment/behaviour.
4. **A-03:** rewrite OAuth state store with Prisma + value comparison + tests; until then, treat Xero/QuickBooks/FreeAgent connect as broken (it cannot work today).
5. **A-04 ✅ done 2026-12-02:** backup-code entry added to the MFA challenge, passkeys now satisfy MFA, and `npm run auth:reset-mfa` provides the audited operator recovery path (the `REQUIRE_2FA` mode no longer exists).
6. **A-06:** build `/auth/accept-invitation` (or pause invitation emails). Correct recon doc line claiming the page exists.
7. **A-07/A-08:** session-list fallback with bulk revoke; apply complexity check to `/change-password` (or disable it).
8. Carried user actions: **S-02 password rotation still OPEN** (user confirmed not yet done); **S-03 accepted as-is** (decision recorded 2026-09-23 — e2e/README constants depend on it).

## Open questions carried forward

- **Is Turnstile configured on the host** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`)? AGENTS documents "unconfigured = current behaviour" — confirm for production; decides A-01/A-05 exploitability.
- Does the edge/CDN deliver a **single-entry** `X-Forwarded-For`, and what is its CIDR for `trustedProxies`? (A-09; §21/infra.)
- Are host access logs retaining query strings (reset/verify tokens)? Retention policy? (A-10; §21.)
- *(resolved this section)* `TwoFactor.backupCodes` / `secret` storage = **encrypted at rest** via app-secret-derived symmetric encryption (not plaintext, not hashed) — closes the §4 open question; partially corrects S-13 (webhook HMAC claim still open → §18/§25).
- *(carried from §4)* CI `secrets.DATABASE_URL` target (§21); `SENTRY_DSN` set on the host? (§18); full host env inventory (§21).

---

*Section 5 complete. Next: §6 Authorisation and Access-Control Audit (role matrix, `authorizeOrg`, `requireOrg` completeness across all 218 route files, `/api/events` TB-3b, privilege escalation) — await operator "go".*
