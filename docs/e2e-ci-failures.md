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


## Closed — fixed before baseline run

| Was | Fix |
|---|---|
| rbac.spec.ts:62 sidebar org display ✘×3 (mobile) | viewport-aware rewrite (bottom nav + account-menu Business row) — verified ✓ in CI baseline |
| shell.spec.ts:19 /invoices undersized tap targets ✘×3 | `Mine` toggle `size sm→md` (44px) — verified ✓ in CI baseline |
| tax-quarters strict-mode/modal/timeout issues, bank-details + invoice-share mobile settings nav, 60s networkidle stall in `gotoStable` | see commit `abce73f` |

## Not yet evaluated

- None — galaxy-s8 + iphone-15 ran in 36190304042 and failed with the same root causes.

## Next actions (in order — one at a time, verify after each)

1. ~~**RC1**~~ **done:** `awaitingNavigation` spinner gate in `QuoteEditor` + `gotoNewQuote` helper at the 4 call sites → verified: money-flow/phone-flow/invoice-share chromium + pixel-7 **8 passed**.
2. ~~**RC2a**~~ **done:** `openSettingsSection` waits for the loaded nav (`toBeAttached` on `#settings-section`) before choosing a control → verified with step 3 run.
3. ~~**RC2b**~~ **done:** `gotoStable` retries up to 3× on an interrupted navigation → verified: bank-details + invoice-share all 6 projects **24 passed**.
4. ~~**RC3**~~ **done:** diagnosed from the report artifact (password-change race on the shared owner account — see the RC3 row above); lock + wait/retry in `signIn` + no-revoke in `submitChange` → verified: user-profile ×4 overlapping **4 passed** (was 1/4), auth + user-profile combined ×4 ×2 projects **16 passed** (was 8 passed / 4 failed).
5. ~~**RC4**~~ **done:** `awaitQuoteAutosave` helper (blur-commit + wait for the cost-carrying PATCH) in `money-flow` + `invoice-share` before the status blitz — see the RC4 section above → verified: both specs ×6 projects **12 passed** (was 1 failed ×3 + 2 flaky).
6. Gates: `lint → typecheck → test` ✓ (`lint` exit 0, `tsc` clean, 1697 unit tests incl. mobile-compat, `test:mobile` 12), then a full local CI-mode `npm run test:e2e` — **done: 360 passed / 0 failed / 0 flaky, exit 0 (16.4m), 2026-09-26.**
7. Commit, push to `audit/ai-llm-security`, watch `e2e · cross-browser` — **pending** (only if step 6 is green).

Re-check the shared-DB rule: no local `npm run test:e2e` / `scripts/e2e-setup.ps1` while a CI e2e run is in flight.
