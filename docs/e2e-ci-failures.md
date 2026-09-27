# E2E CI failures — isolation log

Tracking doc for the `e2e · cross-browser` required check on PR #22 (`audit/ai-llm-security`).
Return here after each CI run; update the Status column.

## Context

- **Baseline run:** [36184829265](https://github.com/ElvenRook/QuotetoTax/actions/runs/36184829265) @ `d8189bb`, killed by `timeout-minutes: 45` at test **258/360** (mid pixel-7). Playwright printed **no failure summary** (cancel skips it), so exact assertion errors were never captured — this doc lists *which* tests failed, not *why*.
- **Diagnostic run:** [36190304042](https://github.com/ElvenRook/QuotetoTax/actions/runs/36190304042) @ `d238bdb` — `timeout-minutes: 90` + `upload-artifact: always()`. **Completed: 4 failed / 17 flaky / 339 passed (46.3m).** Full summary pulled via `gh run view 36190304042 --job 108253558702 --log`; the 21 entries collapse into 3 root causes (RC1–RC3 below).
- **Confounder:** CI `secrets.DATABASE_URL` **is the same Neon database as local `.env`** (owner id `cmua03mz6000nrma0vdzw2oz3` matches both). During the baseline run, local verification suites were running against the same DB (overlap ≈20:32–21:02, covering the firefox/webkit/pixel-7 failures). Never run local e2e while CI e2e is in flight.
- **Environment:** ubuntu-latest 2-vCPU, `CI=true` → `next start` prod build, workers=2, retries=2, expect timeout 15s, test timeout 120s (180s for money-flow/phone-flow via `setTimeout`).
- All listed tests **pass locally** under `CI=1` (full run 2026-09-25: 358 passed / 0 failed / 2 flaky).

## Failed (run 36190304042 — 4 blocked, all RC1)

| # | Spec:line | Test | Failing projects | Exact error |
|---|---|---|---|---|
| 1 | `phone-flow.spec.ts:4` | quick-added client with a phone enables WhatsApp on the quotation | chromium ×3 | `fillStable` → `expect(locator).toHaveValue` failed: `locator('#q-title')` expected `"WA Quote <stamp>"`, received `"New quotation"` (34 × resolved, 15s) — `helpers.ts:90` ← `phone-flow.spec.ts:13` |
| 2 | `money-flow.spec.ts:4` | money-flow journey | pixel-7 ×3, galaxy-s8 ×3, iphone-15 ×3 | same `#q-title` error — `money-flow.spec.ts:18` |
| 3 | `invoice-share.spec.ts:5` | create invoice via job, send, share… | (all flaky now, recovered on retry) | same `#q-title` error — `invoice-share.spec.ts:29` |
| 4 | `money-flow.spec.ts:4` | money-flow journey | chromium (flaky) | same `#q-title` error |

**RC1 — fill during the create→redirect window (16 of 21 entries).** `/quotations/new` POSTs the draft, `setQuote(quote)` renders the form (`QuoteEditor.tsx:242`), and `router.replace(/quotations/{id})` is already in flight. Tests fill `#q-title` in that window; the route-segment change remounts the editor from server props → the fill is wiped and every retry lands in the same window on slow CI (2-vCPU + Neon RSC fetch). Locally the navigation wins the race → "passes locally".

## Flaky — recovered on retry (run 36190304042 — 17 entries)

| Spec:line | Test | Failing projects | Root cause |
|---|---|---|---|
| `bank-details.spec.ts:5` | can set and clear bank details | firefox, webkit (`selectOption` 120s hang), iphone-15 (`page.goto … interrupted by another navigation to /settings`) | **RC2a:** `openSettingsSection` checks the desktop section button once — during the `/settings` skeleton (`Settings.tsx:201`, before `/api/business` resolves) neither control exists, so it falls through to `#settings-section`, which appears only after load but is `lg:hidden` at desktop width → `element is not visible` ×219 until the 120s test timeout. **RC2b:** after Save, `router.refresh()` (`Settings.tsx:320`) is in flight when the test calls `gotoStable("/settings")` again → Playwright "interrupted by another navigation". |
| `phone-flow.spec.ts:4` / `:35` | phone title fills | firefox, galaxy-s8, webkit, pixel-7, iphone-15 | RC1 |
| `invoice-share.spec.ts:5` | invoice share | chromium, webkit, pixel-7, galaxy-s8 | RC1 (+ uses `openSettingsSection`) |
| `money-flow.spec.ts:4` | money-flow | chromium | RC1 |
| `auth.spec.ts:19` | sign-in succeeds and lands on the dashboard | firefox, iphone-15 | **RC3 — confirmed from the report artifact.** `error-context.md` shows `alert: Incorrect email or password.` with the correct credentials filled: the submit was rejected, not slow. Both failures overlap a concurrent `user-profile.spec.ts` run to the second (firefox 21:23:33–21:23:51 vs chromium user-profile 21:23:20–21:23:49; iphone 21:52:47–21:53:07 vs galaxy-s8 user-profile 21:52:34–21:53:07) — that test changes the **shared** owner password mid-run (seed → temp → seed), so any concurrent `signIn()` racing the window is rejected. Fix: cross-worker credentials lock (`acquireOwnerCredentials` in `helpers.ts`) held around the change window, `signIn` waits on it (pre-submit recheck + bounded wrong-password retry closes the check-to-submit gap), and `submitChange` unchecks "Sign out all other devices" (revoke-others was 401-ing other workers' sessions — reproduced locally as `401 UNAUTHORIZED` instead of `400 INVALID_PASSWORD`, confirmed in trace network entries). |

- `tax-quarters.spec.ts` no longer fails (absent from the run) — closed.
- galaxy-s8 + iphone-15 were reached this time; failures match the other projects.

## Failed (local CI-mode run 2026-09-26 — 357 passed / 1 failed / 2 flaky)

| Spec:line | Test | Failing projects | Exact error |
|---|---|---|---|
| `money-flow.spec.ts:54` | money-flow journey | firefox ×3 (all retries) | `locator.click: waiting for getByRole('button', { name: 'Create invoice' })` — 180s timeout; `error-context.md` shows the job page at "No cost entries yet" |
| `money-flow.spec.ts:54` | money-flow journey | chromium (flaky, passed on retry) | same `Create invoice` gate |
| `invoice-share.spec.ts:62` | invoice share | chromium (flaky, passed on retry) | same `Create invoice` gate |

**RC4 — accept-to-job snapshots the quotation before the debounced autosave lands.** The `Create invoice` button only renders when `job.costEntries.length > 0` (`JobDetailPage.tsx:207`), and `acceptQuoteToJob` (`job-costing.ts:484`) copies the quote's *confirmed, positive-total* line items at accept time. Traced from `test-results/money-flow-…-firefox-retry1/trace.zip` — network order in the failing run:

```
PATCH  /api/quotations/{id}   14:17:22   (details flush)
POST   …/status               14:17:28   (Mark as sent)
POST   …/status               14:17:28   (Mark accepted)
POST   …/accept-to-job        14:17:29   ← job created, line not yet in DB
PATCH  /api/quotations/{id}   14:17:29   ← line-items autosave lands AFTER accept
```

Root cause: `MoneyInput` commits **only on blur** (`inputs.tsx:132`), so the unit cost enters editor state exactly when the test clicks "Mark as sent" — starting the 900ms autosave debounce *then*. The status blitz (Mark sent → Mark accepted → Accept to job) completes inside that window, so `acceptQuoteToJob` reads a quotation whose line either doesn't exist yet or has `totalPence = 0` → job with 0 cost entries → no button. The DB afterwards *does* contain the line (the late PATCH still succeeds), which is why post-mortem inspection looked contradictory. A human can't hit a sub-second window (two confirm dialogs), so the fix is test-side: `awaitQuoteAutosave(page, '"unitCostPence":5000')` in `helpers.ts` — blurs the focused money field (committing it) and waits for the PATCH **whose request body carries the cost** before the status blitz. Waiting on the body marker (not the save-state header) also ignores older in-flight PATCHes whose success could mark the header "saved" without the money field in them.


## Failed (CI run 36252269727 — 24 failed / 3 flaky / 333 passed)

| Spec:line | Test | Failing projects | Exact error |
|---|---|---|---|
| `tax-quarters.spec.ts:5` | renders the tax quarters dashboard | **all 6** (chromium, firefox, webkit, pixel-7, galaxy-s8, iphone-15) | `toBeVisible` marker timeout 15s — `error-context.md` shows an **authenticated** page (heading "Tax Quarters" visible, sidebar rendered) stuck at `status "Loading"` |
| `tax-quarters.spec.ts:58` | renders the expenses page | **all 6** | same — marker never appears, page loading forever |
| `money-flow.spec.ts:4` | money-flow journey | pixel-7, galaxy-s8, iphone-15 | `toHaveURL` — stays on `/clients/new` after "Add client" (POST never completes) |
| `user-profile.spec.ts:63` | change password | pixel-7, galaxy-s8, iphone-15 | `Password changed.` / dialog alert never appears (POST never completes) |
| `invoice-share.spec.ts:5` | invoice share | galaxy-s8, iphone-15 | `Payment amount` / `Settings saved.` waits |
| `clients-import.spec.ts:9/:40/:65` | import flows | iphone-15 | `N ready to import` never renders (preview API never completes); `:104` flaky |
| `phone-flow.spec.ts:34` | phone flow | iphone-15 (galaxy-s8 flaky) | stays on `/clients/new` |
| `bank-details.spec.ts:5` | bank details | iphone-15 (flaky) | `Settings saved.` never appears |

**RC5 — `/api/tax-quarters` fans out ~85 sequential DB queries; on the runner every data fetch overruns the 15s expect timeout and the Prisma-pool pressure cascades into every other DB-backed test.**

Evidence (from the `playwright-report` artifact, not inference):

- `tax-quarters-…-chromium/error-context.md`: the session is valid and the app shell + heading render — the page is parked on `status "Loading"`. A credentials/sign-in race (the theory Copilot posted for this run) cannot produce this signature; it strands tests at `/auth/signin`. The 6 `auth.signin_failed` warnings in the job log are `auth.spec.ts:9`'s *intentional* wrong-password test (6 projects × 1 run), and `auth.complexity_blocked` is `auth.spec.ts:72` — both benign. `auth.spec` passed everywhere.
- `trace.zip` network log: `/api/tax-quarters` and `/api/export/preview` end the trace at status `-1` (never completed) while `get-session`, `team/teams`, `notifications`, `organization/list` all returned 200 in the same session. No 401/403 anywhere in the run.
- Every failing test was **post-authentication** (content-marker waits on signed-in pages); no test failed stuck on `/auth/signin`. A broken shared password would have mass-failed `signIn` across the suite — 333 tests passed.
- Mobile-only clustering (pixel-7/galaxy-s8/iphone-15) is the latency/CPU sensitivity of the slowest projects, not credentials — a race hits whichever project overlaps the change window, regardless of device.

Root cause in code: `buildQuarterSummary` (`src/lib/calc/quarterly.ts`) issued one `quotationLineItem` query **per invoice** (N+1) inside `buildYearToDateSummary`'s 4-quarter loop — 20 + N queries, where the e2e owner org has **68 invoices / 65 with source quotations in the current tax year** ⇒ ~85 sequential round trips. On top of that, `GET /api/tax-quarters` called `computeTurnoverAndForm` → the full year-to-date summary **just to get a turnover total** (a second ~85), and the page fires `/api/export/preview` (a third) concurrently. At the runner's centralus → Neon London RTT (~75ms/query) each chain is 6–17s; `clientApi` has no fetch timeout and `useAsyncData` stays `loading=true` until the request settles, so the 15s marker never appears — on all 6 projects, on every retry. Aborted requests (gotoStable reloads, test teardown) leave server-side query chains running, stacking more work onto the same 5-connection Prisma pool and delaying the unrelated POSTs behind them (`/api/clients`, change-password, import preview, settings save) — which is exactly the "stays on `/clients/new` / never shows `Settings saved.`" cluster, and why `⨯ Error: The destination stream closed early` appears 25× as clients disconnect from stalled streams.

Fix (server-side, benefits production too — the same fan-out runs on every dashboard/expenses/export page hit):

1. `loadQuarterSummaries` in `src/lib/calc/quarterly.ts`: batches each quarter's work into **6 queries** (invoices, credit notes, mappings, tax quarters, line items `where quotationId in […]`, expenses) and assembles per-quarter summaries in JS with byte-identical semantics (bucketing replicates the old `gte/lte` boundary behaviour, distribution/rounding helpers untouched).
2. `computeTurnoverAndForm` (`src/server/tax-quarters.ts`): replaces the full YTD build with **2 aggregate queries** over the tax-year range (`gt: 0` on invoices to mirror the `total > 0` distribution filter; credit notes summed unfiltered; range = `taxYearStart..taxYearEnd`, which is exactly the union of the 4 quarter ranges).

Result: the tax-quarters page dropped from ~250 sequential queries per load to ~15. Verified: `lint` 0, `typecheck` 0, `npm run test` **1697/1697** (incl. `tests/integration/mtd-quarterly.test.ts`, which asserts the exact quarter/YTD totals, cash+accruals, statuses and expense categories — the equivalence safety net), full local CI-mode e2e **360 passed / 0 failed (16.4m)**.

Not adopted from the Copilot review: isolating `user-profile.spec.ts` onto a dedicated account is reasonable hygiene (removes shared mutable state; the fail-open `LOCK_WAIT_MS` escape in `helpers.ts` could then be dropped) but it does not explain — and would not fix — the tax-quarters signature above, where sign-in already succeeded. Track as optional hardening if the credentials coupling ever shows up again.

## Run 36264608501 (PR #23) — cancelled at the 90m job timeout

| Symptom | Detail |
|---|---|
| `e2e · cross-browser` | **cancelled** at `timeout-minutes: 90` (e2e step ran 19:05–20:32Z); the lint/typecheck/test gate passed |
| Sign-in wall | every pixel-7 test + webkit user-profile failed with the seed account rejected (`/auth/signin` instead of `/dashboard`); chromium clean |

Diagnosis (from the uploaded `playwright-report` artifact):

1. Attempt 1 of `user-profile.spec.ts` failed at the step-8 sign-out URL wait (15s default, slow runner) — the password had already been restored, seed intact.
2. Retry 1: the real seed→temp change POST (19:31:28Z) **never completed inside the 15s toast assertion** (trace `time=-1`; neighbouring auth calls took 6.6–7.7s) → `expect(...'Password changed.')` failed, the test aborted **before its restore step**, and `finally` only released the credentials lock — so the change landed server-side with nothing left to undo it.
3. Retry 2 died at the initial seed sign-in (password was now TEMP) before reaching a change of its own.
4. Password left as TEMP → every later sign-in rejected → each pixel-7 test burned 3 × 15s URL waits → 90-minute job timeout → cancel.

Fix (this branch — response-gated waits + finally restore):

- `submitChange` gates on the `/api/auth/change-password` **HTTP response** (45s) instead of racing the toast; `signOutViaMenu` waits for the sign-out response and allows 30s for the URL; `signInWith` 30s URL; success-toast/dialog-hide assertions 30s.
- `passwordState` (`seed`/`temp`/`unknown`) tracked at module scope so retries inherit the previous attempt's truth; `finally` first races any in-flight change (≤15s), then runs `restoreSeedAfterAbort` when state ≠ seed (re-sign-in with TEMP falling back to SEED, stale-dialog close, TEMP→seed change; a rejected current-password counts as already-restored) — always before releasing the lock, loud throw after 2 attempts. The next CI run heals regardless via e2e-setup's force-refresh.
- `test.setTimeout` 240s → 480s; helpers `LOCK_STALE_MS` 300s → 660s to stay above it.

Verified: lint 0, typecheck 0, local `npx playwright test user-profile --project=webkit` **passed (17.2s)**.

## Run 36271436400 (PR #23, head `204c733`) — cancelled at 90m again, but the code is clean

| Symptom | Detail |
|---|---|
| `e2e · cross-browser` | **cancelled** at `timeout-minutes: 90` (tests 21:04–22:30Z); `lint · typecheck · test · audit` passed, `security` passed |
| Progress at cancel | 416 attempts in 86m, still mid `iphone-15` — no Playwright summary (cancel skips it) |
| Failures | 24 tests exhausted all 3 attempts; **all 24 on mobile projects** (pixel-7 3, galaxy-s8 11, iphone-15 10), **0 on chromium/firefox/webkit** |

Evidence (job log + the uploaded `test-results/` — 75 `error-context.md` files):

1. **Whole-suite slowdown, not a regression.** Same test, green run 36259808021 → this run: `shell.spec /dashboard` chromium 9.1s → 16.9s; `rbac owner access` pixel-7 20.9s → 39.8s, iphone-15 27.5s → 43.5s; `auth sign-in` galaxy-s8 22.0s → 1.3m. Green run's six projects took 40.6m end-to-end (60 tests each, zero retries); here chromium 7.1m / firefox 7.6m / webkit 10.2m / pixel-7 18.3m / galaxy-s8 26.4m / iphone-15 25.4m+ (incomplete).
2. **Every failure is "the server never answered"** — the RC5 signature, none is a touch-target or DOM assertion: `tax-quarters` parked on `status "Loading"` (15s marker); `user-profile` `page.waitForResponse: Timeout 45000ms exceeded` on the change-password POST; `clients-import` `2 ready to import` never renders; `phone-flow` `+44 7700 900123` never appears; `bank-details` `#settings-section` not attached (settings nav never loaded).
3. **Nothing from this branch failed.** No `expectTapTargets`/44px assertion appears in any of the 75 error contexts, and `responsive-audit.spec.ts` was skipped in CI as designed (`test.skip(!!process.env.CI)`, 6 skips).
4. **Local check (this branch, all 6 projects, 13.1m): 365 passed / 1 failed.** The single failure is `responsive-audit` (skipped in CI) and it is a *real* finding, not a flake: `375 /dashboard tap-targets :: undersized tap targets: A 127x36px Dispatch board` → tracked as cleanup below.

**Fix applied:** `timeout-minutes` 90 → 150 on the e2e job. A degraded run must be allowed to finish — cancelling at 90m produced two runs with no summary and no usable signal.

**Root cause still the shared compute, unchanged by this PR.** Neon CLI (`neon projects list` / endpoint `ep-rapid-waterfall-zapfciel` on the only branch `production`): region `aws-eu-west-2`, autoscaling **0.25–2 CU**, `pooler_enabled: false`, `suspend_timeout: 0`. CI runs from GitHub's `centralus` → ~75ms RTT per query (RC5), and 2 CU backs the Next.js server, both CI workers *and* any local/production traffic at once — the green run (17:43Z) and the two cancelled runs (19:01Z, 21:00Z) hit the same branch. Raising `timeout-minutes` treats the symptom; the structural options, if this recurs, are a **dedicated CI branch** (Neon branches get their own endpoint, so CI stops sharing compute with local + prod) or a higher `autoscaling_limit_max_cu` — both are account-level changes, not repo changes.


## Run 36317521814 (PR #23, head `225ac11`) - 150m cap held, first clean summary: 7 failures, all 15s marker waits

| Symptom | Detail |
|---|---|
| `e2e · cross-browser` | **failed** (tests 12:02-13:09Z, `351 passed / 7 failed / 2 flaky / 6 skipped` in 1.1h, exit 1) - no cancel; `lint · typecheck · test · audit` passed |
| Failures | money-flow (pixel-7, galaxy-s8, iphone-15), invoice-share (galaxy-s8, iphone-15), tax-quarters x2 (iphone-15) - **all mobile, 0 on chromium/firefox/webkit** |
| Flaky (passed on retry) | galaxy-s8 tax-quarters, iphone-15 `clients-import:65` |

Evidence:

1. **Every failure is a 15s assertion waiting on a server-state marker**, never a touch-target or DOM-shape assertion: `Sent`/`Accepted` badges (`money-flow:48/50`, `invoice-share:57`), the `Payment amount` panel after `Send invoice` (`money-flow:64`, `invoice-share:79`), `#settings-section` attach (`invoice-share:12`), the tax-quarters timeline marker (`tax-quarters:15`).
2. **Whole-suite slowdown again**, not a regression: 66m vs the green run's 40.6m (1.6x). Checked the obvious suspects - Neon `production` table sizes are tiny (`Invoice` 200 kB, `Quotation` 456 kB) and there were no stalled/long-running queries, so it is not data growth; what is left is the shared 0.25-2 CU compute plus ~75ms `centralus -> aws-eu-west-2` RTT, amplified by mobile projects' CPU cost on a 2-worker runner.
3. **Nothing from this branch failed.** The branch's only UI diff is the password-eye button; `Payment amount` is `MoneyInput aria-label` in `src/components/invoices/PaymentsPanel.tsx`, untouched.

**Fix applied (test budget, not app code):** CI runners see latencies local runs never see, so give them headroom instead of pinning every wait to 15s.

- `expect.timeout` **15s -> 45s in CI** (local keeps 15s); default test `timeout` **120s -> 180s in CI**.
- Long journeys (`money-flow`, `invoice-share`, `phone-flow`, `clients-import`) `test.setTimeout` **180s -> 300s** so the longer waits still fit inside one attempt.
- Dropped the hardcoded `{ timeout: 15_000 }` overrides (auth x4, tax-quarters x2) and the `signIn` URL probe so they inherit the same budget instead of ignoring it.

Verified: `lint` 0, `typecheck` 0.

## Run 36322349784 (PR #23, head `04bb6e2`) - 7 failed / 1 flaky / 352 passed (1.8h): the 45s widen fixed the marker waits, the remaining failures are all data-layer stalls on explicit sub-budgets

| Symptom | Detail |
|---|---|
| `e2e · cross-browser` | **failed** (tests 13:29-15:15Z, 352 passed / 7 failed / 1 flaky / 6 skipped in 1.8h, exit 1); `lint · typecheck · test · audit` passed |
| Failures | invoice-share (galaxy-s8, iphone-15), user-profile change-password (galaxy-s8, iphone-15), money-flow (iphone-15), tax-quarters x2 (iphone-15) - **all mobile again, 0 on chromium/firefox/webkit** |
| Flaky | iphone-15 `phone-flow:4` (`gotoNewQuote` URL wait, passed on retry) |

Evidence (full job log, `gh run view 36322349784 --log-failed`):

1. **The previous fix worked where it applied.** Run 188's seven 15s marker failures (`Sent`/`Accepted` badges, `Payment amount`, `#settings-section`, timeline marker) all passed at the new 45s expect budget - the failure set turned over completely, not a subset.
2. **Every remaining failure waits on an explicit budget that the config widen did not touch**, or on the test's own cap:
   - `awaitQuoteAutosave` **30s** (`helpers.ts`) - money-flow iphone-15 failed at `money-flow:44`, invoice-share iphone-15 hit the whole-test cap inside the same wait (`invoice-share:53`);
   - `submitChange` **45s** default (`user-profile.spec.ts:43`) - the `/api/auth/change-password` response never arrived on galaxy-s8 + iphone-15 (both attempts);
   - `gotoNewQuote` **60s** (`helpers.ts:150`) - phone-flow iphone-15 flaky;
   - default expect **45s** - tax-quarters timeline/expenses content markers (`tax-quarters:15`, `:76`) - the heading rendered (SSR) but the data fetch parked past 45s;
   - invoice-share galaxy-s8 spent its whole **300s** test cap before `POST /api/invoices/{id}/share` (`invoice-share:83`) - the same "server never answered" signature as RC5, plus 30x `⨯ Error: The destination stream closed early` in the webServer log (clients disconnecting from stalled streams).
3. **Environment, not this branch:** the last green e2e anywhere was run 36259808021 on `audit/ai-llm-security` at 44.2m (26/09 17:39Z); the *same code* on main (caae79b) was then **cancelled at 90.6m** at 18:24Z, and nothing on any branch has finished green since - runtimes 66m -> 110m on this branch while the mobile projects' data waits stretched past every ceiling.

**Fix applied (test budget, same treatment one level up):**

- CI `expect.timeout` **45s -> 90s**; CI default test `timeout` **180s -> 240s**.
- `awaitQuoteAutosave` **30s -> 90s in CI** (local keeps 30s); `submitChange` default **45s -> 90s** (and the seed-restore override 30s -> 90s); `gotoNewQuote` **60s -> 90s**; invoice-share `test.setTimeout` **300s -> 360s**.

Cost control: on a healthy run every wait resolves in seconds, so a higher ceiling only costs time on attempts that were already going to fail - the green-run wall clock is unchanged. Structural options remain the ones listed under run 36271436400 (dedicated Neon CI branch / higher `autoscaling_limit_max_cu`) if stalls outgrow any ceiling.

Verified: `lint` 0, `typecheck` 0.

## Closed — fixed before baseline run


| Was | Fix |
|---|---|
| rbac.spec.ts:62 sidebar org display ✘×3 (mobile) | viewport-aware rewrite (bottom nav + account-menu Business row) — verified ✓ in CI baseline |
| shell.spec.ts:19 /invoices undersized tap targets ✘×3 | `Mine` toggle `size sm→md` (44px) — verified ✓ in CI baseline |
| tax-quarters strict-mode/modal/timeout issues, bank-details + invoice-share mobile settings nav, 60s networkidle stall in `gotoStable` | see commit `abce73f` |

## Not yet evaluated

- None — galaxy-s8 + iphone-15 ran in 36190304042 and failed with the same root causes.

## Open cleanup (non-blocking, CI-skipped test found it) — closed 2026-09-27

- ~~`responsive-audit.spec.ts` @375px: `/dashboard` renders a **127×36px** `Dispatch board` link — under the 44px floor~~ → fixed with `min-h-11` on the row link; responsive-audit re-run 0 issues.
- Follow-up local sweep (`tests/e2e/responsive-sweep.spec.ts`, CI-skipped, 320/414/1024/1440 + lg-flip) found and fixed two more: `PaymentsCard` implicit grid track sized to min-content (312px → 345px scrollWidth @320 — `grid-cols-1` + `min-w-0` on cells) and the bottom-nav row (10 tabs + FAB = fixed 421px) clipping Settings/FAB at ≤414px (labels now `sr-only` below `sm`, `py-3` → 44px tall). Gates: lint 0 · tsc 0 · test 1708 · audit 0 · both specs 0 issues.

## Next actions (in order — one at a time, verify after each)

1. ~~**RC1**~~ **done:** `awaitingNavigation` spinner gate in `QuoteEditor` + `gotoNewQuote` helper at the 4 call sites → verified: money-flow/phone-flow/invoice-share chromium + pixel-7 **8 passed**.
2. ~~**RC2a**~~ **done:** `openSettingsSection` waits for the loaded nav (`toBeAttached` on `#settings-section`) before choosing a control → verified with step 3 run.
3. ~~**RC2b**~~ **done:** `gotoStable` retries up to 3× on an interrupted navigation → verified: bank-details + invoice-share all 6 projects **24 passed**.
4. ~~**RC3**~~ **done:** diagnosed from the report artifact (password-change race on the shared owner account — see the RC3 row above); lock + wait/retry in `signIn` + no-revoke in `submitChange` → verified: user-profile ×4 overlapping **4 passed** (was 1/4), auth + user-profile combined ×4 ×2 projects **16 passed** (was 8 passed / 4 failed).
5. ~~**RC4**~~ **done:** `awaitQuoteAutosave` helper (blur-commit + wait for the cost-carrying PATCH) in `money-flow` + `invoice-share` before the status blitz — see the RC4 section above → verified: both specs ×6 projects **12 passed** (was 1 failed ×3 + 2 flaky).
6. Gates: `lint → typecheck → test` ✓ (`lint` exit 0, `tsc` clean, 1697 unit tests incl. mobile-compat, `test:mobile` 12), then a full local CI-mode `npm run test:e2e` — **done: 360 passed / 0 failed / 0 flaky, exit 0 (16.4m), 2026-09-26.**
7. ~~Commit, push to `audit/ai-llm-security`, watch `e2e · cross-browser`~~ **done:** run 36259808021 all green (lint job 14m12s, e2e 44m15s) → PR #22 merged as `caae79b` 2026-09-26, Railway deployed, prod smoke OK.

Re-check the shared-DB rule: no local `npm run test:e2e` / `scripts/e2e-setup.ps1` while a CI e2e run is in flight.
