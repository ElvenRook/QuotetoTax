# Quotation Master — Fix Roadmap

## Overview

Database migration history is out of sync with the Prisma schema. Three feature areas
(bank details, credit notes, recurring invoices) were applied via `prisma db push`
without generating proper migration files. This creates data-loss risk if a future
`prisma migrate dev` triggers a table rebuild. This roadmap fixes the drift, adds
proper tests, and hardens the project for production.

**Current state:** 426 unit tests pass, E2E infrastructure is operational (Playwright,
6 specs, 6 browsers). Only mock data exists — no real client records at risk.

---

## Phase 1: Generate Missing Migration

**Goal:** Create a proper migration that captures all schema changes applied via `db push`.

| Step | Action |
|------|--------|
| 1.1 | `npm run db:backup` — backup dev database |
| 1.2 | `npx prisma migrate dev --name add_bank_credit_notes_recurring` — Prisma detects drift and generates SQL |
| 1.3 | Review the generated SQL before applying |
| 1.4 | Apply (should be a no-op on the DB since `db push` already applied it) |

**What the migration adds:**
- `bankAccountName`, `bankSortCode`, `bankAccountNumber`, `bankName` on BusinessSettings
- `creditNoteSeq` on Business, `creditNoteNumberFormat` on BusinessSettings
- `type`, `creditNoteOfId`, `creditNoteReason`, `generatedFromRecurringId` on Invoice
- `RecurringInvoice` + `RecurringInvoiceLineItem` tables
- `storagePath` on Attachment, `recurringInvoiceId` on AuditEvent
- `recurringInvoiceRemindDays` on BusinessSettings
- New indexes on Invoice and RecurringInvoice

**Verification:**
- [ ] `npx prisma migrate status` — "Database schema is up to date"
- [ ] `npm run lint` — passes
- [ ] `npm run typecheck` — passes
- [ ] `npm run test` — 426+ tests pass
- [ ] `npm run build` — production build succeeds
- [ ] `npm run test:e2e` — E2E tests pass

---

## Phase 2: Fix Test Script + Missing Whitelist Entries

**Goal:** Fix the BACS workflow test script and add missing API whitelist entries.

| Step | Action |
|------|--------|
| 2.1 | Fix `scripts/test-bacs-workflow.ts` — unwrap `data?.data?.items` consistently |
| 2.2 | Remove the fragile dashboard-stats fallback |
| 2.3 | Add `creditNoteNumberFormat` to `splitPatch` whitelist in `src/app/api/business/route.ts` |
| 2.4 | Add `recurringInvoiceRemindDays` to `splitPatch` whitelist in `src/app/api/business/route.ts` |
| 2.5 | Add both fields to `pick()` whitelist in `src/server/businesses.ts` |
| 2.6 | Add both fields to `businessSettingsUpdateSchema` in `src/lib/validators.ts` |

**Verification:**
- [ ] `npm run test` — unit tests pass
- [ ] `npx tsx scripts/test-bacs-workflow.ts` — BACS workflow passes end-to-end

---

## Phase 3: Re-seed Database with Clean Data

**Goal:** Ensure the dev database has fresh, consistent mock data after migration.

| Step | Action |
|------|--------|
| 3.1 | `npm run db:backup` — backup before re-seed |
| 3.2 | `npm run db:seed` — creates owner + business + settings |
| 3.3 | `npx tsx scripts/seed-mock-data.ts` — populates clients, quotes, invoices, calendar, emails |
| 3.4 | Verify Settings page loads all sections |
| 3.5 | Verify Dashboard shows correct stats |

**Verification:**
- [ ] Settings page shows bank details (Acme Roofing Ltd, 12-34-56, 12345678, Barclays)
- [ ] Dashboard shows correct quote/invoice/payment counts
- [ ] Can create → send → share → pay an invoice via the UI
- [ ] `npm run test` — all tests pass
- [ ] `npm run build` — production build succeeds

---

## Phase 4: Add Missing Unit Tests

**Goal:** Cover gaps in test coverage for the newly-migrated fields.

| Step | Action |
|------|--------|
| 4.1 | Add test: bank details persistence (create business, set bank fields, verify GET/PATCH cycle) |
| 4.2 | Add test: credit note fields (verify `type`, `creditNoteOfId` work through the API) |
| 4.3 | Add test: recurring invoice fields (verify `RecurringInvoice` model is queryable) |
| 4.4 | Add test: BACS share page content (bank details render in HTML and PDF) |

**Verification:**
- [ ] `npm run test` — all tests pass (should be 430+ tests)
- [ ] `npm run build` — production build succeeds

---

## Phase 5: E2E Test Coverage

**Goal:** Add E2E tests for bank details and invoice share workflow.

| Step | Action |
|------|--------|
| 5.1 | Add `bank-details.spec.ts` — tests Settings page bank details section |
| 5.2 | Add `invoice-share.spec.ts` — tests full share flow (create, send, share, verify, pay) |
| 5.3 | Both specs use `gotoStable()` and `fillStable()` helpers |
| 5.4 | Both work across all 6 browser projects |

**Verification:**
- [ ] `npm run test:e2e` — all E2E tests pass (existing + new)
- [ ] Mobile tap targets ≥ 44px
- [ ] No horizontal overflow on mobile viewports

---

## Phase 6: Add DB Restore Script

**Goal:** Complement the backup script with a restore capability.

| Step | Action |
|------|--------|
| 6.1 | Create `scripts/restore-db.ps1` — takes backup timestamp, validates, restores |
| 6.2 | Add `db:restore` script to `package.json` |
| 6.3 | Test round-trip: backup → modify data → restore → verify original data |

**Verification:**
- [ ] `npm run db:backup` creates backup
- [ ] Modify data, verify change
- [ ] `npm run db:restore -- backup-{timestamp}` restores original
- [ ] Data is intact

---

## Phase 7: Add Migration Drift CI Check

**Goal:** Prevent future `db push` against dev database from going unnoticed.

| Step | Action |
|------|--------|
| 7.1 | Create `scripts/check-migration-drift.ts` — runs `prisma migrate status`, fails on drift |
| 7.2 | Add `db:check-drift` script to `package.json` |
| 7.3 | Document in AGENTS.md |

**Verification:**
- [ ] Script detects no drift on clean state
- [ ] Script detects drift after manual schema change

---

## Execution Order

| Phase | Depends On | Effort |
|-------|-----------|--------|
| 1: Generate Migration | None | Low |
| 2: Fix Test Script | Phase 1 | Low |
| 3: Re-seed Database | Phase 1 | Low |
| 4: Unit Tests | Phases 1-3 | Medium |
| 5: E2E Tests | Phases 1-3 | Medium |
| 6: DB Restore Script | None | Low |
| 7: Drift CI Check | None | Low |

---

## Key Files

| File | Purpose |
|------|---------|
| `prisma/schema.prisma` | Data model |
| `prisma/migrations/` | Migration history (21 existing) |
| `src/server/businesses.ts` | Business settings DAO + whitelists |
| `src/app/api/business/route.ts` | PATCH handler with `splitPatch` |
| `src/lib/validators.ts` | Zod schemas for settings |
| `scripts/seed-mock-data.ts` | Mock data seeder |
| `scripts/test-bacs-workflow.ts` | BACS workflow E2E test |
| `scripts/backup-db.ps1` | Database backup script |
| `tests/e2e/` | Playwright E2E specs |
