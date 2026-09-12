# Quotation Master — Implementation Roadmap

**Date:** September 2026
**Status:** Active — Phase 4.3 planning
**Source:** `docs/competitive-gap-analysis.md`

---

## Current State

### What exists today
- Full-lifecycle quoting, invoicing, credit notes, recurring invoices
- AI generation (11 action types, offline fallback)
- UK tax engine (SA103/SA100, CIS, VAT, MTD bridging, mileage AMAP)
- E-signatures, share links, PDF generation
- Calendar + Google sync
- Expense tracking, job costing, asset register, bank reconciliation
- Tax pack export (IRIS/Sage/CSV)
- 2FA (TOTP + backup), behavioural security guard, CSP with nonces
- GDPR automation (erasure, SAR, retention purge)
- Responsive mobile UI (bottom nav, safe areas, 44px targets)
- Stripe payments (Card, BACS, bank transfer, manual) — **migrating to platform-managed Connect in 4.2–4.3**
- **590 passing tests** across 56 files, lint clean, typecheck clean
- **+499 tests** added during Phases 1–4.1 (1060 total, 0 skipped)
- **+16 tests** added during Phase 4.1 (1060 total, 0 skipped)

### What was built recently (Phase 1.1 — Custom Permissions Enforcement)
- `src/server/authorize-org.ts` — `authorizeOrg()` helper that enforces org role as ceiling + custom permissions as override
- All 102 API route files (143 call sites) migrated from `authorize(role, ...)` to `authorizeOrg(orgCtx, ...)`
- `Permission` type exported from `rbac.ts`
- **Result:** Custom `TeamMemberPermission` rows (which existed in DB/UI but were never checked at API level) are now enforced on every mutation

### What exists in schema but isn't wired up
| Model | Status |
|---|---|
| `Organization` | Created, linked to Business, used by Better Auth |
| `Team` | Schema exists, no UI to create/manage teams |
| `TeamMember` | Schema exists, no add/remove flow |
| `TeamMemberPermission` | Schema exists, UI exists (`TeamSettings.tsx`), now enforced by `authorizeOrg()` |
| `Session.activeTeamId` | Column exists, dead — never read or written |

---

## Phase 1: Multi-User Foundation ✅

**Goal:** Make teams functional end-to-end — create, join, switch, enforce.

### 1.1 Custom Permissions Enforcement ✅
- [x] Create `authorizeOrg()` helper in `src/server/authorize-org.ts`
- [x] Migrate all 102 API route files (143 call sites) from `authorize()` to `authorizeOrg()`
- [x] Export `Permission` type from `rbac.ts`
- [x] Verify: lint clean, typecheck clean, build clean, 561 tests pass, 0 regressions

### 1.2 Team Member Count Maintenance ✅
- [x] `Team.memberCount` maintained via Better Auth hooks (`afterAddTeamMember`, `afterRemoveTeamMember`)
- [x] Created `src/server/teams.ts` with `recountTeamMembers()`, `recountAllTeamMembers()`, `recountAllTeams()`
- [x] Hooks in `src/server/auth.ts` call `recountTeamMembers` on every add/remove
- [x] Backfill script: `scripts/backfill-team-member-count.ts` (dry-run supported, `npm run db:backfill-team-count`)
- [x] 7 unit tests in `tests/unit/teams.test.ts` (add, remove, empty, org-wide, global, drift fix)

### 1.3 Active Team Persistence ✅
- [x] `OrgContext.activeTeamId` — read from `Session.activeTeamId`, validated against org
- [x] `src/server/teams.ts` — `setActiveTeam()`, `getUserOrgTeams()`, `isTeamMember()`, `requireTeamMembership()`
- [x] `POST /api/team/active` — sets active team on session (validates team belongs to org)
- [x] Stale team references fall back to `null` ("All Teams") gracefully
- [x] 9 unit tests: set, switch, clear, wrong org, non-existent, getUserOrgTeams, isTeamMember

