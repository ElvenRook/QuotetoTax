# Architectural Improvements Roadmap

Candidates from the architecture survey, ordered by priority and estimated
effort.

---

## Completed

### 1. `quotations.ts` Server File Split
**Status:** ✅ Done
Split `quotations.ts` (1156 lines) into 4 focused modules:
- `quotations-types.ts` (275 lines) — DTOs, serialization, interfaces
- `quotations-dashboard.ts` (148 lines) — listing, stats, accepted quotes
- `quotations-gdpr.ts` (49 lines) — retention + purge
- `quotations.ts` (562 lines) — core CRUD, barrel re-exports (-51%)

Extracted shared `copyQuoteToDraft()` helper eliminating duplication between `duplicateQuote` and `requoteQuote`. Zero import path changes across 26 consumers.

### 2. `invoices.ts` Server File Split
**Status:** ✅ Done
Split `invoices.ts` (1755 lines) into `invoices-gdpr.ts` (GDPR erasure/export) and `invoices-dashboard.ts` (quarterly analytics). `computePaymentStatus()` extracted as shared helper. ~22% reduction (1755 → 1360 lines).

### 5. ConfirmDialog / PromptDialog extraction
**Status:** ✅ Done
Replaced all `window.confirm` (21 sites) and `window.prompt` (2 sites) with
accessible `ConfirmDialog` and `PromptDialog` components. `useConfirm()` /
`usePrompt()` hooks via context. E2E tests updated to click in-DOM buttons
instead of native dialog handlers.

### 6. Extract `shares.ts` Sub-modules
**Status:** ✅ Done
Split `shares.ts` (1003 lines) into `shares-core.ts`, `shares-render.ts`,
`shares-accept.ts` with barrel re-export from `shares.ts`. Zero import path
changes across consumers.

### 7. InvoiceEditor Component Decomposition
**Status:** ✅ Done
Split `InvoiceEditor.tsx` (925 lines) into 4 focused modules:
- `BillToAddress.tsx` (72 lines) — BillTo types, helpers, address component
- `SentInvoiceView.tsx` (242 lines) — read-only sent invoice view + VoidButton
- `DraftInvoiceEditor.tsx` (472 lines) — full draft/revise editing UI
- `InvoiceEditor.tsx` (99 lines) — orchestrator with re-exports

Zero import path changes across consumers. CreditNoteEditor uses its own separate component (not extracted in this phase).

### 11. Fire-and-forget error logging
**Status:** ✅ Done
Replaced 9 bare `.catch(() => {})` across `quotations.ts`, `invoices.ts`, `shares-accept.ts`, `shares-core.ts`, `receipts.ts`, `tax-quarters.ts` with structured `log("warn", ...)` calls. Failures are now visible in production logs while remaining non-blocking.

### 12. Debounce sweepOverdue on page loads
**Status:** ✅ Done
Added an in-memory debounce guard (`SWEEP_OVERDUE_MIN_INTERVAL_MS = 10 min`) keyed by `businessId`. Prevents redundant `updateMany` + `findMany` + reminder scheduling on every invoice list/detail page load.

### 13. Bank import race condition fix
**Status:** ✅ Done
Moved invoice status check and bank-tx matched-status check inside `$transaction` in `matchTransactionToInvoice`. Prevents duplicate payment creation under concurrent matching. Also fixed two `serializeTransaction(updated!)` non-null assertions.

### 14. Receipt match/delete transaction safety
**Status:** ✅ Done
Wrapped `matchReceiptToExpense` in `db.$transaction` (receipt + expense update atomic). Reversed `deleteReceipt` order to delete DB record first, then file — prevents orphaned DB rows if file delete fails.

### 15. Bank CSV row limit
**Status:** ✅ Done
Added `MAX_BANK_CSV_ROWS = 10_000` guard after `parseBankCsv`. Rejects oversized CSVs before creating thousands of `BankTransaction` records.

### 16. Standardize businessId helpers
**Status:** ✅ Done
Replaced 63 instances of `getBusinessIdForOwner` + `if (!businessId) throw` with `requireBusinessId` across 10 files (bank-import, assets, cis, job-costing, mileage, receipts, tax-quarters, vat, routes, self-assessment, calendar, clients). Removed private `bus()` wrappers in `clients.ts` and `calendar.ts`.

### 17. TaxAdjustment Int→BigInt migration
**Status:** ✅ Done
Changed 9 money columns in `TaxAdjustment` from `Int` to `BigInt` for schema consistency. Added `Number()` conversion on API reads and `BigInt()` on writes. Applied via `prisma db push`.

### 18. Structured logger for email senders
**Status:** ✅ Done
Replaced 3 `console.error` calls in `email-senders.ts` and 1 `console.warn` in `ai/route.ts` with structured `log()` calls for proper correlation and production debugging.

### 19. Fix scheduler metric counts
**Status:** ✅ Done
Updated `sweepOverdue` to return `{ overdueCount }` and `sweepReminders` to return `{ remindersSent }`. Scheduler now accumulates actual counts instead of counting businesses processed.

### 20. Bound dashboard payment query
**Status:** ✅ Done
Added `receivedAt: { gte: 2 years ago }` filter to `getInvoiceDashboardStats` payment query. Prevents unbounded loading of all historical payments.

### 21. Dead code cleanup
**Status:** ✅ Done
Removed `void optional;` and unused `optional` array from `env.ts`.

---

## Priority 3 — Lower Impact or Higher Risk

### 10. Expand Server Component Adoption
**Status:** ⏭ Skipped
**Effort:** 2+ days
**Risk:** High
**Reason:** High effort, high risk of breaking changes across 87 client components. Defer until other priorities are addressed.
