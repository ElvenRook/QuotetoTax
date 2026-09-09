# Quotation Master — Competitive Gap Analysis

**Date:** September 2026
**Status:** Strategic planning document

---

## Executive Summary

Quotation Master (QM) is a full-lifecycle business management platform for UK trade and service businesses. After upgrading the app with AI generation, self-assessment, CIS/VAT compliance, and a comprehensive test suite, the competitive position is strong on **depth** (UK-specific features, security, accuracy) but has gaps in **breadth** (multi-user, scheduling, integrations) that competitors offer. This document maps those gaps and proposes a prioritised roadmap.

---

## Competitive Landscape

### Top UK Trade Software Competitors

| Software | Target Market | Starting Price (2026) |
|---|---|---|
| **Tradify** | Electricians, plumbers, HVAC — UK/AU/NZ | £35–44/user/month |
| **Jobber** | Residential/light commercial service teams — global | $29–529/month (tiered) |
| **Powered Now** | UK sole traders, gas engineers, electricians | £28–40/user/month |
| **Commusoft** | Commercial plumbing/HVAC — UK | £55–105/user/month (3-user min) |
| **Buildxact** | Residential builders/renovators — global | £119–209/month (unlimited users) |
| **RenoCalc** | Renovation builders — UK | Pay-per-quote (from £9.99) |
| **PricingPro** | Contractors needing live UK prices | Subscription |
| **ServiceM8** | iOS-first field service — UK/AU | From ~£25/month + per-job |

### Head-to-Head Feature Comparison

| Feature | **QM** | **Tradify** | **Jobber** | **Powered Now** | **Commusoft** | **Buildxact** |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Pricing model | Free (self-hosted) | £35-44/user/mo | $29-529/mo | £28-40/user/mo | £55-105/user/mo | £119-209/mo |
| Quoting wizard | ✅ Advanced (5-step) | ✅ Basic | ✅ Basic | ✅ Basic | ✅ Basic | ✅ Advanced (takeoff) |
| Invoicing + recurring | ✅ Full | ✅ Full | ✅ Full | ✅ Full | ✅ Full | ✅ Full |
| AI content generation | ✅ 11 action types | ❌ | ❌ | ❌ | ❌ | ⚠️ Basic |
| Offline AI | ✅ Deterministic | ❌ | ❌ | ❌ | ❌ | ❌ |
| Self-assessment (SA103/SA100) | ✅ Full engine | ❌ | ❌ | ❌ | ❌ | ❌ |
| CIS compliance | ✅ Native | ⚠️ Partial | ❌ | ✅ Native | ⚠️ Partial | ❌ |
| VAT management | ✅ Full + mixed-rate | ✅ Basic | ⚠️ Basic | ✅ MTD | ✅ | ⚠️ Basic |
| HMRC MTD bridging | ✅ Built-in | ❌ | ❌ | ✅ | ❌ | ❌ |
| Mileage (HMRC AMAP) | ✅ Full | ❌ | ⚠️ Basic | ❌ | ❌ | ❌ |
| Expense tracking | ✅ Full + categories | ⚠️ Basic | ⚠️ Basic | ✅ | ⚠️ Basic | ✅ Cost tracking |
| Job costing | ✅ Full | ⚠️ Basic | ✅ | ⚠️ Basic | ✅ | ✅ Advanced |
| Asset register | ✅ With depreciation | ❌ | ❌ | ❌ | ✅ | ❌ |
| E-signatures | ✅ Native | ❌ | ⚠️ Hub | ✅ | ❌ | ✅ |
| PDF generation | ✅ Branded A4 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Share links (WhatsApp) | ✅ 30-day URLs | ⚠️ Payment | ✅ Hub | ⚠️ | ✅ Portal | ❌ |
| Credit notes | ✅ Full lifecycle | ❌ | ❌ | ❌ | ❌ | ❌ |
| Email (SMTP + Resend) | ✅ Dual transport | ✅ | ✅ | ✅ | ✅ | ✅ |
| Receipt OCR | ✅ Built-in | ❌ | ❌ | ❌ | ❌ | ❌ |
| Bank reconciliation | ✅ CSV import | ❌ | ❌ | ❌ | ❌ | ❌ |
| Tax pack export | ✅ IRIS + Sage + CSV | ❌ | ❌ | ❌ | ❌ | ❌ |
| Calendar + scheduling | ✅ Google sync | ✅ | ✅ Advanced | ✅ | ✅ | ✅ |
| Multi-user/team | Single-owner only | ✅ Per-user | ✅ Tiered | ✅ Per-user | ✅ 3+ users | ✅ Unlimited |
| Mobile responsive | ✅ Full (bottom nav) | ✅ | ✅ | ✅ Mobile-first | ✅ | ✅ Onsite app |
| 2FA | ✅ TOTP + backup | ❌ | ❌ | ❌ | ❌ | ❌ |
| Behavioural security | ✅ Adaptive guard | ❌ | ❌ | ❌ | ❌ | ❌ |
| Tenant isolation | ✅ Proven (590 tests) | N/A (SaaS) | N/A (SaaS) | N/A (SaaS) | N/A (SaaS) | N/A (SaaS) |
| GDPR (erasure + SAR) | ✅ Automated | ⚠️ Manual | ⚠️ Manual | ⚠️ | ⚠️ | ⚠️ |
| Dark mode | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Kanban board | ✅ Quote DnD | ❌ | ❌ | ❌ | ❌ | ❌ |
| Test suite | ✅ 590 tests | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## Where QM Wins (Competitive Advantages)