### 1.4 Team Switcher in App Shell ✅
- [x] `GET /api/team/teams` — lists user's teams in active org + activeTeamId
- [x] `TeamSwitcher` component (desktop sidebar + mobile top bar dropdown)
- [x] Shows current team name, dropdown with all teams + "All Teams" option
- [x] Triggers `POST /api/team/active` on selection, refreshes router
- [x] Mobile: `TeamSwitcherMobile` compact variant in top bar
- [x] 17 unit tests in `tests/unit/team-switcher.test.tsx`

### 1.5 Client Assignment to Teams ✅
- [x] `ClientTeam` join table (multi-team assignment, `@@unique([clientId, teamId])`)
- [x] Migration `20260910120201_add_client_team_join`
- [x] DAO functions: `assignClientToTeam`, `removeClientFromTeam`, `setClientTeams`, `getClientTeamIds`
- [x] `listClients()` filters by `activeTeamId` when set, returns `clientTeams` in results
- [x] `GET /api/clients` auto-filters by active team from session context
- [x] `PUT /api/clients/[id]/teams` — replace client team assignments
- [x] `GET /api/clients/[id]/teams` — list client team assignments
- [x] Client form: multi-select team assignment chips (toggle buttons)
- [x] Client create + edit pages pass org teams to form
- [x] 13 unit tests in `tests/unit/client-team.test.ts` (assignment, idempotency, filtering, search+team combo)

### 1.6 Team-Scoped Data Filtering
- [x] Update all list endpoints (`/api/quotations`, `/api/invoices`, `/api/clients`, `/api/calendar`, etc.) to filter by active team when set
- [x] DAO pattern: `withTeamScope(query, teamId)` helper that adds `where` clause
- [x] "All Teams" mode returns everything the user has access to (org-level)
- [x] Test: isolation between teams within the same org

---

## Phase 2: Scheduling + Dispatch ✅

**Goal:** Turn QM from a back-office tool into a field tool.

### 2.1 Enhanced Calendar Model
- [x] Add `assignedTo` (userId) field to `CalendarEvent`
- [x] Add `status` enum: `scheduled`, `en_route`, `on_site`, `completed`, `cancelled`
- [x] Add `estimatedDuration` (minutes) field
- [x] Add `jobId` link (optional FK to a future `Job` model, or link to quotation/invoice)

### 2.2 Dispatch Board UI
- [x] New page: `/calendar/dispatch` (or `/schedule`)
- [x] Drag-and-drop schedule board (engineer lanes + time columns)
- [x] Engineer filter / per-engineer view
- [x] Status badges on event cards (colour-coded)
- [x] Mobile: list view with swipe-to-update-status

### 2.3 Engineer Assignment
- [x] Assign calendar events to team members
- [x] Filter: "My Schedule" vs "All" vs per-engineer
- [x] Notifications: when assigned/unassigned (in-app, optional email)

### 2.4 Status Tracking
- [x] Mobile-friendly status updates (en route → on site → completed)
- [x] Timestamp log for each status change
- [x] Dashboard widget: today's schedule overview

---

## Phase 3: Client Self-Service Portal ✅

**Goal:** Give customers a persistent place to interact with the business.

### 3.1 Client Authentication ✅
- [x] Magic link auth (192-bit tokens, 15-min TTL, single-use)
- [x] Separate session type: `ClientSession` model, `qm.portal-session` httpOnly cookie (30-day TTL)
- [x] `ClientPortalToken` model for token storage + audit trail
- [x] `createMagicLinkToken`, `verifyMagicLinkToken`, `createPortalSession`, `validatePortalSession`, `destroyPortalSession`
- [x] API routes: `POST /api/portal/auth/request-link`, `GET|POST /api/portal/auth/verify`, `POST /api/portal/auth/signout`
- [x] Rate limiting (5 req/15 min for request-link, 10 req/15 min for verify)
- [x] Generic responses to prevent email enumeration
- [x] `portalEnabled` toggle on Client model + client form

