# QuotetoTax — WCAG 2.2 AA Accessibility Plan

**Target**: WCAG 2.2 Level AA (W3C Recommendation; ISO/IEC 40500:2025)
**Conformance level**: AA (A + AA criteria; AAA explicitly out of scope)
**Date**: October 2026
**Methodology**: `wcag-accessibility-audit` skill (POUR principles, P0–P4 priority matrix, phased remediation, report structure) + EU/UK regulatory research
**Basis**: static code audit (grep/component review) of `src/` — automated tools alone catch only ~30–40% of issues, so a manual assistive-technology pass (Phase 5) is planned as follow-up
**Status**: Phases 1–4 **complete** (13 Oct 2026); Workstreams A–E complete (21 Oct 2026) — gates green: `lint · typecheck · test (2245) · test:a11y (15/15) · build`; axe = 0 critical/serious on 20 signed-in app routes × light/dark (sequential scan per theme, shared route list from `tests/e2e/screens.ts`) + 2 public auth/legal routes × light/dark + 7 portal routes (light) + 2 setup-heavy share flows × light/dark; reflow/keyboard/text-spacing automated proxies green; `node scripts/ratios.cjs` gates every design-token pairing (decorative hairline/faint-meta/hover-shade pairings reported as INFO). Phase 5 human AT items (NVDA, color-blind, axe DevTools, real-user session) outstanding — owner/date placeholders in the Phase 5 checklist.