### 1. Zero Cost / Self-Hosted
Every competitor charges £28–209+/user/month. QM is free. For a 5-person team on Tradify Pro, that's ~£2,200/year saved. On Commusoft, it's ~£4,500/year.

### 2. UK-Native Tax Engine
Full SA103/SA100 self-assessment, CIS deductions, VAT computation with mixed-rate support, HMRC MTD bridging — all built-in. No competitor offers this breadth. Most outsource tax to Xero/QuickBooks.

### 3. AI That Works Without API Keys
11 AI action types (generateQuote, suggestLineItems, improveDescription, draftScope, draftSchedule, draftMethodStatement, draftRiskAssessment, draftSpec, draftInvoice, draftChaser, summarizeReceivables) with a deterministic offline fallback. No competitor has this.

### 4. Zero-Float Money
All monetary values are integer pence (`BigInt` in DB) and percentages are basis points. No floating-point rounding errors anywhere in the calculation chain. Competitors typically use floats.

### 5. GDPR by Design
Automated purge (6-year HMRC retention on invoices, 12-month window on rejected quotes), Art. 17 erasure that respects statutory overrides, Art. 15 SAR export. Competitors rely on privacy policy pages.

### 6. E-Signatures Built-In
Customers accept quotations with a typed name e-signature, generating a signed PDF with audit trail (IP, browser, timestamp). No third-party service needed. Most competitors lack this entirely.

### 7. Comprehensive Security
TOTP 2FA with backup codes, adaptive behavioural guard (escalation ladder: observe → throttle → temp ban), per-request CSP with nonces, proven tenant isolation (590 tests). Unique in this price bracket.

### 8. Tax Pack for Accountants
IRIS-compatible, Sage-compatible, and generic CSV exports in a ZIP archive. Bridges the gap between the business owner's data and their accountant's submission tools. Nobody else offers this.

---

## Critical Gaps (What Competitors Have That QM Doesn't)

### 🔴 HIGH PRIORITY

#### 1. Multi-User / Team Support
- **Gap:** QM is single-owner only. Every competitor supports teams.
- **Who has it:** Tradify (per-user), Jobber (tiered), Commusoft (3+ users), Powered Now (per-user), Buildxact (unlimited).
- **Impact:** Blocks adoption by any business with more than one person. This is the #1 reason businesses outgrow QM.
- **What's needed:** User roles (owner, admin, engineer), per-user permissions, team scheduling, shared job access, invite flow.

#### 2. Scheduling + Dispatch Board
- **Gap:** QM has a basic calendar but no drag-and-drop scheduling, engineer assignment, or real-time dispatch.
- **Who has it:** Jobber (best-in-class), Tradify, Commusoft, Powered Now.
- **Impact:** Field teams need to assign jobs to engineers, track status, and handle last-minute changes. Without this, QM is a back-office tool, not a field tool.
- **What's needed:** Drag-and-drop schedule board, engineer assignment, time slots, status tracking (en route → on-site → completed), calendar view per engineer.