### 3.2 Portal Pages ✅
- [x] Dashboard: outstanding balance, active quotes, outstanding invoices, upcoming jobs, stats cards
- [x] Quotes list + detail: status badges, line items, site address, payment terms
- [x] Invoices list + detail: status badges, line items, paid/outstanding breakdown, payment terms
- [x] Jobs: upcoming + past calendar events with location, status, notes
- [x] Login page: email input → "check your email" confirmation state
- [x] Verify page: handles magic link redirect
- [x] `PortalShell`: responsive sidebar nav (desktop) + slide-out (mobile), sign-out
- [x] Portal layout: session validation in server component, bare wrapper for login/verify

### 3.3 Portal Access Control ✅
- [x] Strict tenant isolation: all queries scoped by `clientId` + `businessId`
- [x] `requirePortalSession()` request helper extracts + validates session from cookies
- [x] `PortalContext` type returned to all portal API routes
- [x] `getPortalDashboard`, `getPortalQuotations`, `getPortalQuotationDetail`, `getPortalInvoices`, `getPortalInvoiceDetail`, `getPortalJobs` — all client-scoped
- [x] 50 tests: 20 unit (client-auth.ts) + 30 integration (auth flow, tenant isolation, end-to-end)

### 3.4 Portal Integration Tests ✅
- [x] `tests/unit/client-auth.test.ts` — 20 tests covering token lifecycle, session CRUD, cookie extraction
- [x] `tests/integration/portal-api.test.ts` — 30 tests: auth flow, queries per entity, cross-tenant isolation, edge cases (expired tokens, portal-disabled, missing client)

---

## Phase 4: Payments + Integrations

**Goal:** Reduce friction in the quote → pay cycle.

### 4.1 Stripe Integration (Initial) ✅
- [x] Per-business Stripe accounts (each business configures their own keys)
- [x] 4 payment methods: Card, BACS Direct Debit, Stripe bank transfer (virtual accounts), Manual bank transfer (real bank details)
- [x] Stripe Checkout Sessions with partial payment support
- [x] Webhook handler (`POST /api/stripe/webhook`) with signature verification
- [x] Auto-reconciliation on payment webhook (checkout.session.completed, payment_intent.succeeded)
- [x] Idempotent payment recording (duplicate protection via stripePaymentIntentId)
- [x] `StripeCustomer` model for Stripe ↔ client mapping
- [x] Portal "Pay Now" buttons with method selection (card, Direct Debit, bank transfer)
- [x] Bank transfer details display (real bank details from BusinessSettings)
- [x] Settings UI: Stripe config section in /settings with enable toggle, keys, webhook secret
- [x] Bank payment reference prefix for manual transfers
- [x] 16 unit tests in `tests/unit/stripe.test.ts`
- [x] Typecheck clean, lint clean, 1060 tests passing, build clean
- [x] Stripe skill created (`.opencode/skills/stripe/SKILL.md` + 5 reference files)
- [x] CSP: `*.stripe.com` added to script-src, connect-src, frame-src
- [x] Checkout: removed hardcoded `payment_method_types` for dynamic payment methods
- [x] Webhooks: added `checkout.session.async_payment_succeeded` handler for BACS

> **Architecture note:** Phase 4.1 used a "bring your own Stripe account" model where each business entered their own API keys in Settings. This was redesigned in 4.2–4.3 to the industry-standard platform-managed Stripe Connect model, matching how Jobber, Housecall Pro, and other trade SaaS platforms handle payments.

