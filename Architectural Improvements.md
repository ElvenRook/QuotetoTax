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

---

## Priority 3 — Lower Impact or Higher Risk

### 10. Expand Server Component Adoption
**Effort:** 2+ days
**Risk:** High
**Files:** Multiple page components

87 of 96 components are `"use client"`. Read-only pages (client list,
quotation list, expense list) could be server-rendered with client islands.
Requires refactoring the data-fetching pattern from client-side `useEffect`
to server-side `fetch` in page components.