#### 3. Client Self-Service Portal
- **Gap:** QM has share links (30-day capability URLs) but no persistent client login.
- **Who has it:** Jobber ("Client Hub"), Commusoft (customer portal).
- **Impact:** Customers want to see all their quotes, invoices, and job history in one place without asking for new links. A portal also enables online payments.
- **What's needed:** Client login, quote/invoice history, job status, payment capability, document download.

### 🟡 MEDIUM PRIORITY

#### 4. Purchase Orders / Supplier Management
- **Gap:** No PO creation, supplier costing, or material ordering.
- **Who has it:** Tradify Plus, Commusoft, Buildxact.
- **Impact:** Tradespeople need to order materials for jobs and track costs against estimates.
- **What's needed:** PO creation linked to jobs, supplier database, material cost tracking, PO-to-invoice matching.

#### 5. Gas Safe / EICR Certificate Generation
- **Gap:** No native compliance document generation.
- **Who has it:** Powered Now (Gas Safe CP12, CP14, EICR), Commusoft (Gas Safe templates).
- **Impact:** Gas engineers and electricians legally must produce these certificates. Without native support, they need separate software.
- **What's needed:** Certificate templates for Gas Safe (CP12, CP14), Electrical (EICR, Minor Works), tied to job data.

#### 6. Xero / QuickBooks Integration
- **Gap:** No live accounting sync. Tax pack export is one-way.
- **Who has it:** Tradify (best Xero sync), Jobber (Xero + QBO), Commusoft.
- **Impact:** Accountants insist on Xero. Without sync, users manually re-enter data.
- **What's needed:** Invoice sync (push QM invoices to Xero/QBO), client sync, possibly expense sync.

#### 7. GPS Tracking / Time Tracking
- **Gap:** No live timer, timesheets, or GPS check-in/out.
- **Who has it:** Tradify, Jobber, Commusoft.
- **Impact:** Businesses with field teams need to track hours for payroll and job costing. GPS confirms attendance.
- **What's needed:** Mobile timer (start/stop), timesheet entries per job, GPS check-in, daily/weekly summary.

### 🟢 LOW PRIORITY

#### 8. Online Payment Gateway (Stripe)
- **Gap:** Bank details on invoices but no card payment collection.
- **Who has it:** Jobber, Tradify, Powered Now.
- **Impact:** Customers want to pay immediately. Card payments reduce average days-to-pay.
- **What's needed:** Stripe integration, payment links on invoices, auto-reconciliation on payment.

#### 9. SMS Notifications
- **Gap:** No text message reminders.
- **Who has it:** Tradify, Jobber, Powered Now (all via Twilio or similar).
- **Impact:** Email reminders get missed. SMS has 98% open rates.
- **What's needed:** Twilio integration, appointment reminders, payment reminders.

#### 10. Floor Plan Measurement / Takeoff
- **Gap:** No drawing upload or quantity measurement.
- **Who has it:** RenoCalc, Buildxact, EstimatorXpress, PricingPro.
- **Impact:** Renovation builders need to measure from floor plans. Niche but high-value for builders.
- **What's needed:** PDF/image upload, room detection (AI), area/volume calculation, trade-specific output.

---

## Proposed Roadmap

### Phase 1: Multi-User + Scheduling (Target: Q4 2026)

**Goal:** Unlock team adoption — the biggest market expansion.

| # | Feature | Effort | Impact |
|---|---|---|---|
| 1.1 | User roles & permissions (owner, admin, engineer) | High | 🔴 |
| 1.2 | Team invitation flow | Medium | 🔴 |
| 1.3 | Scheduling board (drag-and-drop, engineer assignment) | High | 🔴 |
| 1.4 | Time tracking (mobile timer + timesheets) | Medium | 🟡 |
| 1.5 | Schedule-per-engineer views | Low | 🟡 |

**Testing:** Add unit tests for role permissions, scheduling logic, and time calculation. E2E tests for invite flow and schedule board.

---

### Phase 2: Client Portal + Payments (Target: Q1 2027)

**Goal:** Give customers a persistent place to interact with the business.