### 4.2 Platform-Managed Stripe Connect — Schema & Server ✅
- [x] **Fix critical bug:** `src/server/businesses.ts` — add Stripe fields to `updateBusinessSettings()` `pick()` allowlist (Stripe settings could never be saved to DB)
- [x] **Schema migration:** Add `stripeOnboardingStatus`, `stripeChargesEnabled`, `stripePayoutsEnabled`, `stripeDashboardType`, `stripeAccountType`, `stripePlatformFeeBp` to `BusinessSettings`; remove `stripePublishableKey` and `stripeWebhookSecret`
- [x] **Environment:** Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to `src/lib/env.ts` + `.env.example` (platform-level, not per-tenant)
- [x] **New module:** `src/server/stripe/onboarding.ts` — `createConnectedAccount()`, `generateOnboardingLink()`, `handleAccountUpdated()`, `getOnboardingStatus()`
- [x] **New module:** `src/server/stripe/account-status.ts` — `syncAccountStatus()`, `checkAccountReady()`
- [x] **New module:** `src/server/stripe/fees.ts` — `getPlatformFeeBp()`, `calculatePlatformFee()`, `formatFeeDisplay()`
- [x] **Update:** `src/server/stripe/index.ts` — `getStripeClient()` no longer checks `stripePublishableKey`; requires `stripeAccountId` and `chargesEnabled`
- [x] **Update:** `src/server/stripe/checkout.ts` — add `application_fee_amount` to Checkout Sessions (platform takes percentage per payment)
- [x] **Update:** `src/server/stripe/webhooks.ts` — add `account.updated`, `charge.refunded`, `charge.dispute.created/closed` handlers; use platform-level `STRIPE_WEBHOOK_SECRET`
- [x] **Update:** `src/server/stripe/payments.ts` — add audit trail for payment recording
- [x] **Move:** `src/server/stripe/bank-details.ts` → `src/server/bank-details.ts` (not Stripe-specific)
- [x] Verify: typecheck clean, lint clean, full test suite passes

### 4.3 Platform-Managed Stripe Connect — API & UI
- [x] **New route:** `POST /api/stripe/onboarding` — creates connected account + generates Account Link
- [x] **New route:** `GET /api/stripe/onboarding` — returns onboarding status
- [x] **New route:** `GET /api/stripe/onboarding/return` — handles return from Stripe hosted onboarding
- [x] **New route:** `GET /api/stripe/onboarding/refresh` — handles expired Account Link (regenerates)
- [x] **Update route:** `src/app/api/stripe/webhook/route.ts` — handle Connect `account` header, look up business by `stripeAccountId`
- [x] **Update route:** `src/app/api/business/route.ts` — update whitelist (remove `stripePublishableKey`/`stripeWebhookSecret`, add new fields), mask secrets in GET response
- [x] **Rewrite UI:** `src/components/settings/StripeSection.tsx` — 4 states: Offline (toggle), Onboarding (pending KYC), Active (connected, green status), Restricted (outstanding requirements)
- [x] **Update UI:** `src/components/settings/Settings.tsx` — remove deprecated fields, add new state fields
- [x] **Update portal:** `src/components/portal/PayInvoiceButton.tsx` — check `stripeChargesEnabled` before showing Stripe payment methods
- [x] **Update portal:** `src/app/portal/invoices/[id]/page.tsx` — show pay button for `PARTIAL` status
- [x] **Update:** `src/lib/validators.ts` — remove deprecated Stripe fields
- [x] **Data migration:** existing businesses with `stripeAccountId` → set `stripeOnboardingStatus = "active"`, `stripeChargesEnabled = true`
- [x] **Tests:** update `tests/unit/stripe.test.ts`, add onboarding flow tests
- [x] Verify: typecheck clean, lint clean, full test suite passes

### 4.4 Xero Sync
- [ ] Push invoices to Xero on send
- [ ] Client sync (create/update in Xero)
- [ ] Sync status tracking (pending, synced, error)
- [ ] Conflict resolution (Xero as source of truth for accounting)

### 4.5 QuickBooks Sync
- [ ] Same as Xero but for QBO API
- [ ] Invoice + client sync

---

## Phase 5: UK Compliance Documents ✅

**Goal:** Deepen the UK-specific moat.

### 5.1 Gas Safe Certificates ✅
- [x] CP12 (Gas Safety Record) template
- [x] CP14 (Installation Certificate) template
- [x] Pre-fill from job data (address, appliance details, engineer info)
- [x] PDF generation with digital signature

### 5.2 Electrical Certificates ✅
- [x] EICR (Electrical Installation Condition Report) template
- [x] Minor Works Certificate template
- [x] Pre-fill from job data
- [x] PDF generation

