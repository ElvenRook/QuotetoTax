# QuotetoTax — Implementation Roadmap

**Date:** October 2026 (supersedes September 2026 edition)
**Status:** A, B, C.1, **C.2 (QBO push)**, **D.1 (geofence)**, D.3 v1, F/F.2/F.3 and the WCAG 2.2 AA audit shipped; Phase E (Google sync) and D.3 v2 (offline writes) remain
**Source:** `docs/competitive-gap-analysis.md` (Oct 2026) — the gap register there is authoritative; this doc plans the fixes.

---

## Current State (Oct 2026, code-verified)

**Shipped since the Sept roadmap** (checkboxes below are now accurate):

- Phases 1–3: multi-user foundation (6 RBAC presets, invitations, orgs, team scoping, `authorizeOrg()` on ~102 routes), dispatch board (`/calendar/dispatch`, dnd-kit), client portal (magic-link, view quotes/invoices/jobs + Stripe pay)
- Phase 4.1–4.3: Stripe — platform-managed Connect (card, BACS, bank transfer, application fees)
- Phase 5: certificates (~30 types incl. CP12, CP14, EICR, F-Gas, MCS, EPC) with expiry tracking
- Phase 6: time tracking (timer, timesheets, GPS logs, **CSV export at `/api/time-entries/export`** — payroll export done, geofence not)
- Phase 7.1: purchase orders, suppliers, supplier bills, PO→invoice matching; 7.3 floor-plan takeoff; 7.4 REST API + webhooks (docs still open)
- Legacy gaps now closed: credit notes, recurring invoices, share-link e-sign acceptance (`ShareAcceptancePanel`), email chaser sweeps (pre-due + overdue), assets + depreciation, bank CSV import, receipt OCR, mileage, quote kanban, dark mode
- VAT-registered Self Assessment (Oct 2026): HMRC SA103-conformant treatment per accounting basis — cash = gross turnover/expenses + net-VAT adjustment (box 30 expense / box 16 repayment via `getNetVatPosition`, same source as the VAT page); accruals = net of recoverable VAT, no box-30 line; expense VAT capture (form fields, CSV `vat_rate` column, OCR auto-fill when empty); SA transparency card + basis-aware captions; fixed credit notes being dropped from cash-basis turnover (always dated by issue). Unregistered businesses are numerically unchanged (zero-change guarantee). Files: `src/lib/calc/vat-rules.ts`, `src/server/vat.ts`, `src/server/self-assessment.ts`, `src/lib/calc/quarterly.ts`, `src/server/tax-quarters.ts`, expenses form/CSV/OCR pipeline. *Known follow-up:* `computeVat` nets sales credit-note VAT on the purchase side (pre-existing, locked-tested behaviour) — box 30 deliberately matches the VAT page; revisit only if that model is corrected.
- Job PM depth (Oct 2026): PM-1 assignable tasks + activity feed, PM-2 checklists/templates, PM-3 change orders — Phases F/F.2/F.3 below; variations approved by the customer (share link or in-person typed-name e-sign) append exactly one line item to the quotation via revision snapshot + integer-engine recompute

**Suite:** 171 unit test files (2,337 tests, verified late Oct 2026), 16 e2e specs × 6 projects, lint/typecheck clean, `scripts/ratios.cjs` token-contrast gate green.

**What remains** = the Verified Gap Register in `docs/competitive-gap-analysis.md`. Phases A–E below plan all of it.

---

## Phase A — Notifications Completion (P0, ~1–2 weeks)

**Goal:** Close the #1 competitor gap (automated client chasing) cheaply — the transport layer already exists.

### A.1 SMS payment chasers — ❌ removed 2026-10-19
- Originally shipped in Phase A (channel selection, Twilio/HTTP transport, `SmsRecord` log); the **entire server-side SMS integration was then removed** — transport, senders, `/api/.../sms` routes, `SmsRecord`/`SmsConfig` tables, settings card, sweep channel logic and `appointmentSms` config
- Replacement (by design): the quote/invoice send panels keep an **SMS button that opens the user's own messaging app** (`sms:` deep link with the secure share link pre-filled) — no provider, no per-message cost, nothing sent from the server
- Email is now the only automated reminder channel (`reminderConfigJson` carries only intervals/max — legacy `channel`/`appointmentSms` keys are ignored)

