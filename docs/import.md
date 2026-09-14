# Data Import Plan

Comprehensive plan for importing data into Quotation Master, covering CSV imports, competitor connectors, and onboarding UX.

## Table of Contents

- [1. Architecture Overview](#1-architecture-overview)
- [2. Phase 1: Import Infrastructure](#2-phase-1-import-infrastructure)
- [3. Phase 2: Core Data Imports](#3-phase-2-core-data-imports)
- [4. Phase 3: Supporting Data Imports](#4-phase-3-supporting-data-imports)
- [5. Phase 4: Competitor Connectors](#5-phase-4-competitor-connectors)
- [6. Phase 5: UX Polish & Edge Cases](#6-phase-5-ux-polish--edge-cases)
- [7. Implementation Order](#7-implementation-order)
- [8. Data Model Reference](#8-data-model-reference)
- [9. CSV Template Specifications](#9-csv-template-specifications)

---

## 1. Architecture Overview

**Core principle:** Build a shared import engine once, reuse it for every import type. This avoids the current problem of 3 independent parsers with duplicated logic.

### Directory Structure

```
src/
  lib/
    import-engine/           ← NEW: shared infrastructure
      csv-parser.ts          ← shared PapaParse wrapper, BOM stripping, size limits
      header-mapper.ts       ← fuzzy synonym-based column auto-mapping
      validators.ts          ← shared Zod row validation + error formatting
      types.ts               ← ImportPreview, RowError, ImportResult, etc.
      amount.ts              ← unified money parsing (£, commas, negatives)
      dates.ts               ← unified date parsing (DD/MM/YYYY, YYYY-MM-DD, etc.)
      templates.ts           ← CSV template definitions per import type
  
  app/
    (app)/
      import/
        page.tsx             ← hub page: all import types as cards
        clients/page.tsx     ← client import (existing, moved here)
        invoices/page.tsx    ← historical invoice import
        quotes/page.tsx      ← historical quotation import
        suppliers/page.tsx   ← supplier import
        mileage/page.tsx     ← mileage log import
        expenses/page.tsx    ← expense import (existing, moved here)
        assets/page.tsx      ← asset/equipment import
        certificates/page.tsx← certificate import
        calendar/page.tsx    ← calendar event import
        purchase-orders/page.tsx ← PO import
        xero/page.tsx        ← branded "Import from Xero"
        quickbooks/page.tsx  ← branded "Import from QuickBooks"
        freeagent/page.tsx   ← branded "Import from FreeAgent"
    
    api/
      import/
        [type]/
          route.ts           ← generic two-phase import endpoint
        xero/
          connect/route.ts   ← OAuth initiation
          callback/route.ts  ← OAuth callback
          import/route.ts    ← data import from Xero
        quickbooks/
          connect/route.ts
          callback/route.ts
          import/route.ts
        freeagent/
          connect/route.ts
          callback/route.ts
          import/route.ts
  
  server/
    import/
      invoices.ts            ← invoice import logic
      quotes.ts              ← quotation import logic
      suppliers.ts           ← supplier import logic
      mileage.ts             ← mileage import logic
      assets.ts              ← asset import logic
      certificates.ts        ← certificate import logic
      calendar.ts            ← calendar import logic
      purchase-orders.ts     ← PO import logic
      xero.ts                ← Xero API client + data mapping
      quickbooks.ts          ← QuickBooks API client + data mapping
      freeagent.ts           ← FreeAgent API client + data mapping
```

### Shared Import Engine Interface

```ts
// src/lib/import-engine/types.ts
interface ImportConfig {
  type: string;              // "clients" | "invoices" | "suppliers" | etc.
  maxRows: number;           // per-type limit
  maxBytes: number;          // per-type limit
  requiredFields: string[];  // fields that must be present
  synonymMap: Record<string, string[]>;  // header → field synonyms
  validator: ZodSchema;      // per-row Zod schema
}

interface ImportPreview {
  headers: string[];
  mapping: Record<string, string>;  // csv header → field name
  sampleRows: Record<string, string>[];
  validCount: number;
  errorCount: number;
  errors: RowError[];
}

interface RowError {
  row: number;
  column: string;
  message: string;
  value: string;
}

interface ImportResult {
  imported: number;
  skippedExisting: number;
  skippedInFile: number;
  errorCount: number;
  errors: RowError[];
}
```

### API Pattern

All imports use the two-phase pattern (dry-run → confirm):

```
POST /api/import/{type}
Body: { csv: string, mapping?: Record<string, string>, confirm?: boolean }

Dry run (no confirm):
  → Parse CSV
  → Auto-map headers
  → Validate rows
  → Return preview (headers, mapping, validCount, errors, sampleRows)

Confirm (confirm: true):
  → Re-parse CSV (stateless)
  → Apply mapping
  → Validate rows
  → Bulk create records
  → Return result (imported, skipped, errors)
```

---

## 2. Phase 1: Import Infrastructure

**Goal:** Build the shared import engine and hub page. Foundation for everything else.

### 2.1 Shared Import Engine

| File | Purpose | Replaces |
|------|---------|----------|
| `csv-parser.ts` | PapaParse wrapper with BOM stripping, size/row limits, encoding detection | Duplicated logic in csv-clients, csv-expenses, csv-bank |
| `header-mapper.ts` | Fuzzy synonym-based column auto-mapping with confidence scores | 3 separate `mapHeaderToField` implementations |
| `validators.ts` | Shared Zod row validation, error formatting, partial import support | Duplicated validation patterns |
| `types.ts` | `ImportPreview`, `RowError`, `ImportResult`, `ImportConfig` types | 3 incompatible type definitions |
| `amount.ts` | Unified money parsing: `£1,250.50`, `(1,250.50)`, `-1250.50` → pence | `parseBankAmount` vs `parseAmountToPence` |
| `dates.ts` | Unified date parsing: DD/MM/YYYY, YYYY-MM-DD, DD Mon YYYY → ISO | `parseBankDate` vs `normaliseDate` |
| `templates.ts` | CSV template definitions per import type (headers, examples, required flags) | No existing templates |

### 2.2 Generic Import API Route

Single endpoint handling all import types via the `type` path parameter:

```
POST /api/import/clients        ← existing client import, refactored
POST /api/import/invoices       ← new
POST /api/import/quotes         ← new
POST /api/import/suppliers      ← new
POST /api/import/mileage        ← new
POST /api/import/expenses       ← new (replaces row-by-row calls)
POST /api/import/assets         ← new
POST /api/import/certificates   ← new
POST /api/import/calendar       ← new
POST /api/import/purchase-orders ← new
```

### 2.3 Import Hub Page

Card-based hub at `/import` showing all import options:

```
┌─────────────────────────────────────────────────┐
│  Import your data                                │
│                                                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐         │
│  │ Clients  │ │ Invoices │ │  Quotes  │         │
│  │  ✅ done │ │  NEW     │ │  NEW     │         │
│  └──────────┘ └──────────┘ └──────────┘         │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐         │
│  │Suppliers │ │ Mileage  │ │ Expenses │         │
│  │  NEW     │ │  NEW     │ │  ✅ done │         │
│  └──────────┘ └──────────┘ └──────────┘         │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐         │
│  │ Assets   │ │  Certs   │ │ Calendar │         │
│  │  NEW     │ │  NEW     │ │  NEW     │         │
│  └──────────┘ └──────────┘ └──────────┘         │
│  ┌──────────┐                                   │
│  │  POs     │                                   │
│  │  NEW     │                                   │
│  └──────────┘                                   │
│                                                  │
│  Or import from your accounting software:        │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐         │
│  │   Xero   │ │QuickBooks│ │FreeAgent │         │
│  │  BRANDED │ │  BRANDED │ │  BRANDED │         │
│  └──────────┘ └──────────┘ └──────────┘         │
└─────────────────────────────────────────────────┘
```

### 2.4 CSV Template Downloads

Every import page includes a "Download template" button generating a CSV with:
- Correct column headers
- 2-3 example rows
- Required columns marked with asterisks

### 2.5 Route Protection

Add `/import` to protected prefixes in `src/proxy.ts`:

```ts
const PROTECTED = ["/dashboard", "/quotations", "/invoices", "/clients", "/calendar", 
  "/settings", "/onboarding", "/expenses", "/mileage", "/jobs", "/cis", "/vat", 
  "/bank-imports", "/receipts", "/self-assessment", "/import"];
```

### 2.6 Sidebar Navigation

Add "Import" to sidebar in `AppShell.tsx` with `database` icon, permission `settings:visibility`:

```ts
{ href: "/import", label: "Import", icon: Database, permission: "settings:visibility" },
```

---

## 3. Phase 2: Core Data Imports

These are the imports that matter most for a migrating tradesman.

### 3.1 Historical Invoices

**Two depth options (user chooses on upload):**

| Depth | Fields Imported | Use Case |
|-------|----------------|----------|
| **Minimal** | Client name, invoice number, date, total, status, due date | Quick migration — just need to track who owes money |
| **Full** | All above + line items, payment history, CIS flag, payment terms | Complete financial record migration |

**CSV template (minimal):**
```
Client Name*, Invoice Number*, Issue Date*, Due Date*, Total (£)*, Status*, Amount Paid (£)
Acme Roofing, INV-0001, 15/01/2026, 14/02/2026, 1250.00, Paid, 1250.00
Smith Construction, INV-0002, 20/01/2026, 19/02/2026, 3500.00, Unpaid, 0.00
```

**CSV template (full — multi-row per invoice):**
```
Client Name*, Invoice Number*, Issue Date*, Due Date*, Status*, Line Description*, Qty*, Unit Cost (£)*, VAT Rate (%), Amount Paid (£)
Acme Roofing, INV-0001, 15/01/2026, 14/02/2026, Paid, Roof repair, 1, 800.00, 20, 1250.00
Acme Roofing, INV-0001, 15/01/2026, 14/02/2026, Paid, Materials, 1, 250.00, 20, 1250.00
```

**Validation rules:**
- Invoice number must be unique per business (warn on duplicate, offer to skip/update)
- Client name matched against existing clients (create placeholder if not found)
- Status must be one of: PAID, UNPAID, OVERDUE, VOID
- Dates validated (no future dates for historical invoices)
- Totals must match line items (if full depth)

**Post-import:** Invoices created as `ISSUED` status (historical, not editable). Computed totals recalculated from line items.

### 3.2 Historical Quotations

**CSV template:**
```
Client Name*, Quote Number*, Title*, Status*, Issue Date*, Total (£), Accepted Date, Rejected Date, Notes
Acme Roofing, QT-0001, Kitchen extension, Accepted, 01/12/2025, 15000.00, 15/12/2025,,
Smith Construction, QT-0002, Bathroom refit, Rejected, 10/01/2026, 8500.00,, 20/01/2026, Too expensive
```

**Validation rules:**
- Quote number must be unique per business
- Status must be one of: DRAFT, SENT, ACCEPTED, REJECTED, EXPIRED, ARCHIVED
- Client name matched against existing clients

**Post-import:** Quotations created with `isComputed: false` (historical snapshots, not recalculated).

### 3.3 Suppliers

**CSV template:**
```
Name*, Contact Name, Email, Phone, Address Line 1, City, Postcode, VAT Number, Website, Notes
Screwfix, Trade Counter, orders@screwfix.com, 08001234567, Unit 5 trading estate, Bristol, BS1 1AA, GB123456789, screwfix.com, Main materials supplier
Travis Perkins, Counter,, 08009876543, depot road, Bristol, BS2 2BB,, travisperkins.co.uk,
```

**Validation rules:**
- Name is required
- Email deduplication (skip existing)
- VAT number format validation (optional)

**Post-import:** Simple bulk create. No nested relations.

### 3.4 Mileage Logs

**CSV template:**
```
Date*, From*, To*, Purpose*, Distance (miles)*, Vehicle Type, Rate per Mile (£), Notes
15/01/2026, BS1 1AA, BS2 2BB, Client visit - Acme Roofing, 12.5, car, 0.45, Site survey
20/01/2026, BS2 2BB, BS1 1AA, Return from Smith Construction, 12.5, car, 0.45,
```

**Validation rules:**
- Date, from, to, purpose, distance required
- Vehicle type must be: car, motorcycle, bicycle
- Rate per mile defaults to HMRC rates if not provided (45p car, 25p motorcycle, 20p bicycle)
- Amount auto-calculated if not provided

**Post-import:** Bulk create with computed amounts.

### 3.5 Expenses (Refactored)

**Current state:** Client-side parsing, row-by-row API calls, no dedup, no server validation.

**Refactored to:**
- Server-side parsing via shared engine
- Bulk create via single API call
- Deduplication against existing expenses
- Proper error handling with partial imports

**CSV template (existing, unchanged):**
```
Date*, Description*, Amount (£)*, HMRC Category
15/01/2026, Screwfix materials, 245.50, Materials
20/01/2026, Fuel, 65.00, Travel costs
```

---

## 4. Phase 3: Supporting Data Imports

### 4.1 Purchase Orders

**CSV template:**
```
PO Number*, Supplier Name*, Status, Order Date, Required Date, Total (£), Notes
PO-0001, Screwfix, Received, 10/01/2026, 15/01/2026, 1250.00, Roofing materials
```

**Validation:** Supplier name matched against existing suppliers (create placeholder if not found).

### 4.2 Assets

**CSV template:**
```
Name*, Description, Purchase Date, Cost (£)*, Depreciation Method, Useful Life (months), Status
Makita Drill, Cordless drill kit, 01/03/2025, 350.00, STRAIGHT_LINE, 60, ACTIVE
Ford Transit, 2020 plate, 15/06/2020, 28000.00, STRAIGHT_LINE, 84, ACTIVE
```

### 4.3 Certificates

**CSV template:**
```
Certificate Type*, Certificate Number*, Inspection Date*, Valid Until, Property Address, Client Name, Engineer Name, Status
CP12, GAS-2026-001, 15/01/2026, 15/01/2027, 123 Main St, Acme Roofing, John Smith, COMPLETED
EICR, EICR-2026-001, 20/01/2026, 20/02/2029, 456 Oak Ave, Smith Construction, Jane Doe, COMPLETED
```

### 4.4 Calendar Events

**CSV template:**
```
Title*, Date*, End Date, Start Time, Duration (minutes), Location, Status, Notes
Site survey - Acme, 15/01/2026,, 09:00, 120, 123 Main St, COMPLETED, Roof inspection
Quote follow-up - Smith, 20/01/2026,, 14:00, 60, Phone call, SCHEDULED,
```

---

## 5. Phase 4: Competitor Connectors

### 5.1 Import from Xero

**Page design:**
```
┌─────────────────────────────────────────────────┐
│  Import from Xero                                │
│                                                  │
│  Connect your Xero account to import:            │
│  • Customers & Suppliers                         │
│  • Invoices & Bills (with line items)            │
│  • Credit Notes                                  │
│  • Quotes / Estimates                            │
│  • Bank Transactions                             │
│                                                  │
│  ┌─────────────────────────────────┐             │
│  │  🔗 Connect to Xero             │             │
│  │  (OAuth redirect)               │             │
│  └─────────────────────────────────┘             │
│                                                  │
│  What gets imported:                             │
│  ✓ All contacts (customers + suppliers)          │
│  ✓ All invoices with line items and payments     │
│  ✓ All bills (purchase invoices)                 │
│  ✓ All credit notes                              │
│  ✓ All quotes/estimates                          │
│  ✗ Bank reconciliation rules (not transferable)  │
│  ✗ Custom report templates (not transferable)    │
│                                                  │
│  ⚠️  Historical data older than 2 years will be  │
│  compressed to opening balances.                 │
└─────────────────────────────────────────────────┘
```

**OAuth flow:**
1. User clicks "Connect to Xero"
2. Redirected to `https://login.xero.com/identity/connect/authorize`
3. User approves access
4. Callback receives auth code → exchanges for tokens
5. Tokens stored encrypted in DB (`OAuthConnection` table)
6. Import begins: fetch contacts → invoices → bills → payments → credit notes → quotes
7. Data mapping:
   - Xero Contact → Client (or Supplier if `IsSupplier`)
   - Xero Invoice (ACCREC) → Invoice
   - Xero Invoice (ACCPAY) → tracked as supplier bill
   - Xero Payment → InvoicePayment
   - Xero CreditNote → Invoice (type: CREDIT_NOTE)
   - Xero Quote → Quotation

**Rate limits:** 60 req/min, 5,000/day. Implement pagination with `If-Modified-Since` for incremental sync.

**npm package:** `xero-node` (official, TypeScript, 145k weekly downloads)

### 5.2 Import from QuickBooks

**Same pattern as Xero but:**
- OAuth via Intuit (`appcenter.intuit.com/connect/oauth2`)
- Uses `node-quickbooks` community SDK
- QBO API is US-centric — CIS data not available via API
- Amounts are decimal (not pence) — need conversion
- `realmId` required for every API call

**What gets imported:**
- Customers → Clients
- Vendors → Suppliers
- Invoices → Invoice
- Bills → tracked as supplier bill
- Payments → InvoicePayment
- Credit Memos → Invoice (type: CREDIT_NOTE)
- Estimates → Quotation

**npm package:** `node-quickbooks` (community, TypeScript partial, 60k weekly downloads)

### 5.3 Import from FreeAgent

**Same pattern but:**
- No official Node SDK — build REST client from scratch
- API is purpose-built for UK sole traders (best UK data)
- CIS, VAT, Self Assessment all first-class API citizens
- Amounts are decimal strings in pounds (not pence)
- 100-day refresh token lifetime

**What gets imported:**
- Contacts → Clients / Suppliers
- Invoices → Invoice (with line items)
- Bills → tracked as supplier bill
- Credit Notes → Invoice (type: CREDIT_NOTE)
- Estimates → Quotation
- Expenses → Expense
- Projects → Job (if applicable)

### 5.4 OAuth Infrastructure

**New DB table:**
```prisma
model OAuthConnection {
  id              String   @id @default(cuid())
  businessId      String
  provider        String   // "xero" | "quickbooks" | "freeagent"
  providerUserId  String   // Xero tenant ID, QBO realmId, FA user URL
  accessToken     String   // encrypted
  refreshToken    String   // encrypted
  expiresAt       DateTime
  scope           String?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  
  @@unique([businessId, provider])
}
```

**New env vars:**
```
XERO_CLIENT_ID=
XERO_CLIENT_SECRET=
XERO_REDIRECT_URI=

QUICKBOOKS_CLIENT_ID=
QUICKBOOKS_CLIENT_SECRET=
QUICKBOOKS_REDIRECT_URI=
QUICKBOOKS_ENVIRONMENT=  # "production" | "sandbox"

FREEAGENT_CLIENT_ID=
FREEAGENT_CLIENT_SECRET=
FREEAGENT_REDIRECT_URI=
```

### 5.5 Comparison Matrix

| Feature | Xero | QuickBooks | FreeAgent |
|---------|------|------------|-----------|
| **Official SDK** | `xero-node` (official) | `node-quickbooks` (community) | None (build REST client) |
| **TypeScript** | Yes (auto-gen) | Partial (.d.ts) | N/A |
| **CIS Data** | Yes (API) | No (UI only) | Yes (API) |
| **VAT Data** | Via reports | Via reports | Dedicated endpoint |
| **Amounts** | Decimal | Decimal | Decimal strings |
| **Rate Limits** | 60/min, 5k/day | 500/min, 5k/hr | 120/min, 3.6k/hr |
| **Token Life** | 30min access, 60d refresh | 1hr access, 5yr refresh | 2hr access, 100d refresh |
| **UK Focus** | Good | Weak | Excellent |
| **Effort** | 2-3 weeks | 3-4 weeks | 3-4 weeks |

**Recommendation:** Start with Xero (best SDK, good UK coverage), add FreeAgent (best UK data), deprioritize QBO unless customer demand.

---

## 6. Phase 5: UX Polish & Edge Cases

### 6.1 Import Progress for Large Files

For imports > 1,000 rows, run as background job:

```
POST /api/import/invoices → 202 { jobId: "abc" }
GET /api/import/status/abc → { status: "processing", processed: 450, total: 2000 }
```

Progress bar with real counts, not indeterminate spinner. Users can leave the screen; notification on completion.

### 6.2 Error Recovery

- Download error rows as CSV with `error` column
- Fix and re-upload just the error rows
- Partial import: valid rows imported, invalid skipped

### 6.3 Deduplication Strategy

| Import Type | Match Key | On Duplicate |
|-------------|-----------|--------------|
| Clients | email (primary), name (secondary) | Skip, or update unmapped fields |
| Invoices | invoiceNumber | Skip, or warn |
| Suppliers | name (exact match) | Skip, or update |
| Mileage | date + from + to + distance | Skip (exact match) |
| Expenses | date + description + amount | Skip (exact match) |
| Quotes | quoteNumber | Skip, or warn |
| Assets | name + purchaseDate | Skip |
| Certificates | certificateNumber | Skip |
| Calendar | title + date | Skip |
| POs | poNumber | Skip |

### 6.4 Post-Onboarding Migration Prompt

After onboarding, if user has no data, show a banner:

```
"Migrating from another system? Import your clients, invoices, and more →"
```

### 6.5 Touch Targets

All import UI buttons must meet the 44px minimum touch target (WCAG 2.5.5):
- File upload button: `min-h-11 min-w-11`
- Template download button: `min-h-11 min-w-11`
- Import/confirm button: `size="md"` (Button component)

---

## 7. Implementation Order

| Phase | What | Effort | Priority |
|-------|------|--------|----------|
| **1** | Import engine + hub page | 2-3 weeks | Must-have |
| **2a** | Invoice import (minimal + full) | 1-2 weeks | Must-have |
| **2b** | Supplier import | 2-3 days | Must-have |
| **2c** | Mileage import | 2-3 days | Must-have |
| **2d** | Expense import refactor | 2-3 days | Should-have |
| **2e** | Quote import | 3-5 days | Should-have |
| **3** | PO, Asset, Certificate, Calendar | 1-2 weeks | Nice-to-have |
| **4a** | Xero connector | 2-3 weeks | Competitive moat |
| **4b** | FreeAgent connector | 3-4 weeks | UK-focused value |
| **4c** | QuickBooks connector | 3-4 weeks | Lower priority (US-centric) |
| **5** | Progress, error recovery, dedup | 1 week | Polish |

**Estimated total:** 13-19 weeks

---

## 8. Data Model Reference

### Invoice — Required Fields for Import

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `invoiceNumber` | String | Yes | Unique per business |
| `title` | String | Yes | Job/Invoice description |
| `clientId` | String? | No | Matched by name during import |
| `status` | InvoiceStatus | Yes | DRAFT/SENT/PARTIAL/PAID/OVERDUE/VOID/ISSUED |
| `issuedAt` | DateTime? | No | Supply date |
| `dueAt` | DateTime? | No | Payment due date |
| `paidAt` | DateTime? | No | Payment received date |
| `vatRateBp` | Int | Yes | Default 2000 (20%) |
| `isCisReverseCharge` | Boolean | Yes | Default false |
| `paymentTerms` | String | Yes | Default "Payment due within 30 days" |
| `paymentDueDays` | Int | Yes | Default 30 |

**Computed fields (skip on import, recalculate):** `netSubtotalPence`, `vatAmountPence`, `grandTotalPence`

**Nested relations worth importing:**
- `InvoiceLineItem[]` — description, quantity, unit cost, VAT rate
- `InvoicePayment[]` — amount, date, method

### Quotation — Required Fields for Import

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `quoteNumber` | String | Yes | Unique per business |
| `title` | String | Yes | Job description |
| `clientId` | String? | No | Matched by name during import |
| `status` | QuoteStatus | Yes | DRAFT/SENT/ACCEPTED/REJECTED/EXPIRED/ARCHIVED |
| `vatRateBp` | Int | Yes | Default 2000 (20%) |

**Computed fields (14 subtotal/total `*Pence` fields):** Skip on import, set `isComputed: false`

### Supplier — Required Fields for Import

| Field | Type | Required |
|-------|------|----------|
| `name` | String | Yes |

All other fields optional (contactName, email, phone, address*, city, county, postcode, website, vatNumber, notes).

### MileageLog — Required Fields for Import

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `date` | DateTime | Yes | Journey date |
| `fromAddress` | String | Yes | |
| `toAddress` | String | Yes | |
| `purpose` | String | Yes | e.g., "Client visit" |
| `distanceMiles` | Float | Yes | |
| `ratePerMilePence` | Int | Yes | Default HMRC rate |
| `amountPence` | BigInt | Yes | Auto-computed if not provided |
| `vehicleType` | String | Yes | "car" / "motorcycle" / "bicycle" |

### Asset — Required Fields for Import

| Field | Type | Required |
|-------|------|----------|
| `name` | String | Yes |
| `purchaseCostPence` | BigInt | Yes |

### Certificate — Required Fields for Import

| Field | Type | Required |
|-------|------|----------|
| `certificateType` | CertificateType | Yes |
| `certificateNumber` | String | Yes |
| `inspectionDate` | DateTime | Yes |

### CalendarEvent — Required Fields for Import

| Field | Type | Required |
|-------|------|----------|
| `title` | String | Yes |
| `date` | DateTime | Yes |

### PurchaseOrder — Required Fields for Import

| Field | Type | Required |
|-------|------|----------|
| `poNumber` | String | Yes |

---

## 9. CSV Template Specifications

### Invoice Template (Minimal)

```
Client Name*, Invoice Number*, Issue Date*, Due Date*, Total (£)*, Status*, Amount Paid (£)
Acme Roofing, INV-0001, 15/01/2026, 14/02/2026, 1250.00, Paid, 1250.00
Smith Construction, INV-0002, 20/01/2026, 19/02/2026, 3500.00, Unpaid, 0.00
Johnson Builders, INV-0003, 01/02/2026, 03/03/2026, 750.00, Overdue, 0.00
```

### Invoice Template (Full)

```
Client Name*, Invoice Number*, Issue Date*, Due Date*, Status*, Line Description*, Qty*, Unit Cost (£)*, VAT Rate (%), Amount Paid (£)
Acme Roofing, INV-0001, 15/01/2026, 14/02/2026, Paid, Roof repair, 1, 800.00, 20, 1250.00
Acme Roofing, INV-0001, 15/01/2026, 14/02/2026, Paid, Materials - tiles and battens, 1, 250.00, 20, 1250.00
Smith Construction, INV-0002, 20/01/2026, 19/02/2026, Unpaid, Bathroom refit - labour, 3, 900.00, 20, 0.00
Smith Construction, INV-0002, 20/01/2026, 19/02/2026, Unpaid, Sanitary ware, 1, 800.00, 20, 0.00
```

### Quotation Template

```
Client Name*, Quote Number*, Title*, Status*, Issue Date*, Total (£), Accepted Date, Rejected Date, Notes
Acme Roofing, QT-0001, Kitchen extension, Accepted, 01/12/2025, 15000.00, 15/12/2025,,
Smith Construction, QT-0002, Bathroom refit, Rejected, 10/01/2026, 8500.00,, 20/01/2026, Too expensive
Johnson Builders, QT-0003, Loft conversion, Sent, 01/02/2026, 22000.00,,,
```

### Supplier Template

```
Name*, Contact Name, Email, Phone, Address Line 1, City, Postcode, VAT Number, Website, Notes
Screwfix, Trade Counter, orders@screwfix.com, 08001234567, Unit 5 trading estate, Bristol, BS1 1AA, GB123456789, screwfix.com, Main materials supplier
Travis Perkins, Counter,, 08009876543, depot road, Bristol, BS2 2BB,, travisperkins.co.uk,
Local Electrician Supplies, Dave, dave@les.com, 01171234567, 10 High Street, Bristol, BS3 4AB,,, Wholesaler
```

### Mileage Template

```
Date*, From*, To*, Purpose*, Distance (miles)*, Vehicle Type, Rate per Mile (£), Notes
15/01/2026, BS1 1AA, BS2 2BB, Client visit - Acme Roofing, 12.5, car, 0.45, Site survey
20/01/2026, BS2 2BB, BS1 1AA, Return from Smith Construction, 12.5, car, 0.45,
01/02/2026, Home, Screwfix depot, Materials collection, 8.0, car, 0.45, For QT-0003
```

### Expense Template

```
Date*, Description*, Amount (£)*, HMRC Category
15/01/2026, Screwfix materials - roof tiles, 245.50, Materials
20/01/2026, Fuel - client visit, 65.00, Travel costs
01/02/2026, Phone bill - January, 45.00, Telephone
15/02/2026, Software subscription - monthly, 29.99, Software
```

### Asset Template

```
Name*, Description, Purchase Date, Cost (£)*, Depreciation Method, Useful Life (months), Status
Makita DHP484Z, Cordless combi drill, 01/03/2025, 350.00, STRAIGHT_LINE, 60, ACTIVE
Ford Transit Custom, 2020 plate van, 15/06/2020, 28000.00, STRAIGHT_LINE, 84, ACTIVE
 scaffolding set, 10m alloy scaffold, 01/01/2024, 2500.00, STRAIGHT_LINE, 60, ACTIVE
```

### Certificate Template

```
Certificate Type*, Certificate Number*, Inspection Date*, Valid Until, Property Address, Client Name, Engineer Name, Status
CP12, GAS-2026-001, 15/01/2026, 15/01/2027, 123 Main St, Acme Roofing, John Smith, COMPLETED
EICR, EICR-2026-001, 20/01/2026, 20/02/2029, 456 Oak Ave, Smith Construction, Jane Doe, COMPLETED
PAT, PAT-2026-001, 01/02/2026, 01/02/2027, Office, Internal, John Smith, COMPLETED
```

### Calendar Template

```
Title*, Date*, End Date, Start Time, Duration (minutes), Location, Status, Notes
Site survey - Acme, 15/01/2026,, 09:00, 120, 123 Main St, COMPLETED, Roof inspection
Quote follow-up - Smith, 20/01/2026,, 14:00, 60, Phone call, SCHEDULED,
Material delivery - Johnson, 01/02/2026,, 10:00, 30, 78 Pine Rd, SCHEDULED, Loft conversion materials
```

### Purchase Order Template

```
PO Number*, Supplier Name*, Status, Order Date, Required Date, Total (£), Notes
PO-0001, Screwfix, Received, 10/01/2026, 15/01/2026, 1250.00, Roofing materials for QT-0001
PO-0002, Travis Perkins, Sent, 15/01/2026, 20/01/2026, 3500.00, Bathroom materials for QT-0002
```

---

## Appendix: Competitive Landscape

### How Competitors Handle Import

| Platform | CSV Import | Competitor Importers | Migration Support |
|----------|-----------|---------------------|-------------------|
| **Tradify** | Customers, Sites, Suppliers, Jobs, Bills, Price Books | Xero, QuickBooks, MYOB, Sage | Free 1-on-1 training |
| **Jobber** | Clients, Jobs, Properties, Products | QuickBooks Desktop/Online | Multi-phase onboarding (50+ steps) |
| **Fergus** | Customers, Sites, Jobs, Price Books | **Tradify**, ServiceM8, Xero, MYOB | Support team assists |
| **ServiceM8** | Clients, Materials, Assets | **Tradify** (job history) | ~30 min setup wizard |
| **Xero** | Contacts, Invoices, Bills, Bank, COA, Products, Assets | Jet Convert (free), MoveMybooks (free) | Yes — 3 migration options |
| **QuickBooks** | Customers, Vendors, Invoices, Bills, Bank, Products | Odyssey (free 1yr), MoveMybooks (free) | Yes — Settings > Import Data |
| **FreeAgent** | Contacts, Bank, Expenses, Mileage | None built-in | No wizard — manual guide |

### UX Best Practices (HubSpot, Notion, Airtable, Xero)

1. **Offer multiple entry paths** — CSV upload with template, paste, and direct connectors
2. **Parse and preview before committing** — show row count, columns, sample data
3. **Auto-map columns aggressively** — fuzzy match headers, show proposals side-by-side
4. **Validate row-by-row before commit** — specific errors (row, column, what's wrong)
5. **Support partial imports** — import valid rows, skip invalid, downloadable error log
6. **Handle dedup as first-class** — name match key, preview consequences, offer skip/update/create
7. **Run large imports asynchronously** — background job with real progress
8. **Provide an undo path** — tag import batches, offer rollback
