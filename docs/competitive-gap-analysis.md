# QuotetoTax — Competitive Gap Analysis

**Date:** October 2026 (supersedes September 2026 edition)
**Status:** Strategic planning document — source of truth for `docs/roadmap.md`
**Method:** Feature inventory verified against the codebase (`src/`, `prisma/`, `tests/`) plus fresh competitor research from vendor pricing/feature pages and independent review sites, October 2026.

---

## Executive Summary

QuotetoTax (QM) is a full-lifecycle business management platform for UK trade businesses. The September 2026 analysis identified eight critical/medium gaps; **all are now built or consciously dropped** — multi-user teams, dispatch board, client portal, Stripe payments, purchase orders/suppliers, compliance certificates, time tracking with GPS, share-link e-signature acceptance, plus (since the first Oct 2026 edition) scheduled quote follow-ups, portal accept/decline + signed PDF, Xero push sync, and job project management with change orders — and, in Session 9, **QuickBooks push sync**, **geofence auto check-in**, and the **WCAG 2.2 AA audit + remediation**.

QM now occupies the **top-right quadrant** of depth × breadth: it pairs the UK-specific tax/compliance moat with the operational breadth trades expect. **No table-stakes gaps remain open** — the accounting push story is now parity (Xero *and* QuickBooks). The open register is differentiators only: offline field writes (PWA v2) and Google Calendar/Sheets sync, both P2 pending demand validation. **Automated SMS chasers are a locked decision, not a gap** — QM deliberately sends SMS from the user's own phone via `sms:` links instead of a server-side provider (email chasers and quote follow-ups already run server-side). The closest direct competitor is **Powered Now**, which shipped the most in 2026 (HMRC MTD Income Tax submission, portal, AI receipt capture); **Jobber** still owns client-facing automation.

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
| **Client portal** | ✅ View, accept/decline, pay, signed PDF | ❌ | ✅ Client Hub | ✅ Premium | ✅ | ✅ |
| **Online payments** | ✅ Stripe card/BACS/bank | ✅ | ✅ | ✅ SumUp | ✅ | ✅ |
| AI content generation | ✅ 11 actions + 3 specialist | ✅ Plus only | ✅ Copilot (all plans) | ✅ Receipt/voice | ✅ AI:den+ | ✅ Blu |
| Offline AI fallback (no keys) | ✅ Deterministic | ❌ | ❌ | ❌ | ❌ | ❌ |
| Self-assessment (SA103/SA100 engine) | ✅ Full engine + tax pack | ❌ | ❌ | 🟡 MTD submission only | ❌ | ❌ |
| CIS compliance | ✅ Native | ⚠️ Via Xero | ❌ | ✅ Native | ⚠️ | ❌ |
| VAT + MTD bridging | ✅ | ❌ | ⚠️ | ✅ MTD | ⚠️ | ⚠️ |
| Compliance certificates | ✅ ~41 types, all tiers | 🟡 Pro+ only | ❌ | 🟡 80+ from Professional | ⚠️ Gas Safe/MCS | ❌ |
| Purchase orders + suppliers | ✅ Full | 🟡 Plus | ❌ | ⚠️ | ✅ | ✅ |
| Time tracking + GPS | ✅ Timer, timesheets, GPS logs, export | ✅ | ✅ Live GPS | ✅ | ✅ Fleet+ | ❌ |
| Quote e-signature acceptance | ✅ Share links + audit trail | ❌ | ⚠️ Hub | ✅ | ❌ | ✅ |
| **Change orders / variations** | ✅ Approve → append to quote (share link or in-person e-sign) | ❌ | ❌ | ❌ | ✅ On-site Variations & Defects | ✅ Full module + Onsite mobile |
| Credit notes | ✅ Full lifecycle | ❌ | ❌ | ❌ | ❌ | ❌ |
| Automated email chasers | ✅ Pre-due + overdue sweeps | ✅ Pro | ✅ Core | ✅ Premium | ✅ | ✅ |
| **Automated SMS chasers** | ➖ By design — user sends from own phone (`sms:` links) | ✅ Pro | ✅ | ✅ Premium | ✅ SMS+ | ❌ |
| Accounting sync | ✅ Xero push · 🟡 QBO/FreeAgent import | ✅ Two-way push | ⚠️ QBO only | 🟡 New | ✅ Push | ⚠️ |
| Receipt OCR | ✅ | ❌ | ❌ | ✅ Premium | ❌ | ❌ |
| Bank reconciliation (CSV) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Tax pack export (IRIS/Sage) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Floor plan takeoff | ✅ AI room detect | ❌ | ❌ | ❌ | ❌ | ✅ Blu |
| Mandatory MFA + passkeys + behavioural guard | ✅ TOTP (no bypass) + passkeys + guard + Turnstile | ❌ | ❌ | ❌ | ❌ | ❌ |
| Tenant isolation (proven) | ✅ Dedicated integration suite | N/A | N/A | N/A | N/A | N/A |
| GDPR automation (erasure/SAR/purge) | ✅ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ |
| Dark mode / quote kanban | ✅ / ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Offline field mode (PWA) | 🟡 Read-only cache (v1) | ❌ | ❌ | ✅ | ✅ | ❌ |