**Execution record**:
- **Phase 1** done — skip links, landmarks, focus-visible, reduced-motion, `scroll-margin` focus-obscuring clearance (2.4.11).
- **Phase 2** done — contrast token system + full light/dark contrast remediation (~150 files), amber labels, toggle/switch naming, calendar chips, auth text contrast.
- **Phase 3** done — `useDropdownKeys` hook wired into `UserMenu`/`OrgSwitcher`/`TeamSwitcher` (+mobile variants): arrows/Home/End, Escape + focus restore, Tab-close, `aria-orientation`; keyboard probe 13/13 pass. Calendar 2.5.7 satisfied (dnd-kit KeyboardSensor + status select). Spot-checks 3.2.6 (help in shell) / 3.3.7 (no redundant re-entry) / 3.3.8 (autocomplete+paste, Turnstile off) pass.
- **Phase 4** done — `tests/e2e/a11y.spec.ts` (7 routes, `wcag2a`/`wcag2aa`/`wcag22aa`, fails on critical+serious) + `npm run test:a11y`; `tests/unit/field-a11y.test.tsx` (6 guards); `PRODUCT.md` WCAG 2.2 AA DoD; public `/accessibility` statement (reuses `LegalPage`, footer links in shell/auth/help); AGENTS.md accessibility conventions. First a11y run caught real defects (auth slate-400 text, unlabeled attachment input, white-on-emerald-600 share/portal buttons, gray-400 meta text) — all fixed.
- **Workstream A** done (14 Oct 2026) — heading-order remediation: `EmptyState` title h3→h2 (`src/components/ui/display.tsx`), `ClientList` card titles h3→h2, `ClientForm` section headings h3→h2, `NewCertificateForm` step headings h3→h2 + address h4→h3, `CertificateDetailPage` h3s→h2. Manual heading probe = 0 order violations on the previously failing routes; axe heading-order remains out of CI gating (best-practice rule).
- **Workstream B** done (14 Oct 2026) — `tests/e2e/a11y.spec.ts` expanded: every app route now scans **both light and dark** (localStorage `theme` + `colorScheme` + assert-or-force `html.dark`), plus a **portal suite** (login page + signed-in portal via magic-link token read from DB — covers `/portal`, `/portal/quotes`(+detail), `/portal/invoices`(+detail), `/portal/jobs`; light-only, portal is largely light-themed). First dark run caught real contrast defects — fixed: `AuthCard` (eyebrow/title/subtitle/footer + card dark chrome), sign-in form links/paragraphs, quotation `[id]` h1, `QuoteEditor` sticky step bar (`bg-white/95` never flipped), `SpecFieldsEditor` trade panel (`bg-slate-50/70`), `NewInvoice` quote-summary panel + mode toggle, `CollapsibleSection` header text. Suite = 16 tests, green on chromium (`npm run test:a11y`); runs across all 6 projects in `npm run test:e2e`.
- **Workstream C** done (14 Oct 2026) — Phase 5 automated proxies: `responsive-audit.spec.ts` extended with **320px** (1.4.10 reflow) and **640×400** (400%-zoom equivalent) viewports — full 5-viewport × 30-screen sweep passes; `a11y.spec.ts` gained a **WCAG 1.4.12 text-spacing** test (canonical `!important` overrides injected; sign-in/dashboard/clients/settings assert no reflow loss); new `tests/e2e/keyboard.spec.ts` (4 tests: keyboard-only sign-in, skip-link → `#main`, account-menu arrows/Escape focus-restore, ConfirmDialog Tab-trap + Escape). Human-only Phase 5 items carry owner/date placeholders in the checklist below.
- **Workstream D** done (15 Oct 2026) — WCAG 2.1 coverage + Label in Name (2.5.3): tag set extended to `wcag21a`/`wcag21aa` (the old filter silently skipped every 2.1 rule) and axe's experimental `label-content-name-mismatch` rule explicitly enabled. First run failed exactly as predicted on 3 nodes — sidebar/topbar `UserMenu` triggers (visible initials not in name) and the `AppShell` command-palette trigger (visible `Ctrl K` vs `Ctrl+K`) — fixed by folding the visible text into the accessible names (`Account menu (${initials})`, `Command palette (Ctrl K)`). Selector fallout updated (`keyboard.spec.ts`, `rbac.spec.ts`, `user-profile.spec.ts`, `user-menu.test.tsx`, `qa/lib.mjs`). Green: chromium 17/17 + pixel-7 17/17.
- **Workstream D follow-up** done (16 Oct 2026) — axe-core 4.14.0 (in-range bump in `8ab51bd`, hours after Workstream D landed) strips parentheticals from both the visible text and the accessible name before comparing, so the parenthesised labels regressed to 10 failures across the signed-in scans (every route in light + dark). Fixed by switching the separator to a comma (`Account menu, ${initials}`, `Command palette, Ctrl K`); `title` tooltips keep the parens (tooltip ≠ accessible name); `keyboard.spec.ts` focus-restore regex relaxed to `/^Account menu/`. AGENTS.md convention updated to forbid parenthesised visible text in aria-labels.
- **Workstream D follow-up 2** done (16 Oct 2026) — bare `/credit-notes/new` (no query params) now renders a paid-invoice picker page (`src/components/credit-notes/NewCreditNotePicker.tsx`) instead of an error panel; route added to `a11y.spec.ts` signed-in scans → suite 17 → **19 tests** (light + dark), green: `test:a11y` 19/19.
- **Workstream E** done (21 Oct 2026) — a11y sweep expanded to ~25 routes. `tests/e2e/a11y.spec.ts` signed-in scans refactored to a **table-driven sequential route list** (20 routes drawn from the shared `APP_SCREENS` list in `tests/e2e/screens.ts`: dashboard, quotations, invoices, clients, workers, calendar, expenses, mileage, jobs, time-tracking, bank-imports, receipts, certificates, purchase-orders, suppliers, self-assessment, cis, vat, settings, tax-quarters) scanned one-per-theme after a single `signIn()`, plus dedicated tests for the setup-heavy surfaces (quotation editor, invoice editor, workers/new, recurring-invoices, credit-note picker, share page, variation share page). Public auth/legal routes and the portal suite kept. **Suite = 15 tests** (light/dark route-list scans + share flows + portal + text-spacing). `scripts/ratios.cjs` recreated: parses the `--color-*-base` tokens from `src/app/globals.css` and gates every text (4.5:1) and non-text (3:1) pairing, with documented INFO-only deviations for the decorative `borderMuted` hairline, `textFaint` meta text, and the dark `primary-700` hover shade. Status line and this record updated to reflect the 15-test suite and the ratios gate.