### A.2 Scheduled quote follow-up sweeps (2–3 days)
- [x] New `QuoteFollowUpSchedule` model (or reuse `ReminderSchedule` with a nullable `quotationId` — prefer reuse to avoid a parallel subsystem)
- [x] Auto-schedule when a quote hits SENT: n days configurable (default 3, 7, 14), max 3 chasers, `reminderConfigJson` extension
- [x] Sweep calls existing `sendQuoteFollowUp()` (`src/server/email-senders.ts:729`); cancel on ACCEPTED/DECLINED/VOID
- [x] ~~SMS variant reuses A.1 channel config~~ — removed with A.1 (2026-10-19); follow-ups are email-only
- [x] Status UI on quote detail: "Next follow-up: <date>" + manual trigger (mirrors invoice reminders)
- **Tests:** unit — schedule lifecycle, cancel-on-status-change, cap enforcement; e2e — SENT quote appears in upcoming-chasers view

### A.3 Appointment SMS from dispatch — ❌ removed 2026-10-19
- Originally shipped (day-before/morning-of texts via the same sweep); removed with the server-side SMS integration — `CalendarEvent.sms*SentAt` columns, `sweepAppointmentSms()` and the settings toggle are gone
- Appointment reminders are not sent by any channel today; revisit only if a provider-free path appears

**Gate:** `lint → typecheck → test → build`.

---

## Phase B — Portal Parity (P0, ~1 week)

**Goal:** Portal moves from read-only to interactive — accept/decline where the UI already promises it.

- [x] Portal quote detail (`src/app/portal/quotes/[id]/page.tsx`): accept/decline actions behind `requirePortalSession()`
- [x] Reuse, don't rebuild: extract the accept/decline logic behind `ShareAcceptancePanel` (`src/components/share/`) into a session-agnostic server function (likely already in `src/server/shares.ts` — refactor so both share-token and portal-session callers pass their own auth context)
- [x] Typed-name e-sign modal, decline + reason, acceptance audit fields (IP, UA, timestamp) — same as share links
- [x] Owner notification emails: reuse `sendQuoteAcceptedNotification` / `sendQuoteDeclinedNotification` (`src/server/email-senders.ts:500,526`)
- [x] Portal quote detail: **Download PDF** (signed PDF post-acceptance) — reuse existing render + auth-scoped download
- [x] Fix the copy bug: page currently says "View and accept quotations" with no action — after this phase the copy is true
- [x] Status badges already exist — ensure ACCEPTED/DECLINED flip live after action
- **Tests:** unit — portal-scoped accept (wrong client → 404, disabled portal → 409), audit fields written; e2e — portal login → open quote → accept with typed name → status flips → owner notification recorded; tenant isolation via existing `tests/integration/` suite pattern

**Gate:** `lint → typecheck → test → build`. Security: every new portal query scoped `clientId + businessId`.

---

## Phase C — Accounting Push Sync (P1, ~2–3 weeks per system)

**Goal:** One-way push (QM → Xero, then QM → QuickBooks). Import OAuth already exists; this adds the outbound half. Xero/QBO remain source of truth for accounting (locked decision — see Risk Register).

### C.1 Xero push (1.5–2 weeks) ✅ shipped Oct 2026
- [x] `src/server/xero-push.ts`: `pushInvoice()`, `pushClient()`, `pushPayment()` — call on invoice send / client create-update / payment record (event-driven, plus manual "Push to Xero" action)
- [x] `SyncStatus` per record: `NOT_CONFIGURED | PENDING | SYNCED | ERROR` + remote ID + last error + timestamps (Prisma model or JSON field on Invoice/Client — prefer a small `XeroSyncLink` table for auditability)
- [x] Idempotency: never duplicate — look up by `XeroSyncLink` before create; handle 409/duplicate gracefully
- [x] Conflict policy: **Xero wins** — push is create-or-update from QM, never pull-back over local money fields; errors surface in UI, don't block invoicing
- [x] Scope check: reuse existing `XERO_*` env + stored tokens from import feature; refresh-token handling shared
- [x] UI: sync badge on invoice/client detail (pending/synced/error + retry), settings section shows connection health
- [x] Webhook-free v1: poll or manual retry; no background worker beyond existing scheduler pattern

### C.2 QuickBooks push (1–1.5 weeks)
- Same shape as C.1 against QBO API (`src/server/qbo-push.ts`), reusing `QUICKBOOKS_*` import connection
- QBO minor-version header + CDC-safe updates; map to QBO Invoice/Customer/Payment entities
- Tests mirror C.1

**Gate per sub-phase:** `lint → typecheck → test → build`. Risk register entry: OAuth complexity mitigated by one-way-only scope.

---

## Phase D — Field Depth (P2, schedule after A–C)

**Goal:** Differentiate against Powered Now / Commusoft field features.

