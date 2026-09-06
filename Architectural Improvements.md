# Architectural Improvements Roadmap

Candidates from the architecture survey, ordered by priority and estimated
effort. None have been implemented yet.

---



---

### 2. Extract `invoices.ts` Sub-modules
**Effort:** 1-2 days
**Risk:** Medium
**Files:** `src/server/invoices.ts` (1639 lines)

Split into focused modules:
- `invoices-core.ts` — CRUD, status transitions
- `invoices-payments.ts` — payment recording, statutory interest
- `invoices-cis.ts` — CIS deduction logic
- `invoices-dashboard.ts` — analytics queries (212 lines, extractable)
- `invoices-gdpr.ts` — retention/purge operations (134 lines, extractable)

Each concern becomes independently testable. ~30 import paths need updating.

--

### 6. Extract `shares.ts` Sub-modules
**Effort:** 1 day
**Risk:** Medium
**Files:** `src/server/shares.ts` (1003 lines, contains 517-line function)

Split into:
- `shares-core.ts` — token CRUD
- `shares-render.ts` — public page data assembly
- `shares-accept.ts` — acceptance/signing workflow

---

## Priority 3 — Lower Impact or Higher Risk

### 7. InvoiceEditor Component Decomposition
**Effort:** 1 day
**Risk:** Medium
**Files:** `src/components/invoices/InvoiceEditor.tsx` (949 lines)

Split into `DraftEditor`, `SentView`, `VoidButton`, `BillToAddress`, and
`InvoiceTotals`. Share `BillToAddress` with `src/server/pdf.tsx`. The
`CreditNoteEditor.tsx` (581 lines) is a near-duplicate and should be aligned.

---


### 10. Expand Server Component Adoption
**Effort:** 2+ days
**Risk:** High
**Files:** Multiple page components

87 of 96 components are `"use client"`. Read-only pages (client list,
quotation list, expense list) could be server-rendered with client islands.
Requires refactoring the data-fetching pattern from client-side `useEffect`
to server-side `fetch` in page components.
