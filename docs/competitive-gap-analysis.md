# QuotetoTax — Competitive Gap Analysis

**Date:** October 2026 (supersedes September 2026 edition)
**Status:** Strategic planning document — source of truth for `docs/roadmap.md`
**Method:** Feature inventory verified against the codebase (`src/`, `prisma/`, `tests/`) plus fresh competitor research from vendor pricing/feature pages and independent review sites, October 2026.

---

## Executive Summary

QuotetoTax (QM) is a full-lifecycle business management platform for UK trade businesses. The September 2026 analysis identified eight critical/medium gaps; **six are now built** (multi-user teams, dispatch board, client portal, Stripe payments, purchase orders/suppliers, compliance certificates — plus time tracking with GPS and share-link e-signature acceptance).

QM now occupies the **top-right quadrant** of depth × breadth: it pairs the UK-specific tax/compliance moat with the operational breadth trades expect. Two table-stakes gaps remain open: **accounting push sync** (Xero/QuickBooks are import-only) and **automated SMS chasers** (QM deliberately sends SMS from the user's own phone via `sms:` links instead of a server-side provider — email chasers already work). The closest direct competitor is **Powered Now**, which shipped the most in 2026 (HMRC MTD Income Tax submission, portal, AI receipt capture); **Jobber** still owns client-facing automation.

All five top competitors now ship AI — the September claim that "nobody has AI" is withdrawn. QM's differentiator is **AI that works without API keys** (deterministic offline fallback), which none of them match.

---

## Competitive Landscape

### Top UK Trade Software Competitors (Oct 2026)

| Software | Target Market | Pricing (2026) | Key 2026 moves |
|---|---|---|---|
| **Tradify** | Electricians, plumbers, HVAC — UK/AU/NZ | £34 (Lite) / £37 (Pro) / £44 (Plus) per user/mo | Compliance certificates (~35 types, Pro+ only), AI SmartRead/SmartWrite (Plus only), service reminders |
| **Jobber** | Residential/light commercial service teams — global | From $29/mo up to $699/mo (USD only; 5–15 users incl., +$29/user) | Jobber Copilot on every plan, AI Receptionist add-on, Pipeline/Marketing Suite, deeper Client Hub |
| **Powered Now** | UK sole traders, gas engineers, electricians | £28 (1 user) / £32 per user (Pro) / £40 per user (Premium) | HMRC-recognised MTD Income Tax submission, customer portal, drag-drop scheduling, auto chasers, AI receipt scanner, 80+ certificates, offline |
| **Commusoft** | Commercial plumbing/HVAC — UK | £59+/user/mo, 12-month contracts | AI:den+ copilot, Analytics suite, on-site Variations & Defects, fleet/stock/PPM depth |
| **Buildxact** | Residential builders/renovators — global | Free "Go" tier; $199 / $399 / $599 per mo (annual −15%) | AI "Blu" suite (takeoff assistant, estimate generator), free entry tier, client portal + selections |
| *RenoCalc* | Renovation builders — UK | Pay-per-quote (from £9.99) | Niche measuring/estimating only |
| *ServiceM8* | iOS-first field service — UK/AU | From ~£25/mo + per-job | Offline-first mobile; narrow back office |

### Head-to-Head Feature Comparison

| Feature | **QM** | **Tradify** | **Jobber** | **Powered Now** | **Commusoft** | **Buildxact** |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Pricing model | Free (self-hosted) | £34-44/user/mo | $29-699/mo | £28-40/user/mo | £59+/user/mo | Free–$599/mo |
| Quoting wizard | ✅ Advanced (5-step) | ✅ | ✅ | ✅ | ✅ | ✅ Takeoff |
| Invoicing + recurring | ✅ Full | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Multi-user / team + RBAC** | ✅ 6 presets, invitations, orgs | ✅ Per-user | ✅ Tiered | ✅ Per-user | ✅ Contracted | ✅ Unlimited |
| **Dispatch / drag-drop board** | ✅ dnd-kit board | ✅ | ✅ Best-in-class | ✅ Premium | ✅ | ✅ |
| **Client portal** | 🟡 View + pay (accept via share link) | ❌ | ✅ Client Hub | ✅ Premium | ✅ | ✅ |
| **Online payments** | ✅ Stripe card/BACS/bank | ✅ | ✅ | ✅ SumUp | ✅ | ✅ |
| AI content generation | ✅ 11 actions + 3 specialist | ✅ Plus only | ✅ Copilot (all plans) | ✅ Receipt/voice | ✅ AI:den+ | ✅ Blu |
| Offline AI fallback (no keys) | ✅ Deterministic | ❌ | ❌ | ❌ | ❌ | ❌ |
| Self-assessment (SA103/SA100 engine) | ✅ Full engine + tax pack | ❌ | ❌ | 🟡 MTD submission only | ❌ | ❌ |
| CIS compliance | ✅ Native | ⚠️ Via Xero | ❌ | ✅ Native | ⚠️ | ❌ |
| VAT + MTD bridging | ✅ | ❌ | ⚠️ | ✅ MTD | ⚠️ | ⚠️ |
| Compliance certificates | ✅ ~30 types, all tiers | 🟡 Pro+ only | ❌ | 🟡 80+ from Professional | ⚠️ Gas Safe/MCS | ❌ |
| Purchase orders + suppliers | ✅ Full | 🟡 Plus | ❌ | ⚠️ | ✅ | ✅ |
| Time tracking + GPS | ✅ Timer, timesheets, GPS logs, export | ✅ | ✅ Live GPS | ✅ | ✅ Fleet+ | ❌ |
| Quote e-signature acceptance | ✅ Share links + audit trail | ❌ | ⚠️ Hub | ✅ | ❌ | ✅ |
| **Change orders / variations** | ✅ Approve → append to quote (share link or in-person e-sign) | ❌ | ❌ | ❌ | ✅ On-site Variations & Defects | ✅ Full module + Onsite mobile |
| Credit notes | ✅ Full lifecycle | ❌ | ❌ | ❌ | ❌ | ❌ |
| Automated email chasers | ✅ Pre-due + overdue sweeps | ✅ Pro | ✅ Core | ✅ Premium | ✅ | ✅ |
| **Automated SMS chasers** | ➖ By design — user sends from own phone (`sms:` links) | ✅ Pro | ✅ | ✅ Premium | ✅ SMS+ | ❌ |
| Accounting sync | 🟡 Import only (Xero/QBO/FreeAgent) | ✅ Two-way push | ⚠️ QBO only | 🟡 New | ✅ Push | ⚠️ |
| Receipt OCR | ✅ | ❌ | ❌ | ✅ Premium | ❌ | ❌ |
| Bank reconciliation (CSV) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Tax pack export (IRIS/Sage) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Floor plan takeoff | ✅ AI room detect | ❌ | ❌ | ❌ | ❌ | ✅ Blu |
| 2FA + behavioural guard | ✅ TOTP + guard + Turnstile | ❌ | ❌ | ❌ | ❌ | ❌ |
| Tenant isolation (proven) | ✅ Dedicated integration suite | N/A | N/A | N/A | N/A | N/A |
| GDPR automation (erasure/SAR/purge) | ✅ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ |
| Dark mode / quote kanban | ✅ / ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Offline field mode (PWA) | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |

---

## Where QM Wins (Competitive Advantages)

1. **Zero cost / self-hosted.** Every competitor charges £28–44+ per user per month. A 5-person team on Tradify Pro ≈ £2,200/yr; on Commusoft ≈ £4,500/yr. Competitor prices *rose* through 2026 while QM stayed free.
2. **UK-native tax engine.** SA103/SA100 calculation engine, CIS deductions, mixed-rate VAT, HMRC MTD bridging, mileage at HMRC AMAP rates. Powered Now now matches on MTD *submission*, but nobody matches the combined engine + accountant export.
3. **AI that works without API keys.** 11 core actions + 3 specialist endpoints (floor-plan detect, receipt OCR, trade items) with a deterministic offline fallback — every rival's AI requires their cloud. Privacy mode blocks vision endpoints entirely.
4. **Zero-float money.** Integer pence (`BigInt`) throughout, basis points for percentages. No floating-point rounding anywhere in the calculation chain.
5. **GDPR by design.** Automated retention purge (6-year invoices, 12-month rejected quotes), Art. 17 erasure with statutory overrides, Art. 15 SAR export.
6. **E-signatures built in.** Typed-name acceptance on share links with audit trail (IP, UA, timestamp), signed-PDF email to both parties — no third-party signing service.
7. **Comprehensive security.** TOTP 2FA + backup codes, adaptive behavioural guard, per-request nonce CSP, Turnstile, proven tenant-isolation integration suite.
8. **Tax pack for accountants.** IRIS + Sage + CSV export in a ZIP. Bridges business data to accountant submission tools — nobody else offers this.
9. **Certificates at every tier.** ~30 types (CP12, CP14, EICR, F-Gas, MCS, EPC…) included free; Tradify gates theirs behind Pro, Powered Now behind Professional.

---

## Verified Gap Register (Oct 2026)

Evidence-verified against the codebase. Ordered by priority: competitor impact × implementation cost.

### 🔴 P0 — Table stakes, cheap

| # | Gap | Evidence | Who has it |
|---|---|---|---|
| 1 | **Automated SMS chasers** | Server-side SMS **removed** (2026-10-19, Twilio/`SmsRecord` deleted); `sweepReminders` sends email only; the send panels open an `sms:` deep link so the user texts from their own phone | Tradify Pro, Jobber, Powered Now Premium, Commusoft |
| 2 | **Scheduled quote follow-ups** | Manual follow-up exists (`email-senders.ts`); sweeps cover invoices only — a SENT quote never chases itself | Jobber (killer feature), Tradify |
| 3 | **Portal accept/decline + PDF** | Portal quote page says "View and accept" but has no action (`src/app/portal/quotes/[id]/page.tsx`); acceptance only on share links | Jobber Client Hub, Commusoft, PN Premium |

### 🟡 P1 — Table stakes, medium

| # | Gap | Evidence | Who has it |
|---|---|---|---|
| 4 | **Xero push sync** | OAuth import exists; no push module, no sync-status UI (roadmap 4.4 open) | Tradify (best-in-class), Commusoft |
| 5 | **QuickBooks push sync** | Same shape as Xero (roadmap 4.5 open) | Jobber (QBO only), Tradify, PN |

### 🟢 P2 — Differentiators, larger

| # | Gap | Evidence | Who has it |
|---|---|---|---|
| 6 | **Geofence auto check-in** | Timer + GPS logs built; no geofence | Jobber, Commusoft Fleet+, PN staff location |
| 7 | **Appointment/dispatch SMS** | Dispatch board built; no automated customer notification (SMS is sent by hand from the user's own phone) | Jobber, PN |
| 8 | **Offline field mode (PWA)** | Cloud-only (`tests/unit/offline.test.ts` covers offline *AI*, not PWA) | PN, Commusoft |
| 9 | **Two-way SMS / in-app chat** | No server-side SMS at all (removed); messaging happens on the user's own phone | Jobber, Commusoft SMS+ |
| 10 | **Google Calendar / Sheets sync** | No `googleapis` calendar module, no Sheets export | GAPROADMAP Phase 10, never built |
| 11 | **Job project management (PM-1/PM-2)** | `JobCosting` built (money side), but no assignable tasks, activity feed/notes, or worker-shift→job wiring in the UI | Jobber (job tasks/checklists), Commusoft, Buildxact, Tradify — **shipped Oct 2026 (Phase F + F.2)**: `JobTask` + `JobActivity` models, task CRUD API, tasks/activity cards on job detail, shift job picker, grouped checklists with reusable templates / quote-scope spawn / snag list / AI checklist drafts |
| 12 | **Change orders / variations (PM-3)** | No mid-job customer approval flow — extra work had no path from discussion → customer sign-off → quotation line | Commusoft (on-site Variations & Defects), Buildxact (full Variations/Change Orders module, client approval + invoicing, Onsite mobile); Jobber still requested-only (community threads confirm unbuilt) — **shipped Oct 2026 (Phase F.3)**: revocable 30-day share link or in-person typed-name e-sign approves a variation, which appends exactly one line item to the quotation via `QuotationRevision` snapshot + integer-engine recompute; declines never touch money; issued invoices immutable |

### ⚪ Backlog (P3)

- API docs + developer portal (REST API + webhooks shipped; docs open — roadmap 7.4 remainder)
- AI receptionist / voice (Jobber, Powered Now add-ons — new category, validate demand first)
- Live supplier pricing feeds, multi-currency, custom report builder
- Tech debt: Redis/KV rate limiting, OpenAPI spec, WCAG 2.2 AA audit

---

## Market Positioning

```
                  UK DEPTH (tax / CIS / certificates)
                  Low ──────────────────────────► High
             ┌──────────────────────────────────────┐
   High ─────│  Jobber            ★ QM              │
             │  Buildxact         Powered Now       │
BREADTH      │  Commusoft         Tradify           │
   Low ──────│                                        │
             └──────────────────────────────────────┘
```

**Current position:** high depth AND high breadth. The remaining P0/P1 gap is **push sync** — the difference between *matching* the quadrant leaders and *leading* it. Automated platform-side SMS was consciously dropped (2026-10-19): QM's SMS story is "send from your own phone", which costs self-hosters nothing.

**Closest rivals:** Powered Now (UK, MTD, CIS, certificates, offline — moved fastest in 2026); Jobber (client automation, AI breadth — but USD-only, no UK tax depth).

---

## Key Metrics

| Metric | Sept 2026 claim | Oct 2026 actual | 12-month target |
|---|---|---|---|
| Team support | Single-owner | 6 RBAC presets, invitations, orgs, team switch | + per-team reporting |
| Unit test files | 49 files / 590 tests | 139 files (baseline 1,697 tests) | 150+ files |
| E2E specs | 11 specs | 13 specs × 6 browser projects | 16+ specs |
| AI actions | 11 | 11 + 3 specialist | 15+ |
| Payments | Bank transfer only | Stripe card/BACS/bank + platform Connect | — |
| Accountant integrations | IRIS + Sage CSV | + Xero/QBO/FreeAgent import | + Xero/QBO **push** |
| Certificates | None | ~30 types | 80+ types |

---

## Decision Points

1. **SMS cost model:** *Superseded 2026-10-19* — server-side SMS (Twilio/HTTP) was removed entirely; SMS is sent by the user from their own phone via `sms:` deep links, so the platform never pays per message. [Decided: no server-side SMS — see `docs/roadmap.md` Phase A.1]
2. **Push sync direction:** one-way (QM → Xero/QBO) only; Xero/QBO remain the source of truth for accounting. [Decided: one-way push]
3. **Offline PWA scope:** read-only cache vs full write queue. [Open — Phase D]
4. **Mobile app:** PWA (Phase D) vs native React Native/Expo. [Open — revisit after PWA]

---

*Compiled October 2026 from codebase verification and competitor research. Supersedes the September 2026 edition; implementation phases live in `docs/roadmap.md`.*
