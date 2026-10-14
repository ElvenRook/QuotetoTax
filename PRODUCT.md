# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: the on-site UK sole trader** — a one-person tradesperson (roofer, plumber, electrician, builder) doing the work themselves, quoting from a phone between jobs, checking who owes what at the end of a day on site. Future design work optimises for this user first: mobile-first, one-thumb, fast capture, plain language.

Secondary (confirmed as served, not optimised first): small contractor offices where an owner or admin manages quotes and invoices from a desk.

## Product Purpose

QuotetoTax handles the financial and administrative side of running a UK trade business — quotations, jobs, invoices, payments, expenses, job costing, CIS/VAT and tax records — in one connected system, so the owner gets back to the actual work.

> **You started a business. Not a paperwork business.**

Success means the owner can see, from one place: what they quoted, what was accepted, what work is underway, what they invoiced, who owes what, what they've been paid, what jobs actually profited, and what still needs action — without maintaining disconnected spreadsheets, documents and apps. It is a practical business tool, not accounting software, and it does not replace an accountant or tax adviser.

## Positioning

**UK trades-native, not accountant-speak.** The product is built around how UK tradespeople actually work — GB phone formatting, statutory late-payment interest, CIS reverse-charge, VAT quarters, self-assessment, WhatsApp share links for client acceptance, plain-English copy — rather than adapting accounting-software conventions to a trades business. A neighbouring accounting product could not truthfully copy this: it would have to abandon its own conventions.

Related supporting truths (capabilities, not the anchor): the whole quote → job → invoice → payment → tax lifecycle lives in one connected system, and self-hosting/private deployment remains a preserved capability.

## Operating Context

- **Where it's used:** phone on site (primary), desktop in the office or at home (secondary). Mobile web must feel native-fast on mid-range devices.
- **The core ritual:** quote a job from the phone → client accepts (share link `/s/[token]` via WhatsApp or email) → job runs with costs tracked against it → one-click invoice from the job → send → chase → payment recorded → profit and tax position visible.
- **Communications:** WhatsApp click-to-chat and email sending (SMTP or Resend); 30-day unguessable share links; the client self-service portal (`/portal/*`) has its own session system.
- **UK frame:** GBP/pence, UK tax year, HMRC-facing records (VAT quarters, CIS, self-assessment), BoE base rate + 8% statutory interest computed server-side, accountant handoff as a read/records relationship.
- **Environment:** hosted product at quotetotax.com run as a real business; self-host install is a supported capability of the same MIT-licensed codebase. Postgres, local dev on :3000.

## Capabilities and Constraints

**Confirmed capabilities:** 5-step quotation wizard with line items (materials/labour/other), per-line markups, labour hours × rate, branded PDF export, email/WhatsApp sending; accept-to-job → invoice-from-job one-click flow; job costing with cost entries and profit reporting; invoice lifecycle (draft/send/revise/credit notes) with partial payments and statutory interest; client records + CSV import + self-service portal; calendar/dispatch, assets, recurring invoices, expenses/mileage/receipts, bank import matching, time tracking, suppliers/purchase orders/bills, certificates; UK tax surfaces (VAT, CIS, self-assessment); Xero/QuickBooks/FreeAgent import; AI assistance (descriptions, line items, risk assessments, spec sheets) with owner review gates.

**Binding constraints:**
- All money is **integer pence** (`BigInt` in DB); percentages are basis points. Never floats. Convert only at the API↔DB boundary.
- AI output never touches totals or gets sent without explicit owner confirmation; offline deterministic fallback when no keys; privacy mode blocks vision endpoints (no image leaves the machine).
- Tax/accounting/legal interpretation is **software calculations and prompts under configured rules, clearly distinguished from professional advice** — never claim to be advice.
- Deterministic calculation engine: totals are pure integer math, unit-tested against hand-computed references.
- Tenant isolation is absolute: every DAO query is `businessId`-scoped; regression-guarded by integration suites.
- Mobile conventions: ≥44px touch targets (WCAG 2.5.5), safe-area aware, no HTML tables on page, bottom tab nav under 1024px.
- Terminology: **quotation/quote, job, invoice, payment**; sole trader/contractor; CIS, VAT, Self Assessment.

**Open decisions:** none recorded as binding at init; future undecided product facts get recorded here rather than invented.

## Brand Commitments

- **Name:** QuotetoTax (package `quotetotax`). Repo formerly "Quotation Master" — do not revive the old name in new copy.
- **Voice (binding):** practical, plain-English, tradesperson-first; never accountant-speak. Established taglines/lines that carry the voice: *"You started a business. Not a paperwork business."* and *"Manage the work. Manage the money. Keep the paperwork under control."*
- **Personality:** simple, practical, UK-focused, mobile-friendly, professional, accurate, transparent, secure, evidence-based.
- **Assets:** no custom logo asset exists yet — branding endpoints (`/api/app-branding/logo|icon`) serve a `FALLBACK_LOGO` SVG; no real logo file is on hand (absence recorded under Evidence).

## Evidence on Hand

- `docs/master-blueprint.md` — full product/architecture blueprint (§1–100), the product source of truth.
- `docs/getting-started.md` — complete user guide (rendered at `/help/getting-started`).
- `docs/competitive-gap-analysis.md`, `docs/roadmap.md` — market position and plans.
- 2051 passing tests, lint/typecheck clean — functional evidence of maturity.
- **Absences future work must not fabricate:** no customer testimonials, case studies, press coverage, pricing page, user logos, or real-customer screenshots. No production logo asset. Seed demo data (`owner@example.com`) is a demo, not a real customer.

## Product Principles

1. **Trades-native beats accounting-native.** When conventions conflict, choose how a UK tradesperson actually works and talks — not how accounting software does it.
2. **One connected lifecycle, not feature islands.** Quote → job → invoice → payment → tax must stay linked end-to-end (one-click where the industry standard is a single motion); never rebuild the spreadsheet scatter inside the product.
3. **The software shows; it never advises.** Calculations are deterministic, auditable, integer-exact — and always visibly distinguished from professional tax/accounting advice.
4. **Designed for the phone between jobs.** The on-site sole trader is the first user; if a flow is slow or awkward one-handed on a phone, it is not done.
5. **The owner's data belongs to the owner.** Privacy, tenant isolation and self-hosting capability are preserved features, not marketing copy.

## Accessibility & Inclusion

- **Touch:** ≥44px interactive targets everywhere (WCAG 2.5.5), enforced by `tests/unit/mobile-compat.test.tsx` and e2e tap-target checks.
- **Responsive:** 375/390/768px verified with no horizontal overflow; safe-area insets respected (`viewportFit: "cover"`); app shell flips at 1024px.
- **Forms:** numeric keyboards (`inputMode`/`type="tel"`) for phone/money entry; no HTML tables on page (flex/`truncate` layouts).
- **Standard:** WCAG 2.2 Level AA is the standing definition of done for all UI. New or changed routes must pass an axe scan with zero `critical`/`serious` violations (`npm run test:a11y`, suite `tests/e2e/a11y.spec.ts` with `wcag2a`/`wcag2aa`/`wcag22aa` tags); labels are programmatically associated; menus and custom widgets are keyboard-operable (arrow keys, Escape, focus restore). Known conformance gaps and the feedback channel are published at `/accessibility`. A manual screen-reader pass (plan Phase 5) runs periodically on top of the automated gates.
