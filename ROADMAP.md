# QuotetoTax — Development Roadmap

## Current Status (August 2026)

**Version:** 1.0.0  
**Tests:** 435 passing across 49 files  
**Features:** Full quotation/invoice lifecycle, client management, PDF generation, AI offline mode, share links, credit notes, recurring invoices, payment references

---

## Phase 1: Payment Reference & Bank Details (COMPLETE)

- [x] Payment reference numbering (`PAY-{SEQ:5}-{YYYY}`)
- [x] Bank details in Business model
- [x] Payment recording API with audit trail
- [x] PaymentsPanel UI component
- [x] PDF generation with payment references
- [x] Credit note support
- [x] Recurring invoices
- [x] Share page improvements

**Committed:** `971a71c`, `7a5438e`

---

## Phase 2: HMRC MTD Bridging Integration (COMPLETE)

**Goal:** Calculate quarterly income/expense totals from invoice and expense data, export CSV files compatible with flonancial (free HMRC-recognised MTD software).

**Why bridging?** HMRC closed production credential access for 2026/27 quarterly update products. Bridging allows users to prepare data in Quotation Master and export to flonancial for submission to HMRC.

**flonancial:** Free forever, HMRC-recognised, browser-based (spreadsheet stays on user's device), no credit card required.

### 2.1 Tax Quarter Setup

**Duration:** 2-3 days  
**Status:** Not started

- [ ] Create `TaxQuarter` table (id, businessId, taxYear, quarter, startDate, endDate, deadline, status)
- [ ] Create `HmrcExpenseCategory` table (id, name, code, isDefault)
- [ ] Create `LineItemCategoryMapping` table (id, businessId, lineItemCategoryId, hmrcCategoryId)
- [ ] Seed default HMRC expense categories (16 categories from GOV.UK)
- [ ] Auto-create quarters for current tax year on first access
- [ ] Settings UI: "Tax Quarters" tab with quarter list and status
- [ ] Category mapping interface (map app categories to HMRC categories)

### 2.2 Expense Entry

**Duration:** 2-3 days  
**Status:** Not started

- [ ] Create `BusinessExpense` table (id, businessId, date, description, amountPence, hmrcCategoryId, receiptPath)
- [ ] Expense list page with filters (date, category)
- [ ] Add/edit/delete expense UI
- [ ] Optional receipt upload (GDPR-compliant storage)
- [ ] Bulk import from CSV (date, description, amount, category)
- [ ] API routes: CRUD + import

### 2.3 Quarterly Aggregation Engine

**Duration:** 3-4 days  
**Status:** Not started

- [ ] Create `src/lib/calc/quarterly.ts`
- [ ] Query invoices for quarter (cash basis: `paidAt`, accruals basis: `issuedAt`)
- [ ] Sum line items by mapped HMRC category
- [ ] Add business expenses for the quarter
- [ ] Calculate year-to-date totals (Q2 = Q1 + Q2, Q3 = Q1+Q2+Q3, etc.)
- [ ] Support both cash and accruals accounting methods
- [ ] Add `accountingMethod` field to Business model
- [ ] Unit tests for aggregation logic

### 2.4 Export Engine (flonancial CSV)

**Duration:** 2-3 days  
**Status:** Not started

- [ ] Create `src/lib/export/csv-export.ts`
- [ ] flonancial CSV format (category/amount pairs, HMRC category names)
- [ ] Quarter summary preview before export
- [ ] Download as CSV file
- [ ] API route: `GET /api/export/[quarterId]/flonancial`
- [ ] Generic CSV fallback for other software

### 2.5 Quarterly Dashboard

**Duration:** 2-3 days  
**Status:** Complete

- [x] New page: `/dashboard/tax-quarters`
- [x] Timeline view of quarters (upcoming/active/submitted)
- [x] Current quarter summary with YTD totals
- [x] Export button with format selection
- [x] Preview modal before export
- [x] Download history

### 2.6 Integration Testing

**Duration:** 1-2 days  
**Status:** Complete

- [x] Test quarterly aggregation with sample invoice data
- [x] Test CSV export matches flonancial import format
- [x] Verify HMRC category mapping
- [x] Test both cash and accruals accounting methods
- [x] E2E tests for expense entry and export flow

**Total estimated effort:** 11-16 days

---

## Phase 3: Multi-User & Permissions (FUTURE)

- [ ] Role-based access control (owner, manager, viewer)
- [ ] User invitation system
- [ ] Permission scoping (who can edit quotes, invoices, expenses)
- [ ] Audit trail for user actions

---

## Phase 4: Advanced Features (FUTURE)

- [ ] Bank feed integration (Open Banking)
- [ ] Automatic expense categorisation (AI)
- [ ] Receipt scanning (OCR)
- [x] Mileage tracking
- [ ] VAT return support (MTD VAT)
- [ ] Partnership support (multiple self-employment sources)

---

## Phase 5: Production MTD Submission (FUTURE - 2027/28+)

**Note:** HMRC production credential access for 2026/27 quarterly update products is closed. This phase will open when HMRC accepts new applications for 2027/28.

- [ ] Register on HMRC Developer Hub
- [ ] Implement OAuth2 flow (Government Gateway)
- [ ] Implement fraud prevention headers (Gov-Client-*, Gov-Vendor-*)
- [ ] Submit quarterly updates via Self Employment Business API
- [ ] Check obligations and deadlines
- [ ] Handle submission responses and errors
- [ ] Complete Production Approvals Checklist
- [ ] Apply for production credentials

---

## Technical Debt & Improvements

- [x] Migrate from SQLite to PostgreSQL for production (Neon — dev and prod)
- [ ] Add Redis/KV for rate limiting and session caching
- [x] Implement proper error tracking (Sentry/GlitchTip)
- [ ] Add comprehensive API documentation (OpenAPI/Swagger)
- [ ] Performance optimisation for large invoice datasets
- [ ] Accessibility audit (WCAG 2.2 AA)

---

## Reference Documents

- [HMRC MTD ITSA End-to-End Guide](https://developer.service.hmrc.gov.uk/guides/income-tax-mtd-end-to-end-service-guide/)
- [HMRC Quarterly Update Direction](https://www.gov.uk/government/publications/update-notice-for-making-tax-digital-for-income-tax/making-tax-digital-for-income-tax-update-notice)
- [flonancial](https://www.flonancial.co.uk/) — Free MTD bridging software
- [GOV.UK: Find MTD Compatible Software](https://www.gov.uk/guidance/find-software-that-works-with-making-tax-digital-for-income-tax)
- [HMRC Developer Hub Terms of Use](https://developer.service.hmrc.gov.uk/api-documentation/docs/terms-of-use)

---

*Last updated: August 2026*