### 5.3 Certificate Management ✅
- [x] Certificate list per client/job
- [x] Expiry tracking + renewal reminders
- [x] Compliance dashboard (certificates due this month)

---

## Phase 6: Time Tracking + GPS

**Goal:** Accurate job costing and attendance verification.

### 6.1 Mobile Timer
- [ ] Start/stop timer per job
- [ ] Manual time entry (backfill)
- [ ] Daily/weekly timesheet view

### 6.2 GPS Check-in/Out
- [ ] Location capture on timer start/stop
- [ ] Geofence option (auto check-in when arriving at job site)
- [ ] Location history per job

### 6.3 Payroll Export
- [ ] Timesheet export (CSV/PDF)
- [ ] Per-engineer or per-team summaries
- [ ] Integration with payroll tools (optional)

---

## Phase 7: Polish + Advanced

**Goal:** Fill remaining gaps and add niche differentiators.

### 7.1 Purchase Orders + Suppliers
- [x] PO creation linked to jobs/quotations
- [x] Supplier database
- [x] Material cost tracking vs estimates
- [x] PO-to-invoice matching

### 7.2 SMS Notifications (Twilio)
- [ ] Appointment reminders (day before + morning of)
- [ ] Payment reminders (overdue invoices)
- [ ] Quote follow-ups

### 7.3 Floor Plan Takeoff ✅
- [x] PDF/image upload
- [x] AI-assisted room detection
- [x] Area/volume calculation
- [x] Trade-specific measurement output

### 7.4 API for Third-Party Integrations ✅
- [x] REST API with API key auth
- [x] Webhooks for key events (quote accepted, invoice paid)
- [ ] Documentation + developer portal

---

## Testing Strategy

### Unit Tests
- Calculation logic (scheduling durations, time totals, tax on POs)
- Permission checks (team-scoped access, role hierarchy)
- Data validation (certificate fields, PO line items)

### Integration Tests
- Tenant isolation per phase (team-scoped data, portal isolation)
- API route enforcement (all new routes use `authorizeOrg()`)
- Sync conflict resolution (Xero/QBO edge cases)

### E2E Tests (Playwright)
- Invite flow → team member accepts → sees scoped data
- Dispatch board → assign engineer → status update → completion
- Client portal → login → view quotes → accept → pay
- Cross-browser (chromium/firefox/webkit + mobile viewports)

### Target
| Metric | Current | Phase 2 Target | Phase 4 Target |
|---|---|---|---|
| Test count | 1060 | 1100+ | 1200+ |
| Skipped tests | 0 | 0 | 0 |
| E2E scenarios | 192 | 250+ | 400+ |

---

## Architecture Decisions (Locked)

| Decision | Choice | Rationale |
|---|---|---|
| Team scoping | Hard scope + "All Teams" option | Default to safety; "All Teams" for owners/admins who need cross-team view |
| Client assignment | Join table (multiple teams) | A client may be served by multiple teams (e.g. plumbing + electrical) |
| Team role model | Hierarchical (org role = ceiling) | Team role never exceeds org role — prevents privilege escalation |
| Active team persistence | DB (`Session.activeTeamId`) | Survives session refresh, device switch |
| Auto-assign on create | Yes, with override toggle | New quotes/invoices auto-assigned to creating user's team; can override |
| Portal auth | Separate session type | Client sessions are fundamentally different from team sessions |
| Payment provider | Stripe | Market leader, best UK support, reasonable fees |
| Stripe onboarding | Platform-managed Connect (Express) | Industry standard — tenants never touch API keys; matches Jobber, Housecall Pro, TaskJuice |
| Stripe fee model | `application_fee_amount` per payment | Revenue from payment processing; configurable per-business in basis points |
| Stripe dashboard type | Express | Simplified Stripe Dashboard for contractors; platform controls fees and losses |

---

## Risk Register

