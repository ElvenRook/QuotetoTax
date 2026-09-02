# Cross-browser testing (Playwright)

## Target matrix

| Engine | Project | Notes |
|--------|---------|-------|
| Chrome | `chromium` | Desktop |
| Edge | — | Chromium-based; covered by `chromium` |
| Firefox | `firefox` | Desktop |
| Safari | `webkit` | Desktop |
| Android Chrome | `pixel-7`, `galaxy-s8` | Mobile viewports; Firefox Android / WebView deliberately excluded |
| iOS Safari | `iphone-15` | Mobile viewport + WebKit quirks |

## How it works

- **Port 3100**, throwaway `prisma/e2e.db` (seeded by `scripts/e2e-setup.ps1`).
  The e2e dev server builds into `.next-e2e` (`NEXT_E2E_DIST=1`) so it can run
  alongside the normal dev server on :3000 (which uses `.next-dev`). In CI the
  production build uses the default distDir (`.next`) and `next start`.
- **Suite:** 192 tests across 9 spec files (auth, bank details, client flow,
  client CSV import, invoice share, money journey, phone/WhatsApp, app shell,
  tax quarters + expenses) × 6 projects. `tests/e2e/helpers.ts` holds the
  shared utilities.
- **Run:** `npm run test:e2e` (re-seeds DB, then runs), `npm run test:e2e:ui`
  for the interactive runner. Browsers: `npx playwright install chromium firefox webkit`.
- **CI:** `.github/workflows/ci.yml` → `e2e` job (build → seed → test → report
  artifact on failure). `retries: 2`, `workers: 2` in CI.

## Rules and patterns

1. **Never fill before hydration.** The dev server streams SSR HTML before
   Turbopack has compiled the page chunk, and React resets controlled inputs
   (and drops the change event) if a fill lands pre-hydration. Every navigation
   goes through `gotoStable()` (network idle + whole-tree React-fiber wait) and
   every fill through `fillStable()` (target-element fiber wait + idle window +
   retry). **New tests must use both** — never raw `page.goto`/`locator.fill`.
2. **Per-test IP isolation.** The auth rate limiter (5 attempts/15 min) and the
   behavioural guard key on IP. `signIn` sets a random `x-forwarded-for`
   (`10.10.0.x`) per test so buckets never bleed across tests. Keep that.
3. **Money inputs are buffered.** `MoneyInput`/`PercentInput` parse on blur —
   press `Tab` after filling to commit before asserting enabled state.
4. **Status transitions.** `Mark as sent` triggers a `window.confirm` (register
   `page.on("dialog", d => void d.accept())` before clicking); `Mark accepted`
   does not. Payments only render once the invoice is **sent** (`SENT`); a
   DRAFT shows the send section instead.
5. **44px touch targets.** `expectTapTargets` fails on undersized interactive
   elements for mobile projects (WCAG 2.5.5). It skips `sr-only` stubs (<4px),
   inline elements, hidden/off-screen elements and checkbox/radio inside labels.
   Don't carve exceptions for real controls — fix the control.
6. **Search for clients, don't wait for API.** On slow mobile viewports the
   client list loads asynchronously after redirect. Instead of
   `waitForResponse("GET /api/clients")` (which may fire before the redirect
   resolves), search for the client by name via the search input — this
   triggers a filtered fetch that reliably returns the specific client. Apply
   the same pattern after any save-redirect back to a list page.
7. **Scope link selectors to the parent row.** When a page has multiple
   identical links (e.g. "Edit" on each client card), use
   `page.locator("li", { hasText: name }).first().getByRole("link", { name: "Edit" })`
   to target the correct one. Never use a bare `getByRole("link", { name: "Edit" })`
   when more than one exists.
8. **Content visibility needs `toBeVisible`, not `isVisible`.** Playwright's
   `expect(locator).toBeVisible()` retries until the element appears; the
   manual `await locator.isVisible()` returns a boolean snapshot and does not
   retry. Use `toBeVisible({ timeout: … })` for any assertion on
   asynchronously-rendered content.

## Known engine quirks (tested, not "bugs")

- **Firefox** renders `<input type="date">` as a text field with `dd/mm/yyyy`
  hints — the tests fill ISO `yyyy-mm-dd`, which Firefox accepts.
- **iOS Safari** shows `datetime-local` seconds in its picker UI; only affects
  manual QA, not the tests.
- **WebKit password manager** can show an autofill bubble over the sign-in
  form; hydration waits + fill verification keep the tests deterministic.
- Keep `viewportFit: "cover"` in the root layout (AGENTS.md) — without it iOS
  reports 0 for `env(safe-area-inset-*)`.

## Manual QA checklist (per release)

- [ ] Sign in / sign up on a real iPhone + Android device (incl. password
      manager interference).
- [ ] Calendar day cells and the create-Event button on a 360px-wide phone.
- [ ] Quote editor steps on mobile — no horizontal overflow, safe areas intact.
- [ ] Money inputs: type loose text, confirm no 0.00 feedback loop on blur.
- [ ] Invoice send → payment flow on iOS Safari.