> Not a legal assessment. EAA applicability depends on market/scope (B2B nuances, microenterprise exemption); consult legal before making external compliance claims.

---

## 1. Why (compliance drivers)

| Driver | Status | Relevance |
|---|---|---|
| **EU European Accessibility Act** (Directive (EU) 2019/882) | Live since **28 June 2025** | Consumer-facing surfaces (public `/s/[token]` share pages, `/portal/*`, help/legal pages) and customer contract flow-down; Annex I §III(c) is the legal test — WCAG AA is how it's evidenced |
| **EN 301 549** | v3.2.1 = WCAG 2.1 AA; v4.1.1 (2026) tracks 2.2 | De facto reference; no harmonised EAA standard cited yet |
| **UK Equality Act 2010** | In force | All UK services to the public; WCAG AA is the accepted benchmark |
| **UK Public Sector Bodies Regs 2018** | In force | Applies to public-sector buyers — flows into supplier contracts as WCAG 2.2 AA requirements |
| **Procurement reality** | 2026 norm | Accessibility statement/VPAT requested before signing; no document = disqualified |

**QuotetoTax's own accountability**: B2B SaaS is outside EAA operator scope as such (and may qualify for the microenterprise exemption), but three routes reach it: (1) tradesperson customers owe their homeowner end-users an accessible service and flow it down, (2) procurement questionnaires, (3) any consumer-capable surface we operate directly. The engineering answer is identical in all cases: **build to WCAG 2.2 AA**.

---

## 2. Conformance baseline (static audit, Oct 2026)

**Level A**: ❌ Not conformant
**Level AA**: ❌ Not conformant
**Level AAA**: ⚪ Not evaluated (out of scope)

**Top 5 blockers**