---

## Where QM Wins (Competitive Advantages)

1. **Zero cost / self-hosted.** Every competitor charges £28–44+ per user per month. A 5-person team on Tradify Pro ≈ £2,200/yr; on Commusoft ≈ £4,500/yr. Competitor prices *rose* through 2026 while QM stayed free.
2. **UK-native tax engine.** SA103/SA100 calculation engine, CIS deductions, mixed-rate VAT, HMRC MTD bridging, mileage at HMRC AMAP rates. Powered Now now matches on MTD *submission*, but nobody matches the combined engine + accountant export.
3. **AI that works without API keys.** 11 core actions + 3 specialist endpoints (floor-plan detect, receipt OCR, trade items) with a deterministic offline fallback — every rival's AI requires their cloud. Privacy mode blocks vision endpoints entirely.
4. **Zero-float money.** Integer pence (`BigInt`) throughout, basis points for percentages. No floating-point rounding anywhere in the calculation chain.
5. **GDPR by design.** Automated retention purge (6-year invoices, 12-month rejected quotes), Art. 17 erasure with statutory overrides, Art. 15 SAR export.
6. **E-signatures built in.** Typed-name acceptance on share links with audit trail (IP, UA, timestamp), signed-PDF email to both parties — no third-party signing service.
7. **Comprehensive security.** Mandatory TOTP MFA with passkeys (FIDO2, user-verified) and backup codes, adaptive behavioural guard, per-request nonce CSP, Turnstile, proven tenant-isolation integration suite.
8. **Tax pack for accountants.** IRIS + Sage + CSV export in a ZIP. Bridges business data to accountant submission tools — nobody else offers this.
9. **Certificates at every tier.** ~41 types (CP12, CP14, EICR, F-Gas, MCS, EPC…) included free; Tradify gates theirs behind Pro, Powered Now behind Professional.

---

## Verified Gap Register (Oct 2026, refreshed post–Session 9)

Evidence-verified against the codebase. Ordered by priority: competitor impact × implementation cost.

### ✅ Shipped / decided since this edition

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | **Automated SMS chasers** | 🔒 Decided 2026-10-19 — no server-side SMS (Twilio/`SmsRecord` deleted); the send panels' SMS button opens the user's own messaging app (`sms:` deep link with the share link pre-filled) | roadmap Phase A.1; Session 7 |
| 2 | **Scheduled quote follow-ups** | ✅ Shipped — `scheduleFollowUpsForQuotation` + sweep auto-schedules SENT quotes (default 3/7/14 days, max 3), cancel-on-status-change, "Next follow-up" status UI + manual trigger | `src/server/reminders.ts:136,177,257`; `QuoteStatusActions.tsx`; `/api/quotations/[id]/follow-up` |
| 3 | **Portal accept/decline + PDF** | ✅ Shipped — typed-name e-sign + decline-with-reason behind `requirePortalSession()`, signed-PDF download, shared `ShareAcceptancePanel` logic | `src/app/portal/quotes/[id]/page.tsx`; `/api/portal/quotes/[id]/{sign,decline,pdf}`; roadmap Phase B |
| 4 | **Xero push sync** | ✅ Shipped — one-way push (invoices, clients, payments, suppliers, bills, expenses, mileage), `XeroSyncLink` idempotency, badge + retry UI, manual period batch push behind `xeroPushEnabled` | `src/server/xero-push.ts`, `xero-batch.ts`, `XeroSyncBadge.tsx`; roadmap Phase C.1 |
| 5 | **Job project management (PM-1/PM-2)** | ✅ Shipped Oct 2026 — assignable `JobTask`s + `JobActivity` feed, grouped checklists with reusable templates / quote-scope spawn / snag list / AI checklist drafts | roadmap Phases F + F.2 |
| 6 | **Change orders / variations (PM-3)** | ✅ Shipped Oct 2026 — revocable 30-day share link or in-person typed-name e-sign approves a variation, which appends exactly one line item to the quotation via `QuotationRevision` snapshot + integer-engine recompute | roadmap Phase F.3 |
| 7 | **QuickBooks push sync** | ✅ Shipped Oct 2026 — signed OAuth (HMAC `state`, realmId in path, `minorversion=75`), 8-entity push with `Id`+`SyncToken` updates, `TaxCodeRef` mapping, duplicate-`DocNumber` tolerated, `QboSyncBadge` status/retry UI + manual period batch push on `QBO_PUSH_JOB` | `src/server/qbo-push.ts`, `qbo-batch.ts`, `QboSyncBadge.tsx`, `QboPeriodPush.tsx`, `tests/unit/qbo-push.test.ts` (75); roadmap C.2; Session 9 |
| 8 | **Geofence auto check-in** | ✅ Shipped Oct 2026 — `geofence.ts` inside/outside with 1.5× exit hysteresis, off by default at 100 m (20–5000 bounds), `TimerWidget` `watchPosition` auto-start with `aria-live` notice, rows marked `source: "GEOFENCE"`, lazy geocode cached on `JobCosting` | `src/lib/geofence.ts` (13 tests), `prisma/migrations/20261021130000_geofence_fields`; roadmap D.1; Session 9 |
| 9 | **WCAG 2.2 AA audit + remediation** | ✅ Shipped Oct 2026 — table-driven axe suite (20 routes × 2 themes, `label-content-name-mismatch` on) at 21/21, contrast failures fixed at token level (`--color-slate-500`/`--color-text-muted` overrides, dark hover shades, undefined `primary-950` classes), plus `ratios.cjs` + `design-tokens.test.ts` regression guards | `tests/e2e/a11y.spec.ts`, `scripts/ratios.cjs`, `tests/unit/design-tokens.test.ts`; `docs/accessibility-plan.md` Phase 2 addendum; Session 9 |