### D.1 Geofence auto check-in (3–4 days)
- [ ] On active timer, watch position against job site coordinates (existing GPS logs on timer start/stop — extend with watch API)
- [ ] Auto check-in prompt when entering radius (default 100 m, per-event override); manual fallback always available
- [ ] Battery-conscious: watch only while a timer is running; document in help guide
- **Tests:** unit — radius math, prompt suppression (already checked in), permission-denied fallback

### D.2 Appointment "engineer en route" notification — dropped 2026-10-19
- ~~Optional auto-SMS on status → `en_route`~~ — cancelled with the server-side SMS removal (A.1/A.3); revisit if a provider-free channel (e.g. push/e-mail) is wanted

### D.3 Offline PWA — v1 delivered (read-only cache)
- [x] **Decision gate:** v1 = read-only cache (no write queue; queued notes/time entries deferred to v2)
- [x] Service worker + manifest + offline fallback page; caches keyed by signed-in user id (per-user runtime cache, no shared/anon bucket — switching users purges the previous user's cache); never caches `/auth`, `/api/auth`, `/portal`, `/offline`, SSE streams
- [x] SSE (`/api/events`) bypasses the SW entirely (intercepting an infinite stream stalls the worker pipeline)
- [x] Session identity persists across SW restarts (`qtt-session-v1` cache); SESSION re-posts after client-side sign-in (retry + focus/online)
- [ ] **v2 (deferred):** queued writes (notes/time entries) with last-write-wins + audit note; offline mutation queue
- **Tests:** unit (`tests/unit/pwa.test.ts`, cache scoping + rules); e2e (`tests/e2e/pwa.spec.ts`, Chromium — previously visited pages work offline, new pages show the fallback)

### D.4 Two-way SMS — dropped 2026-10-19
- ~~Inbound webhook + thread view~~ — cancelled with the server-side SMS removal; SMS happens on the user's own phone by design

---

## Phase E — Tech Debt & Polish (interleaved)

- [ ] **API docs + developer portal** (roadmap 7.4 remainder): OpenAPI generation from Zod validators + markdown reference for keys/webhooks (`docs/api.md` at minimum)
- [x] **Test-count rebalance** in `AGENTS.md` (updated late Oct 2026: ~2,245 tests / 168 files; "11 spec files" → 16)
- [ ] Redis/KV seam for behavioural guard + rate limit (single-instance in-memory limit noted in AGENTS.md)
- [ ] Accessibility audit (WCAG 2.2 AA) — pairs with existing responsive-audit Playwright sweep
- [ ] Google Calendar + Sheets export (old GAPROADMAP Phase 10) — **re-evaluate demand before building**; low competitive priority now that dispatch board exists
- [ ] Performance pass on large invoice datasets

---

## Phase F — Job Project Management (PM-1) ✅ shipped Oct 2026

**Goal:** Turn `JobCosting` from a costing ledger into a lightweight project: assignable tasks, an activity feed, and worker-shift job wiring. No new "Project" entity — PM depth lives on the existing `JobCosting` row; no money fields on tasks.

- [x] **Schema:** `JobTask` (status OPEN/DONE, priority LOW/NORMAL/HIGH, assignee → `User` via org `Member` check, position, dueAt) + `JobActivity` (append-only, type, body, metadataJson, actor); migration `20261018100000_job_project_management` (plus `20261018090000_app_branding_sync` drift repair)
- [x] **Domain logic:** `src/lib/job-pm.ts` pure functions (transition guard, sort key, progress summary, overdue check) + unit tests
- [x] **DAO:** `src/server/job-tasks.ts` — list/create/update/status/delete tasks, list activity, post note; tenant-scoped `findFirst({id, businessId}) → 404`; assignee must be an org `Member` (mirrors calendar)
- [x] **API:** `GET/POST /api/jobs/[id]/tasks`, `PATCH/DELETE /api/jobs/[id]/tasks/[taskId]` (status transitions via `status` field), `GET/POST /api/jobs/[id]/activity`
- [x] **Activity hooks:** `job-costing.ts` writes `JOB_STATUS_CHANGED` (incl. convert-to-invoice) and `COST_ADDED` rows
- [x] **UI:** Tasks card (progress strip, add form with priority/due/assignee, toggle/delete) + activity feed (note composer, typed timeline) on job detail; job `<Select>` on worker shift form + job link on shift rows
- [x] **RBAC:** reused existing `job:read`/`job:update` (no new resource; member preset already has them)
- [x] **Tests:** `tests/unit/job-pm.test.ts`; job-task/activity rows added to the tenant-isolation suite (cross-tenant job/task/note/assignee all 404)
- **Deferred (designed, not built):** task comments/attachments, task ordering drag-drop, notifications on assign

**Gate:** `lint → typecheck → test → build`.

---

## Phase F.2 — Job Checklists & Templates (PM-2) ✅ shipped Oct 2026

**Goal:** Group job tasks into named checklists, spawn them from reusable per-business templates (or the quotation's confirmed line items), keep a snag list, and draft checklists with the AI assistant (draft-only, always reviewable). Still no new models — a checklist is a group of `JobTask`s sharing a `checklistName`.

- [x] **Schema:** `JobTask` += `checklistName`/`checklistTemplateId` (soft ref, no FK) + `@@index([jobId, checklistName])`; `BusinessSettings.checklistTemplatesJson`; `AiGenerationType.GENERATE_CHECKLIST`; migration `20261018130000_job_checklists`
- [x] **Domain logic:** `src/lib/checklist-templates.ts` (JSON shape, caps 50×100, built-in snag list, trade-sorted matching) + `groupTasksByChecklist`/`templateToTaskDrafts` in `src/lib/job-pm.ts`
- [x] **DAO:** `createChecklist` (transactional positions + per-item activity), `spawnChecklistFromLineItems` (confirmed quote lines → "Quote scope"), `deleteJobTasks` (batch, every id must belong to the job), `getChecklistPickerData` — all tenant-scoped 404
- [x] **API:** `GET/POST /api/jobs/[id]/checklists`, `POST …/checklists/from-line-items`, `POST …/tasks/batch-delete`; settings PATCH whitelist += `checklistTemplatesJson`
- [x] **AI edge:** `generateChecklist` action (schema + service maps + permission `job:update` + offline trade-aware draft) via the existing generic `/api/ai` route — never auto-persisted; preview dialog is editable before spawn
- [x] **UI:** grouped task rendering with per-group progress strips + checklist delete; "Add checklist" panel (template picker, from-quote-scope, draft with AI) on job detail; Settings → Job checklists template editor
- [x] **Tests:** unit (grouping, templates, validators, offline AI draft) + isolation (cross-tenant spawn/batch-delete)

**Gate:** `lint → typecheck → test → build`.

---

## Phase F.3 — Job Variations / Change Orders (PM-3) ✅ shipped Oct 2026

**Goal:** Let a customer approve extra work mid-job — through a revocable 30-day share link or in person with a typed-name e-sign — and land it on the accepted quotation as **ONE** appended line item via the house money path (quote-row lock → `QuotationRevision` snapshot → integer-engine recompute). Issued invoices are never mutated; variations stay allowed after invoicing (UI shows an amber notice).

- [x] **Schema:** `JobVariation` (status DRAFT/SENT/APPROVED/DECLINED, `amountPence BigInt`, e-sign capture name/IP/UA, `quotationLineItemId` + `revisionNumber` back-pointers, `createdById`); `ShareDocumentType.VARIATION` + `ShareLink.variationId` (FK, `onDelete: Cascade`); `JobActivityType` += `VARIATION_CREATED|SENT|APPROVED|DECLINED`; migration `20261019120000_job_variations`
- [x] **Domain logic:** `src/lib/variations.ts` — transition table (SENT → DRAFT = revoke; APPROVED/DECLINED terminal), edit/delete guards (DRAFT only; APPROVED deletions blocked as audit trail), `variationLineDescription` provenance prefix, `projectVariationImpact` before/after projection run through the same integer engine that writes totals; `src/server/quote-calc.ts` single config/item mapper shared by writer and projection
- [x] **DAO:** `src/server/variations.ts` — list (cross-tenant 404 via job), CRUD, send/revoke link lifecycle, `approveVariation` in ONE `$transaction`: claim `updateMany({status:"SENT"})` → lock quote row + consume revision (`kind:"variation"` snapshot with before/projected figures) → append confirmed line (`Variation: <title>`, qty 1, `markupBp: null`) → `applyTotals` → back-pointers + `txActivity`; `declineVariation` claims only (no revision, no line, no totals). Broadcast stays at route level (`data-changed`, domain `jobs`)
- [x] **API:** `GET/POST /api/jobs/[id]/variations`, `PATCH/DELETE …/[variationId]`, `…/send`, `…/revoke`, `…/approve`, `…/decline` — each: `requireOrg` → `authorizeOrg` (`job:read`/`job:update`) → rate limit → zod → DAO → audit → broadcast; share path dispatches `documentType === "VARIATION"` at route level in `/api/share/[token]/accept|decline` (pre-`getShareLink`; sign/PDF routes already reject variation links, `shares-accept.ts` untouched)
- [x] **Customer surface:** `/s/[token]` renders `VariationShareView` + `VariationAcceptancePanel` (projected grand-total delta, required typed name, consent note); token = capability, 30-day expiry, owner-revocable; typed name only — no signature/PDF for variations (v1)
- [x] **UI:** `VariationsCard` on job detail — create/edit draft, send → copy-link result panel, inline approve (money summary + name) / decline (optional name + reason), invoice-issued amber notice, ≥44px targets; activity-feed labels for the four VARIATION_* types
- [x] **Notifications/webhooks:** `VARIATION_APPROVED/DECLINED` owner notifications (share source only, best-effort, `actorId: null`); webhook events `variation.approved`/`variation.declined`; audit actions `variation.approved_by_customer|in_person`, `variation.declined_by_customer|owner`
- [x] **Tests:** `tests/unit/variations.test.ts` (12 — status machine, provenance prefix, hand-computed projections incl. category markup/overhead/profit, quote-calc mappers) + `tests/integration/variations.test.ts` (12 — send/revoke/resend, owner + share approvals land exactly one line/one revision with correct integer totals, decline leaves money untouched, cross-tenant 404s, non-variation token 400, concurrent-approval race → exactly one 409 and one line); `tests/unit/notifications.test.ts` updated 9→11 types
- **Deferred:** portal + variation emails (v1: in-app notification + activity feed), signature/PDF for variations

**Gate:** `lint → typecheck → test → build`.

---

## Testing Strategy

| Layer | Focus for phases A–F |
|---|---|
| Unit | Sweep idempotency, e-sign audit fields, sync DTO mapping (money boundaries), geofence math |
| Integration | Tenant isolation for every new portal/sync DAO (`tests/integration/` pattern — `findFirst({id, businessId}) → 404`) |
| E2E | Reminder config → sweep fires; portal accept flow; sync badge retry |
| Security | New routes go through `authorizeOrg()`; portal routes through `requirePortalSession()` |

**Order (repo rule):** `lint → typecheck → test → audit → build`. Mobile: verify 375/390/768 px on any UI touched (`tests/unit/mobile-compat.test.tsx` must stay green).

---

## Architecture Decisions (Locked)

| Decision | Choice | Rationale |
|---|---|---|
| SMS delivery | User's own phone (`sms:` deep link from send panels); no server-side SMS provider (removed 2026-10-19) | Zero per-message cost to self-hosters; no PECR exposure; email already covers automation |
| Chaser channel config | Single `reminderConfigJson` for invoices + quotes | Avoid parallel reminder subsystems |
| Portal vs share-link accept | One shared acceptance function, two auth contexts | Single audit path; no behaviour drift |
| Push sync direction | One-way QM → Xero/QBO; external system wins conflicts | Import feature already establishes OAuth; pull-back risks money-field clobbering |
| Sync failure handling | Never block invoicing; badge + retry | Bookkeeping continuity > sync perfection |
| Offline scope (D.3) | v1 read-only + minimal queued writes | Avoid conflict-engine complexity before demand proof |
| Workers for Hire (Session 3) | Both regimes first-class; app records user's status determination (disclaimer + CEST link) and never declares status itself; PAID payments auto-post gross to job costing + MTD expenses | HMRC misclassification penalty risk sits with the hanger; deterministic CIS maths only, no AI |

*(Carried forward from Sept: team scoping hard-scope + "All Teams"; org role as permission ceiling; portal separate session type; Stripe platform-managed Connect Express; typed-name e-sign under Electronic Communications Act 2000.)*

---

## Risk Register

| Risk | Mitigation |
|---|---|
| Reminder sweep grows slow | Keep sweep idempotent + interval-throttled (existing 10-min guard) |
| Portal accept exposes state-change surface | Shared function with existing share-link tests; strict client+business scoping; integration suite |
| Xero/QBO OAuth token refresh edge cases | Reuse import feature's refresh path; surface "connection expired" in UI, don't fail silently |
| PWA cache leaks cross-tenant data | Cache key includes session/tenant; e2e offline test asserts scoping |
| Phase C estimate slips (API quirks) | C.1 ships behind a feature flag; C.2 starts only after C.1 gated green |

---

## Session Log

### Session 1 — Roadmap consolidation (Oct 2026) ✅
- Rewrote `docs/competitive-gap-analysis.md` (Oct 2026): code-verified gap register, refreshed competitor pricing/AI landscape, withdrawn stale claims (590 tests, single-user, "nobody has AI")
- Rebuilt this roadmap as Phases A–E covering the full remaining gap register; corrected stale checkboxes (Phase 6 export ✅, share-link e-sign ✅, email chasers ✅)
- Consolidated 5 conflicting roadmap docs → 2 canonical (this + gap analysis); `ROADMAP.md` and `GAPROADMAP.md` replaced with stubs; `docs/soc2-implementation-roadmap.md` untouched

### Session 2 — VAT-registered Self Assessment (Oct 2026) ✅
- Shipped HMRC-conformant VAT treatment for Self Assessment (see Current State bullet): `src/lib/calc/vat-rules.ts` (pure rules), basis-aware turnover/expenses in `self-assessment.ts` + `quarterly.ts`, cash-basis net-VAT box 30/16 via `getNetVatPosition` (single source with the VAT page), expense VAT capture end-to-end (form, CSV `vat_rate`, OCR auto-fill), SA transparency UI, credit-note cash-basis fix
- Suite 2083 → 2123 (`tests/unit/vat-rules.test.ts`, extended `csv-expenses.test.ts`, new DB-backed `tests/integration/self-assessment-vat.test.ts` — first `buildSelfAssessment` E2E)
- Deferred (out of scope): flat-rate scheme, 9-box MTD-VAT submission, bills→SA bridge, VAT payment-date ledger, purchase-side CN netting model revisit

### Session 3 — Workers for Hire (Oct 2026) ✅
- Shipped `/workers`: casual-labour tracking for both regimes (PAYE casual ↔ CIS subcontractor) — status checklist wizard with disclaimer + CEST link (app records the user's determination, never declares status), shifts, draft→approve→paid payment runs with deterministic CIS maths (tax months 6th→5th, floored deductions, disregards), job-costing + MTD expense auto-post on PAID (`JobCostEntry` type LABOUR/SUBCONTRACTOR + `BusinessExpense` in `cis`/`staff` categories), payroll CSV export
- Conscious partial reversal of the old "CIS simplified" note: contractor-side CIS is now real (deductions, bands, verification refs) — CIS300 CSV export + P&D statement PDFs remain Phase-2 follow-ups
- Files: `prisma/schema.prisma` (Worker/Assessment/Shift/Payment models), `src/lib/worker-calc.ts` (pure maths), `src/server/workers.ts`, `src/app/api/workers/**`, `src/components/workers/**`, RBAC wired in 5 files + `workers:visibility`
- Suite 2123 → 2177 (`tests/unit/worker-calc.test.ts` 28 tests incl. a caught `cisTaxMonth` boundary bug; worker rows added to the tenant-isolation suite)
- Deferred (out of scope): RTI/payroll maths, HMRC e-filing, Xero push of worker costs, worker portal, TimeEntry↔shift sync

### Session 4 — Job Project Management PM-1 (Oct 2026) ✅
- Shipped Phase F: assignable `JobTask`s + append-only `JobActivity` feed on the existing `JobCosting` (no new Project model), full CRUD API under `/api/jobs/[id]/tasks` + `/activity`, activity hooks in `updateJobStatus`/`addCostEntry`/`convertJobToInvoice`, tasks+activity cards on job detail, worker-shift job picker + job link on shift rows
- Fixed pre-existing migration drift: `AppBranding` + corrected `BusinessSettings` defaults were in schema with no migration (`20261018090000_app_branding_sync`); zero-drift verified via shadow-DB `migrate diff`
- Files: `prisma/schema.prisma` (JobTask/JobActivity), `prisma/migrations/20261018*`, `src/lib/job-pm.ts`, `src/server/job-tasks.ts`, `src/app/api/jobs/[id]/{tasks,activity}/**`, `src/components/jobs/{JobTasksCard,JobActivityFeed,job-pm-ui}.tsx`, `src/components/workers/WorkerDetail.tsx`, hooks in `src/server/job-costing.ts`
- Isolation suite extended (cross-tenant job/task/note/assignee 404s); change orders designed-but-deferred (PM-2)

### Session 5 — Job Checklists & Templates PM-2 (Oct 2026) ✅
- Shipped Phase F.2: grouped `JobTask` checklists (`checklistName` + soft `checklistTemplateId`, no new models), reusable per-business templates in `BusinessSettings.checklistTemplatesJson` (caps 50×100, built-in snag list, trade-sorted picker), spawn from template / confirmed quote line items ("Quote scope") / batch delete, `generateChecklist` AI action on the generic `/api/ai` route with an editable draft-preview dialog (never auto-applied), grouped task UI with per-group progress + Settings → Job checklists editor
- Files: `prisma/schema.prisma` + `prisma/migrations/20261018130000_job_checklists`, `src/lib/checklist-templates.ts`, `src/lib/job-pm.ts`, `src/lib/validators.ts`, `src/server/job-tasks.ts`, `src/server/businesses.ts` (settings whitelist), `src/server/ai/{schemas,service,offline}.ts`, `src/app/api/jobs/[id]/{checklists,checklists/from-line-items,tasks/batch-delete}/**`, `src/components/jobs/{JobTasksCard,ChecklistDraftDialog,job-pm-ui}.tsx`, `src/components/jobs/JobDetailPage.tsx`, `src/components/settings/{Settings,ChecklistTemplatesSection}.tsx`
- Corrected PM numbering: checklists = PM-2 (this session); change orders = PM-3 (parked, designed)

### Session 6 — Job Variations / Change Orders PM-3 (Oct 2026) ✅
- Shipped Phase F.3: customer-approved change orders on `JobCosting` — revocable 30-day `ShareDocumentType.VARIATION` links (`/s/[token]`) plus in-person typed-name e-sign; approval appends exactly ONE confirmed line item to the quotation inside one transaction (status claim → quote-row lock → `QuotationRevision` snapshot → `applyTotals` integer recompute), declines never touch money; variations stay allowed after invoicing (amber notice, issued invoices immutable)
- Projection and writer share one mapper (`src/server/quote-calc.ts`), so the grand-total delta shown to the customer is computed by the same engine that stores it; race safety via `updateMany({status:"SENT"})` claim (concurrent second approval 409s with zero partial writes)
- Files: `prisma/schema.prisma` + `prisma/migrations/20261019120000_job_variations`, `src/lib/variations.ts`, `src/lib/validators.ts`, `src/server/{variations,quote-calc,shares-render,shares-core,notifications,webhooks,job-tasks,quotations}.ts`, `src/app/api/jobs/[id]/variations/**` (6 routes), `src/app/api/share/[token]/{accept,decline}/route.ts`, `src/app/s/[token]/page.tsx`, `src/components/share/{VariationShareView,VariationAcceptancePanel}.tsx`, `src/components/jobs/{VariationsCard,JobDetailPage,job-pm-ui}.tsx`
- Tests: new `tests/unit/variations.test.ts` (12) + `tests/integration/variations.test.ts` (12); `tests/unit/notifications.test.ts` count updated 9→11 for VARIATION_APPROVED/DECLINED

### Session 7 — SMS/Twilio removal (Oct 2026) ✅
- Removed the entire server-side SMS integration built in Phase A: `sms-transport`/`sms-config`/`sms-senders`/`appointment-sms` modules, the five `/api/**/sms|test-sms|sms-config|sms-status` routes, `SmsStatusCard`/`SmsProviderCard` settings UI, channel selection + `appointmentSms` toggle, sweep channel-eligibility logic and appointment text automation; dropped `SmsRecord` + `SmsConfig` tables and SMS-only columns (`Client.smsChaserOptOut`, `CalendarEvent.sms*SentAt`) via `20261019170000_remove_sms` (DB backed up first)
- **SMS by design:** quote/invoice send panels keep an SMS button that opens the user's own messaging app with the secure share link pre-filled (`sms:` deep link, same pattern as WhatsApp) — no provider, no per-message cost; email is the only automated reminder channel
- Docs updated: this roadmap (A.1/A.3/D.2/D.4 + decisions/risks), `competitive-gap-analysis.md` (SMS reclassified "by design"), `AGENTS.md`/`.env.example` drop `SMS_*` vars, `security.md` retention table drops `SmsRecord`
- Tests: reminder sweep/config tests rewritten email-only (legacy `channel` key asserted ignored); suite green — lint · typecheck · 2245 tests · build · a11y 23/23

### Session 8 — Gap register refresh (late Oct 2026) ✅
- Re-verified the competitive gap register against the codebase: quote follow-ups (A.2), portal accept/decline + PDF (Phase B) and Xero push (C.1) are shipped; C.1 checkboxes ticked; status header corrected (A, B, C.1, D.3 v1, F/F.2/F.3 shipped)
- `competitive-gap-analysis.md` rewritten: shipped/decided items moved to their own subsection; open register now = **QBO push** (P1) + geofence / PWA v2 / Google sync (P2); SMS rows reclassified as locked decisions; head-to-head portal/accounting/PWA/certificates rows and Key Metrics rebaselined (168 files / ~2,245 tests / 16 specs / 41 certificate types); decision #3 (offline scope) marked resolved
- `AGENTS.md` suite counts rebalanced (2,123 → ~2,245; "11 spec files" → 16)

### Session 9 — QBO push · geofence auto check-in · WCAG 2.2 AA audit (Oct 2026) ✅

Three-workstream plan delivered end-to-end, then capped with a token-level contrast pass.

**WS1 — QBO push sync (C.2, table stakes)** ✅
- Signed OAuth dance (HMAC `state`, realmId kept in the URL path, `?minorversion=75` on every call), `qbo-sync-link` table for idempotent linking, `src/server/qbo-push.ts` (~1,611 lines) pushing 8 entities — invoices, credit notes, clients, items, accounts, payments, purchases/expenses, estimates — with fresh `Id`+`SyncToken` on updates (`POST ?operation=update`), `TaxCodeRef` mapping (`0`/`500`/`2000` light, `P-*` products), duplicate `DocNumber` (fault 6000) treated as success, expenses → `Purchase` with the local id stashed in `PrivateNote`
- UI: Items/Accounts mapping, invoice + client sync routes with `QboSyncBadge.tsx` (status get → push → retry, silent on transport failure), manual period batch push `QboPeriodPush.tsx` on a `QBO_PUSH_JOB` queue
- Tests: `tests/unit/qbo-push.test.ts` 75/75; lint · typecheck · tsc clean

**WS2 — Geofence auto check-in (D.1)** ✅
- `src/lib/geofence.ts` — inside/outside decision with `EXIT_RADIUS_MULTIPLIER = 1.5` hysteresis (no flap at the boundary), 13/13 tests
- Defaults **off**, 100 m (bounds 20–5000), settings plumbing + UI, rows stamped `source: "GEOFENCE"`; geocode is lazy and cached on `JobCosting`
- `TimerWidget` subscribes `watchPosition` to auto-start on site entry, with an `aria-live` notice; geofence/settings/time-tracking suites 39 green, `mobile-compat` 12/12
- Schema: `prisma/migrations/20261021130000_geofence_fields`

**WS3 — WCAG 2.2 AA audit + remediation** ✅
- `tests/e2e/a11y.spec.ts` made table-driven — 20 signed-in routes **per theme** + dedicated editor tests, `label-content-name-mismatch` explicitly enabled; suite **21 passed / 0 failed**
- Fixed: calendar day button (dropped the hand-written `aria-label`, added an `sr-only` date span so the accessible name derives from the visible DOM), `CostDistributionStack` in-bar percentages removed (no segment fill passes 4.5:1 for white) with the bar `aria-hidden` and legends darkened, `CertificatesPage` `dark:text-zinc-400`, `TaxQuartersDashboard` quarter card + KPI tiles dark-variant fills
- **Capstone — token-level contrast hardening** (driven by the `wcag-audit-patterns` skill's scan → remediate → re-test → document-residual-risk loop): `--color-slate-500: #5b6c86` + `--color-text-muted-base: #5b6c86` overrides (Tailwind v4's `#62748e`/`#64748b` failed 4.5:1 on `red-50`/`primary-50`; the value sits mid-band so dark borders keep 3:1 and `hover:border-slate-600` keeps its affordance), `dark:hover:text-primary-200` → `-300` on the 1.68:1 onboarding link, 6 conflicting duplicate hover utilities stripped, 3 undefined `dark:bg-primary-950/*` classes removed (Tailwind emits **no rule** for an undefined theme key — silent dead code)
- New guards: `scripts/ratios.cjs` re-scoped to the real text tokens × real surfaces in both themes (plus non-gating dark-ramp duplicate/monotonicity reports), and `tests/unit/design-tokens.test.ts` fails on any project colour utility with no theme key, `:root`/`.dark` divergence, a reverted contrast override, or `primary-950` reappearing (930 usages validated)
- Residual risk documented in `docs/accessibility-plan.md` (Phase 2 addendum): slate-500-as-text on a raw dark surface would fail but provably never occurs; dark primary ramp is non-monotonic with duplicate steps (`200==900`, `400==500`) — redesign deliberately deferred
- **Gates:** lint 0 · typecheck 0 · test **2337/2337** · build 0 · `test:mobile` 12/12 · `test:a11y` **21/21** · `ratios.cjs` exit 0

---

*Last updated: late October 2026 — Session 9 (QBO push · geofence · WCAG audit + token contrast hardening); gap register refresh was Session 8*