| Risk | Mitigation |
|---|---|
| Team scoping breaks existing single-user flows | "All Teams" mode is the default; single-user sees everything |
| `Session.activeTeamId` causes perf issues (extra DB lookup) | Index on `Session.id`, cache in request context, fallback is fast |
| Client portal is a large surface area for security bugs | Strict isolation tests, separate auth flow, penetration testing |
| Xero/QBO sync has OAuth complexity | Start with one-way push (QM → Xero), not bi-directional |
| Floor plan takeoff is AI-heavy and niche | Build last, validate demand first |

---

## Session Log

### Session 1 — Phase 1.1 ✅
- Created `authorizeOrg()` helper
- Migrated 102 API route files (143 call sites)
- Verified: lint clean, typecheck clean, build clean, 561 tests pass
- Fixed 6 pre-existing test failures (auto-resolve expectations + clientApi mocking)

### Session 2 — Phase 3 ✅
- Magic link auth: `ClientPortalToken` + `ClientSession` models, token lifecycle (create/verify/single-use), session lifecycle (create/validate/destroy)
- Portal API routes: request-link, verify (GET redirect + POST JSON), signout, quotes, invoices, jobs
- Portal pages: dashboard, quotes list/detail, invoices list/detail, jobs, login, verify handler
- PortalShell: responsive sidebar nav (desktop) + slide-out (mobile)
- `portalEnabled` toggle on Client model + client form
- Fixed Next.js 16 route group conflict (`(portal)` → `/portal/`)
- 50 new tests: 20 unit (client-auth.ts) + 30 integration (portal API + tenant isolation)
- Final: 1044 tests, lint clean, typecheck clean, build clean

### Session 3 — Phase 4.1 ✅
- Schema: `StripeCustomer` model, extended `BusinessSettings` (stripeAccountId, stripePublishableKey, stripeWebhookSecret, stripeEnabled, bankPaymentReference), extended `InvoicePayment` (stripeSessionId, stripePaymentIntentId)
- Stripe server modules: `src/server/stripe/` (index, customers, checkout, payments, webhooks, bank-details)
- API routes: `POST /api/stripe/webhook` (raw body, signature verify), `POST /api/invoices/[id]/pay` (Checkout Session creation), `GET /api/invoices/[id]/bank-details`
- Portal: `PayInvoiceButton.tsx` — method selection (card, Direct Debit, bank transfer), bank transfer details display
- Settings: `StripeSection.tsx` — Stripe enable toggle, Account ID, Publishable Key, Webhook Secret, payment method info, bank payment reference
- Validators: added stripe + bankPaymentReference fields to `businessSettingsUpdateSchema`
- Business API: added stripe fields to whitelist
- Tests: 16 unit tests in `tests/unit/stripe.test.ts` (getStripeClient, findOrCreateStripeCustomer, getStripeCustomerId, createCheckoutSession, recordStripePayment, verifyStripeWebhook, getBankTransferDetails)
- Final: 1060 tests, lint clean, typecheck clean, build clean

### Session 4 — Phase 4.2–4.3 Planning ✅
- Researched Stripe Connect onboarding best practices (official Stripe AI skill, Jobber/Housecall Pro/TaskJuice patterns, Apideck vertical SaaS payments analysis)
- Identified critical bug: `updateBusinessSettings()` `pick()` allowlist excludes Stripe fields — settings could never be saved to DB
- Created `.opencode/skills/stripe/SKILL.md` + 5 reference files (payments, webhooks, security, billing, connect)
- Applied 3 code fixes aligned with Stripe best practices:
  - `checkout.ts`: removed hardcoded `payment_method_types` for dynamic payment methods
  - `webhooks.ts`: added `checkout.session.async_payment_succeeded` handler for BACS
  - `csp.ts`: added `*.stripe.com` to script-src, connect-src, frame-src
- Designed Phase 4.2–4.3: platform-managed Stripe Connect (Express dashboard, `application_fee_amount`, hosted onboarding flow)
- Final: 1060 tests, lint clean, typecheck clean, build clean

---

*Last updated: September 2026 — Phase 5, 7.3, 7.4 verified complete*