### 🟡 P1 — Table stakes, medium

_None open — QuickBooks push sync shipped in Session 9 (was #1)._

### 🟢 P2 — Differentiators, larger

| # | Gap | Evidence | Who has it |
|---|---|---|---|
| 1 | **Offline field mode (PWA) v2** | v1 read-only cache shipped (`public/sw.js`, per-user runtime caches); queued writes / offline mutation queue deferred (roadmap D.3 v2) | PN, Commusoft (full offline) |
| 2 | **Google Calendar / Sheets sync** | ICS export exists (`/api/calendar/export` — opens in Google/Apple/Outlook); no `googleapis` integration, no Sheets export — demand to be re-evaluated before building (roadmap Phase E) | GAPROADMAP Phase 10, never built |

> **Dropped by design (not gaps):** appointment/dispatch SMS and two-way SMS were removed with the server-side SMS integration (2026-10-19) — see Decision 1 and roadmap A.1/A.3/D.2/D.4. Email-only automation is the locked posture.

### ⌚ Backlog (P3)

- API docs + developer portal (REST API + webhooks shipped; docs open — roadmap 7.4 remainder)
- AI receptionist / voice (Jobber, Powered Now add-ons — new category, validate demand first)
- Live supplier pricing feeds, multi-currency, custom report builder
- Tech debt: Redis/KV rate limiting, OpenAPI spec
- Accessibility: WCAG 2.2 AA **automated** audit + remediation shipped (Session 9 — axe 21/21, token-level contrast fixes, `ratios.cjs` + `design-tokens.test.ts` guards); only the manual assistive-technology pass (NVDA, color-blind sim, real-user session) remains — see `docs/accessibility-plan.md` Phase 5, owners/dates needed before any external conformance claim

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

**Current position:** high depth AND high breadth. **No table-stakes gaps remain** — QuickBooks push shipped in Session 9 alongside Xero. Automated platform-side SMS was consciously dropped (2026-10-19): QM's SMS story is "send from your own phone", which costs self-hosters nothing.

**Closest rivals:** Powered Now (UK, MTD, CIS, certificates, offline — moved fastest in 2026); Jobber (client automation, AI breadth — but USD-only, no UK tax depth).

---

## Key Metrics

| Metric | Sept 2026 claim | Oct 2026 actual | 12-month target |
|---|---|---|---|
| Team support | Single-owner | 6 RBAC presets, invitations, orgs, team switch | + per-team reporting |
| Unit test files | 49 files / 590 tests | 171 files (2,337 tests) | 200+ files |
| E2E specs | 11 specs | 16 specs × 6 browser projects | 20+ specs |
| AI actions | 11 | 11 + 3 specialist | 15+ |
| Payments | Bank transfer only | Stripe card/BACS/bank + platform Connect | — |
| Accountant integrations | IRIS + Sage CSV | + Xero/QBO/FreeAgent import + **Xero push** + **QBO push** | ✓ target met (push parity) |
| Accessibility | No WCAG target | WCAG 2.2 AA declared; axe 21/21 green, token contrast gate + token guard in CI suite | manual AT pass (Phase 5) |
| Certificates | None | ~41 types | 80+ types |

---

## Decision Points

1. **SMS cost model:** *Superseded 2026-10-19* — server-side SMS (Twilio/HTTP) was removed entirely; SMS is sent by the user from their own phone via `sms:` deep links, so the platform never pays per message. [Decided: no server-side SMS — see `docs/roadmap.md` Phase A.1]
2. **Push sync direction:** one-way (QM → Xero/QBO) only; Xero/QBO remain the source of truth for accounting. [Decided: one-way push]
3. **Offline PWA scope:** read-only cache vs full write queue. [*Resolved* — v1 read-only cache shipped (roadmap D.3); v2 write queue deferred]
4. **Mobile app:** PWA (Phase D) vs native React Native/Expo. [Open — revisit after PWA]

---

*Compiled October 2026 from codebase verification and competitor research. Supersedes the September 2026 edition; register refreshed late Oct 2026 (quote follow-ups, portal accept/decline + PDF, and Xero push verified shipped; SMS rows reclassified as locked decisions). Implementation phases live in `docs/roadmap.md`.*