| # | Level | Criterion | Issue | Scale |
|---|---|---|---|---|
| 1 | A | 1.3.1 / 3.3.2 | Form labels not programmatically associated — `Field` only wires `htmlFor` when the caller passes it (268 `<Field>` usages vs 236 `htmlFor` occurrences across all of `src/`, incl. raw `<label>`s); error `<p>` gets an `id` but nothing references it | systemic |
| 2 | A | 4.1.2 | Unnamed controls — `role="switch"` toggles without accessible names (7 switch usages), ~30 icon-only buttons with no `aria-label` | 35+ |
| 3 | AA | 1.4.3 / 1.4.11 | Contrast failures — dark primary button ~3.7:1, `slate-400` text 2.6:1, dark `zinc-500` 3.7:1, `green-600` 3.3:1, `amber-600` 3.2:1, `white/60`–`/70` 3.4–4.2:1, input borders ~1.9:1 (needs 3:1) | systemic |
| 4 | A | 2.1.1 / 2.4.1 | No skip link; **no `<main>` in `AppShell`** (public/auth/onboarding/legal layouts have one — the main app shell doesn't); click-only `<div>`s (certificate dropzone, list-row navigation) | shell-wide |
| 5 | A | 2.1.1 | Menus with `role="menu"` but no arrow-key/Escape handling (`UserMenu`, `OrgSwitcher`, `TeamSwitcher`) | 3 |

**Confirmed gaps** (verified): no `prefers-reduced-motion` anywhere in `src/`; no `skip-link`; `aria-describedby` only used by Tooltip/dialogs — never for form errors; no a11y tests in `tests/`; `PRODUCT.md` explicitly declares no WCAG target today.

**Strengths to preserve**: global `:focus-visible` ring (`src/app/globals.css:123-128`), `lang="en-GB"`, 81× `role="alert"`, focus-trapping `ConfirmDialog`/`PromptDialog`/`ChangePasswordDialog`, ~170 `aria-label`s, `aria-current` nav state, labelled auth forms, alt text on images, `sr-only` utility, sonner toasts, existing 44px target doctrine (exceeds 2.5.8's 24px), `aria-current` + landmarks in nav.

---

## 3. Findings by POUR principle

### Perceivable
- **1.3.1 Info and Relationships (A)** — labels/errors not associated (blocker 1); `Field.tsx` is the central fix point (`src/components/ui/Field.tsx:28-41` renders `htmlFor` and `${htmlFor}-error` id only when provided)
- **1.4.1 Use of Color (A)** — status conveyed by color alone in places (audit/sent badges) — verify in Phase 2 pass
- **1.4.3 Contrast (Minimum) (AA)** — blocker 3; token-level fixes in `src/app/globals.css:51-99` + component classes
- **1.4.11 Non-text Contrast (AA)** — input borders, toggle off-state, focus ring on dark (ring itself passes: `--color-primary-600` = 5.1:1 light / 6.6:1 dark)

### Operable
- **2.1.1 Keyboard (A)** — blockers 4 & 5; click-only `<div>`s must become `<button>`s
- **2.4.1 Bypass Blocks (A)** — skip link + `<main id="main">` in `AppShell.tsx`
- **2.4.7 Focus Visible (AA)** — ✅ passing today (keep)
- **2.4.11 Focus Not Obscured (Minimum) (AA)** — sticky mobile header + fixed bottom tab (`AppShell.tsx:169,203`): confirm focused elements aren't fully hidden behind them
- **2.5.7 Dragging Movements (AA)** — calendar drag interactions: verify a single-pointer/keyboard alternative exists
- **2.5.8 Target Size (Minimum) (AA)** — ✅ passing by doctrine (44px ≥ 24px); keep `mobile-compat.test.tsx` green

### Understandable
- **3.1.1 Language of Page (A)** — ✅ `lang="en-GB"`
- **3.2.6 Consistent Help (A)** — verify help entry points stay in a consistent relative position across pages
- **3.3.1 / 3.3.2 / 3.3.3 (A/AA)** — errors announced via `role="alert"` but not programmatically tied to inputs (blocker 1); required-field indication not color-only
- **3.3.7 Redundant Entry (A)** — verify multi-step flows (onboarding, invoicing) don't re-ask the same data
- **3.3.8 Accessible Authentication (Minimum) (AA)** — sign-in must allow paste/password managers; no cognitive-function test without alternative

### Robust
- **4.1.2 Name, Role, Value (A)** — blocker 2; real `aria-expanded` (hardcoded today on menu triggers)
- **4.1.3 Status Messages (AA)** — ✅ mostly passing (`role="alert"`, sonner `aria-live`)

---

## 4. Prioritized remediation roadmap

Priority = skill matrix: **P0** A-level failures · **P1** AA high-impact · **P2** AA medium · **P3** AA low · **P4** AAA (excluded).

### Phase 1 — Foundation (P0) — central fixes, highest leverage
| Fix | Criteria | Where |
|---|---|---|
| Skip link (`Skip to main content`, first tabbable, `sr-only` + focus styles) | 2.4.1 A | `AppShell.tsx` top |
| `<main id="main">` landmark in app shell | 2.4.1 A | `AppShell.tsx:195` content wrapper |
| `Field` always associates label ↔ control ↔ error/hint: generate an id when `htmlFor` absent, render hint/error ids, accept `aria-invalid`/`describedBy` passthrough; walk callers so each control receives the id | 1.3.1 A, 3.3.1 A | `src/components/ui/Field.tsx`, then callers (268 usages — default id from `useId()` makes most callers work with zero changes) |
| Global `@media (prefers-reduced-motion: reduce)` → kill transitions/animations (keep `:focus-visible`) | 2.3.3 AAA (beyond target; prevents 2.2-adjacent motion issues) | `globals.css` |
| Replace click-only `<div>`s with `<button>` (certificate dropzone, list-row navigation) | 2.1.1 A | certificate + list components |

**Acceptance**: skip link visible on Tab; every `Field`-wrapped input reachable by its label programmatically; `role=alert` error text referenced by `aria-describedby`; gates green.

### Phase 2 — Contrast & naming (P1/P0)
| Fix | Criteria | Change |
|---|---|---|
| Dark-mode primary button (white on `#3b82f6` ≈ 3.7:1) | 1.4.3 AA | dark button bg → `primary-700` (`#2563eb`, 5.1:1) |
| `slate-400` text/placeholders | 1.4.3 AA | → `slate-500` (4.8:1 on white) |
| Dark `zinc-500` text (3.7:1) | 1.4.3 AA | → `zinc-400` (7.4:1 on `zinc-950`) |
| `--color-success` `#16a34a` / `--color-warning` `#d97706` on white | 1.4.3 AA | → green-700 `#15803d` / amber-700 `#b45309` (`globals.css:71-72`) |
| `text-white/60`–`/70` on dark surfaces (3.4–4.2:1) | 1.4.3 AA | → `white/75`+ (verify each with WebAIM checker) |
| Input borders / toggle off-state ≈ 1.9:1 | 1.4.11 AA | → ≥3:1 (e.g. `slate-500` light, `zinc-600` dark) |
| Dead tokens `primary-300`/`primary-400` (~48 uses, render nothing) | 1.4.x (visual defect) | ✅ resolved — both steps are defined in `:root` + `.dark` (`globals.css:61-62,88-89`); guarded by `tests/unit/design-tokens.test.ts` so no project token can go undefined again |
| Name all `role="switch"` toggles (`aria-label`/`aria-labelledby`) | 4.1.2 A | 7 usages |
| Name remaining icon-only buttons | 4.1.2 A | ~30 (audit by grep for `aria-label`-less icon buttons) |
| Required-field indication not color-alone | 1.4.1 A | `Field` `optional` badge pattern + `required` attr/text |

**Acceptance**: every failing pairing from §3 re-measured ≥4.5:1 (text) / ≥3:1 (UI); axe `color-contrast` + `label`/`button-name` rules clean on key routes.

### Phase 2 addendum — token-level contrast hardening (shipped, Session 9 / Oct 2026)

axe found three surviving `color-contrast` failures (calendar day button `label-content-name-mismatch`, `CostDistributionStack` in-bar percentages, `TaxQuartersDashboard` quarter card). All three are fixed, and the root causes were removed at token level rather than per-callsite:

| Fix | Criteria | Detail |
|---|---|---|
| `--color-slate-500: #5b6c86` override | 1.4.3 AA | Tailwind v4's `#62748e` measured 4.35–4.38:1 on `red-50`/`primary-50` and only 4.55:1 on `slate-50`/`green-50`. `#5b6c86` (luminance 0.1467, mid-band of the solvable range 0.128–0.166) gives ≥4.88:1 on **every** light tint, stays ≥3.32:1 as a border on dark surfaces (61 `border-slate-500` controls have no `dark:border-*`), and remains visibly distinct from `slate-600` so `hover:border-slate-600` keeps its affordance. A one-line find/replace to `slate-600` would have broken both of those — that is why the value is not `#45556c` |
| `--color-text-muted-base: #5b6c86` | 1.4.3 AA | Same failure (`#64748b` = 4.37 on `primary-50`, 4.35 on `red-50`); text-only token so it cannot regress 1.4.11 |
| Dark hover shades (`OnboardingWizard:354`) | 1.4.3 AA | `dark:hover:text-primary-200` rendered `#1e40af` on its own `primary-50` callout = **1.68:1**; → `dark:hover:text-primary-300` (8.15:1). axe never hovers, so this class of bug is invisible to it |
| Conflicting duplicate utilities (6 sites) | 1.4.3 AA | `dark:hover:text-primary-400` *and* `dark:hover:text-primary-200`/`-300` in the same class list — winner decided by stylesheet order, not intent; losers removed (`OnboardingWizard`, `Help`, `CookieBanner`) |
| Undefined `primary-950` (3 sites) | visual defect | Tailwind v4 emits **no rule at all** for an undefined theme key, so `dark:bg-primary-950/30\|40` was dead code; classes removed (`bg-primary-50` already swaps to `#172554` under `.dark`) |
| `scripts/ratios.cjs` re-scoped | 1.4.3 / 1.4.11 | Gates the **real** text tokens (`slate-500`, `textMuted`, `zinc-400`/`zinc-300`, `primary-400`/`-300` hover) against the **real** surfaces (`slate-50`, `green-50`, `red-50`, `primary-50`, `amber-50`, dark `surface`/`background`/`primary-900`) in both themes. Previously it modelled only `textMuted`/`textFaint` on neutral surfaces — which is exactly why these failures passed the gate and were only caught by axe. Dark-ramp duplicates/non-monotonicity are reported as `INFO` (never gating) |
| `tests/unit/design-tokens.test.ts` | prevention | Parses `globals.css` and fails if any project colour utility used in `src/**` has no theme key, if `:root`/`.dark` token sets diverge, if the contrast overrides are reverted, or if `primary-950` reappears (930 usages validated) |

**Residual risk (documented, per skill Step 4):** `slate-500` as *text* on a raw dark surface would measure 3.73/3.32:1 and fail 1.4.3 — but the combination does not occur (0 × `dark:text-slate-500`; every element pairing it with a dark bg carries `dark:text-zinc-400`; an ancestor scan of `src/**/*.tsx` found 0 base slate-500 texts inside a dark container; axe clean in dark with the previous, also-failing value). Those two pairs are therefore gated light-only, with the dark 3:1 border pairs carrying the dark-mode obligation. The dark primary ramp itself is non-monotonic with duplicate steps (`200==900`, `400==500`) — reported as `INFO`, redesign deliberately deferred.

### Phase 3 — Keyboard & widgets (P0/P1)
| Fix | Criteria |
|---|---|
| Arrow-key + Home/End navigation, Enter/Space activation, Escape close, focus restore in `UserMenu`, `OrgSwitcher`, `TeamSwitcher` (and their mobile variants); dynamic `aria-expanded` | 2.1.1 A, 4.1.2 A |
| Verify calendar drag has a non-drag alternative (2.5.7) | 2.5.7 AA |
| Sticky-header/bottom-nav focus obscuring check (2.4.11) — add `scroll-margin` if needed | 2.4.11 AA |
| Consistent Help placement / Redundant Entry / Accessible Authentication (paste allowed) spot-checks | 3.2.6/3.3.7/3.3.8 A–AA |

**Acceptance**: full keyboard pass of sign-in → quote → invoice → share flows; no traps; menus fully operable.

### Phase 4 — Regression guards & evidence
| Deliverable | Detail |
|---|---|
| **axe e2e suite** | devDep `@axe-core/playwright@^4.13`; spec `tests/e2e/a11y.spec.ts` scanning key routes (dashboard, quotation editor, invoice editor, clients, settings, sign-in, `/s/[token]` share page) in **light and dark**, plus the client portal (`/portal/login` + signed-in `/portal`, quotes, invoices, jobs — light-only) with WCAG 2.0/2.1/2.2 A+AA tags (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) and the experimental `label-content-name-mismatch` rule (SC 2.5.3 Label in Name) explicitly enabled; use existing `gotoStable()`/`signIn()` helpers; fails on `critical`+`serious` |
| **`npm run test:a11y`** script | playwright project/suite entry, alongside existing gates |
| **Unit guard for `Field`** | vitest assertion that `Field` wires label `htmlFor`, error `role=alert` + `aria-describedby` id, so the pattern can't regress |
| **Declare target** | add WCAG 2.2 AA as standing definition-of-done to `PRODUCT.md` (replacing “no WCAG level established”) |
| **Accessibility statement** | public `/accessibility` page reusing `LegalPage` — conformance status “partial, in progress”, known issues, feedback channel, date (per skill template) |
| **AGENTS.md convention** | short “Accessibility” rule: new UI must pass axe scan of its route; labels associated; ≥44px targets (already) |

**Acceptance**: `npm run test:a11y` green in `lint → typecheck → test → a11y → build` gate order.

### Phase 5 — Manual assistive-technology pass (follow-up, per skill Step 3)
Checklist (schedule after Phases 1–4). Automated proxies landed 14 Oct 2026 (Workstream C); human items need a named owner + date before any external conformance claim:
- [x] Keyboard-only journey — **automated proxy done** (`tests/e2e/keyboard.spec.ts`: keyboard-only sign-in, skip-link → `#main`, account-menu arrows + Escape focus-restore, ConfirmDialog focus trap; runs in `npm run test:e2e`). Remaining: full manual Tab/Enter/Esc sweep of every screen, focus visibility & order judgement
- [ ] NVDA (Windows): headings (H), landmarks (D), links (K), form mode, live regions, link purpose — **owner: ___ target date: ___**
- [x] Zoom 200% / reflow — **automated proxy done** (`responsive-audit.spec.ts` now sweeps 320px + 640×400 alongside 375/390/768; 320 = WCAG 1.4.10 width, 640×400 = 400%-zoom equivalent; all 30 screens pass). Remaining: real-browser 200%/400% zoom spot-check
- [x] Text spacing (1.4.12) — **automated proxy done** (`a11y.spec.ts` "WCAG 1.4.12 text spacing" injects the canonical line-height/letter/word-spacing/margin overrides with `!important` on sign-in/dashboard/clients/settings and asserts no reflow loss). Remaining: bookmarklet pass on remaining screens
- [ ] Color-blind simulation (deuteranopia) on status badges — **owner: ___ target date: ___**
- [x] Heading hierarchy + table headers — automated heading-order probe = 0 violations (Workstream A, 14 Oct 2026); axe `heading-order` stays out of CI gating (best-practice rule)
- [ ] Re-run axe DevTools browser extension on 10–15 representative screens — **owner: ___ target date: ___**
- [ ] Preferably one session with real users with disabilities before any external conformance claim — **owner: ___ target date: ___**

---

## 5. Verification gates (every phase)

1. `npm run lint && npm run typecheck && npm run test` (keep `mobile-compat.test.tsx` green — a11y refactors must not drop the safe-area/44px classes; `tests/unit/design-tokens.test.ts` is part of `npm run test` and fails on any undefined project token or missing contrast override)
2. `node scripts/ratios.cjs` — token-level contrast gate, exits non-zero below threshold (run it whenever a colour token or tint is touched; `npm run test` does **not** invoke it)
3. `npm run build`
4. After Phase 4: `npm run test:a11y`; per AGENTS.md, implement/extend e2e after each phase and fix failures before moving on
5. Contrast re-measurement for every touched pairing (WebAIM Contrast Checker) — the scripted equivalent for tokens is `ratios.cjs`, use WebAIM only for colours outside `globals.css`
6. `npx playwright test responsive-audit --project=chromium` when layout/classes change (add 320px in Phase 5)

---

## 6. Ongoing practices (industry standard)

- **Definition of done**: user-facing UI includes labels, keyboard operability, contrast-compliant tokens; new routes covered by axe spec
- **Quarterly** re-run of the axe suite + a lightweight manual spot-check; annual full audit (this skill)
- **Monitor** WCAG 3 working drafts (never target drafts) and the EAA harmonised-standard citation (~Dec 2026)
- **Feedback channel** on the accessibility statement page; log reports as issues
- **Legal**: verify EAA/market scope per territory before public claims; statement says “partial/in progress” until Phase 5 validates

---

## 7. Out of scope / notes

- AAA criteria (incl. 2.4.13 Focus Appearance, 3.3.9 Accessible Authentication Enhanced)
- WCAG 3 (working draft only)
- Video/media criteria (1.2.x) — no time-based media in product today; revisit if added
- Third-party certification (WebAIM/Deque) — optional, consider after Phase 5
- The installed skill at `.agents/skills/wcag-accessibility-audit/` is a project-local tool; committed at team discretion