| # | Feature | Effort | Impact |
|---|---|---|---|
| 2.1 | Client portal (login, quote/invoice history, job status) | High | 🟡 |
| 2.2 | Stripe payment gateway integration | Medium | 🟢 |
| 2.3 | Payment links on invoices + auto-reconciliation | Medium | 🟢 |
| 2.4 | Online quote acceptance (portal-based, not just share links) | Medium | 🟡 |

**Testing:** E2E tests for client portal flow, payment simulation, acceptance workflow.

---

### Phase 3: UK Compliance + Integrations (Target: Q2 2027)

**Goal:** Deepen UK-specific moat and reduce friction with accountant tools.

| # | Feature | Effort | Impact |
|---|---|---|---|
| 3.1 | Gas Safe / EICR certificate templates | Medium | 🟡 |
| 3.2 | Xero invoice sync | Medium | 🟡 |
| 3.3 | QuickBooks invoice sync | Medium | 🟡 |
| 3.4 | Purchase orders + supplier database | Medium | 🟡 |
| 3.5 | SMS reminders (Twilio) | Low | 🟢 |

**Testing:** Unit tests for certificate data extraction, sync conflict resolution, PO calculations.

---

### Phase 4: Advanced Features (Target: Q3 2027)

**Goal:** Differentiate further and serve niche markets.

| # | Feature | Effort | Impact |
|---|---|---|---|
| 4.1 | Floor plan takeoff (AI-assisted) | High | 🟢 Niche |
| 4.2 | Live supplier pricing feeds | High | 🟢 Niche |
| 4.3 | Multi-currency support | Medium | 🟢 |
| 4.4 | Custom report builder | Medium | 🟢 |
| 4.5 | API for third-party integrations | Medium | 🟢 |

---

## Unique Selling Propositions (Marketing)

These are features **no competitor offers** — lead with them in marketing:

| USP | Competitor Status |
|---|---|
| Free forever (self-hosted) | Nobody else is free |
| AI that works without API keys | Nobody has offline AI |
| Full self-assessment engine | Nobody includes SA103/SA100 in quoting software |
| Integer money (zero-float) | Nobody else uses BigInt pence throughout |
| GDPR by design (automated purge, SAR) | Nobody else automates this |
| E-signatures built-in | Most lack it |
| Tax pack for accountants (IRIS/Sage) | Unique — bridges business-to-accountant gap |
| 590 tests + tenant isolation | Unheard of in this market segment |
| 2FA + behavioural security guard | Unique in this price bracket |

---

## Market Positioning

```
                    DEPTH OF UK FEATURES
                    Low ◄─────────────────► High
                    │                        │
          Low ◄─────┼────────────────────────┼─────► High
                    │                        │
    BREADTH OF      │  ServiceM8             │  QM (post-Phase 2)
    FEATURES        │  YourTradebase         │
                    │                        │
                    │  Powered Now           │  Tradify
                    │                        │  Jobber
                    │                        │  Commusoft
                    │                        │  Buildxact
                    │                        │
```

**Current QM position:** High depth, low breadth (single-user only).
**Target QM position (post-Phase 2):** High depth AND high breadth — the most complete free UK trade platform.

---

## Key Metrics to Track

| Metric | Current | Target (12 months) |
|---|---|---|
| Supported team sizes | 1 (sole trader) | 1–10+ users |
| AI action types | 11 | 15+ |
| Test count | 590 | 700+ |
| Time to first quote (new user) | Unknown | < 10 minutes |
| Accountant integrations | IRIS + Sage CSV | + Xero sync + QBO sync |
| Payment methods | Bank transfer only | + Card (Stripe) + Online |

---

## Decision Points

1. **Multi-user pricing model:** Keep free forever and add team features, or introduce a freemium tier? The competitive advantage is "free" — losing that changes the value proposition.

2. **Client portal scope:** Persistent login (full portal) or keep share links and enhance them? Full portal is more work but more competitive.

3. **Supplier integrations:** Build native Jewson/Travis Perkins feeds or support manual entry? Native feeds are high-effort but differentiate strongly.

4. **Mobile app:** PWA vs native (React Native / Expo)? Current responsive web works well — is a native app worth the maintenance cost?

---

*Document generated from competitive research conducted September 2026. Competitor pricing and features verified from vendor websites and independent review sites.*
