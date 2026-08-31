# Quotation Master — Gap Analysis Roadmap

## Background

Competitor analysis of UK trade accounting software (FreeAgent, QuickBooks UK, Xero UK, Bokuno, TradesInvo) identified feature gaps in Quotation Master. This roadmap prioritises features that UK trade businesses actually need.

## Key Decisions

| Area | Decision | Rationale |
|------|----------|-----------|
| CIS | Simplified only | 90% of users are subcontractors, not contractors |
| Bank Feeds | CSV import | 80% of benefit, 20% of effort |
| VAT | Computation only | Accountant handles submission |
| Multi-Currency | Not included | UK-only app, not relevant |
| Bank match → payment | Auto-create InvoicePayment | Matches FreeAgent/Xero/QuickBooks — core reconciliation workflow |
| Dashboard unmatched card | Show only when count > 0 | Reduces clutter; matches competitor pattern (MileageYtdCard) |
| AI auto-match | Deferred | Rule-based matching first (amount + date + reference); AI later as enhancement |

---

## Implementation Phases

### Phase 3: Quick Wins — Automated Reminders + Mileage (Weeks 1–3)

**Goal:** Reduce chasing time, capture HMRC mileage allowance

#### 3.1 Automated Payment Reminders (5–7 days)

**Database changes:**
- Add `ReminderSchedule` table (id, businessId, invoiceId, status, nextSendAt, intervalDays, maxReminders, sentCount)
- Add `reminderConfigJson` to `BusinessSettings` (default intervals: 7, 14, 21 days; max 3 reminders; email templates)
- Add `reminderOptOut` field to `Client` (PECR compliance)

**Server logic (`src/server/reminders.ts`):**
- `scheduleReminders(invoiceId)` — creates reminder schedule when invoice is sent
- `cancelReminders(invoiceId)` — cancels on payment
- `sweepReminders()` — lazy sweep, finds overdue invoices with active schedules, sends chaser emails
- `getReminderStatus(invoiceId)` — returns upcoming/sent reminders
- Hook into `sweepOverdue()` to auto-schedule reminders when invoice becomes overdue

**API routes:**
- `GET /api/invoices/[id]/reminders` — list reminder history
- `POST /api/invoices/[id]/reminders` — manually trigger a chaser
- `DELETE /api/invoices/[id]/reminders/[reminderId]` — cancel specific reminder
- `PATCH /api/settings/reminder-config` — update default reminder intervals

**UI components:**
- `ReminderBadge` on invoice cards (shows next send date)
- `ReminderHistory` panel in invoice detail
- Settings page: "Payment Reminders" tab with interval config
- Dashboard: "Upcoming Reminders" card

**Integration points:**
- Hook into `sendInvoiceEmail()` — check PECR opt-out before automated send
- Hook into `InvoicePayment` creation — auto-cancel reminders
- Hook into existing `sweepOverdue()` — auto-schedule on status change

#### 3.2 Mileage Tracking (3–4 days)

**Database changes:**
- Add `MileageLog` table (id, businessId, date, fromAddress, toAddress, purpose, distanceMiles, ratePerMilePence, amountPence, vehicleType, notes, createdAt, updatedAt)
- Add `mileageRateConfig` to `BusinessSettings` (default: 45p first 10k, 25p after)

**Server logic (`src/server/mileage.ts`):**
- `createMileageLog(businessId, data)` — creates log entry, auto-calculates amount using HMRC rates
- `updateMileageLog(id, businessId, data)` — updates entry
- `deleteMileageLog(id, businessId)` — soft delete
- `listMileageLogs(businessId, filters)` — list with date/category filters
- `getMileageSummary(businessId, year)` — annual summary with HMRC rate tiers
- `exportMileageCsv(businessId, year)` — CSV export for accountant
- `getMileageYtd(businessId)` — year-to-date totals

**API routes:**
- `GET /api/mileage` — list with filters
- `POST /api/mileage` — create entry
- `PATCH /api/mileage/[id]` — update entry
- `DELETE /api/mileage/[id]` — delete entry
- `GET /api/mileage/summary` — annual summary
- `GET /api/mileage/export` — CSV export

**UI components:**
- `MileagePage` — list with add/edit/delete
- `MileageForm` — date, from/to, purpose, distance, vehicle type
- `MileageSummary` — annual view with HMRC rate tiers
- `MileageExport` — CSV download for accountant
- Dashboard: "Mileage This Year" card with total claimable

**Integration with HMRC export:**
- Mileage logs feed into quarterly aggregation (as business expense category)
- Add `MILEAGE` to HMRC expense category mapping

---

### Phase 7: Multi-User & Permissions (Weeks 4–6)

**Goal:** Role-based access control for growing teams

**Database changes:**
- Add `UserRole` enum: OWNER, MANAGER, VIEWER
- Add `UserInvite` table (id, businessId, email, role, token, expiresAt, acceptedAt)
- Add `role` field to `User` model
- Add `businessId` to `User` model (current user-business link)

**Server logic (`src/server/rbac.ts`):**
- `requireRole(user, businessId, requiredRole)` — permission check
- `inviteUser(businessId, email, role)` — send invitation
- `acceptInvite(token)` — accept invitation
- `removeUser(businessId, userId)` — revoke access
- `listUsers(businessId)` — list with roles

**API routes:**
- `GET /api/users` — list users
- `POST /api/users/invite` — send invitation
- `POST /api/users/accept/[token]` — accept invitation
- `DELETE /api/users/[userId]` — remove user
- `PATCH /api/users/[userId]/role` — change role

**UI components:**
- `UsersPage` — list users with roles
- `InviteUserForm` — send invitation
- `RoleSelector` — dropdown for role assignment
- Settings: "Team" tab

**Permission matrix:**

| Action | OWNER | MANAGER | VIEWER |
|--------|-------|---------|--------|
| View quotes/invoices | ✅ | ✅ | ✅ |
| Create/edit quotes | ✅ | ✅ | ❌ |
| Create/edit invoices | ✅ | ✅ | ❌ |
| Record payments | ✅ | ✅ | ❌ |
| Manage expenses | ✅ | ✅ | ❌ |
| Manage settings | ✅ | ❌ | ❌ |
| Manage users | ✅ | ❌ | ❌ |

---

### Phase 4: Job Costing + Quote-to-Job Workflow (Weeks 7–10)

**Goal:** Track profitability per job, streamline quote → job → invoice flow

#### 4.1 Job Costing (5–7 days)

**Database changes:**
- Add `JobCosting` table (id, businessId, quotationId, invoiceId?, status, startedAt, completedAt)
- Add `JobCostEntry` table (id, jobId, type: LABOUR/MATERIAL/EQUIPMENT/SUBCONTRACTOR/TRAVEL/DISPOSAL/OTHER, description, amountPence, date, category, notes)

**Server logic (`src/server/job-costing.ts`):**
- `createJobCosting(businessId, quotationId)` — creates job record from accepted quote
- `addCostEntry(jobId, data)` — adds cost entry
- `removeCostEntry(entryId)` — removes entry
- `getJobProfitability(jobId)` — calculates: Invoice Total - All Costs = Profit, Profit Margin %
- `listJobs(businessId, filters)` — list with profitability summary
- `getJobSummary(businessId)` — portfolio view: total revenue, total costs, avg margin

**API routes:**
- `GET /api/jobs` — list jobs with profitability
- `POST /api/jobs` — create from quote
- `GET /api/jobs/[id]` — get job details + costs
- `POST /api/jobs/[id]/costs` — add cost entry
- `DELETE /api/jobs/[id]/costs/[costId]` — remove cost entry
- `GET /api/jobs/[id]/profitability` — calculate profitability

**UI components:**
- `JobsPage` — list with revenue/cost/profit columns
- `JobDetail` — cost breakdown, profitability chart
- `CostEntryForm` — add labour/material/etc. costs
- `ProfitabilityChart` — visual breakdown of costs vs revenue
- Dashboard: "Job Profitability" card with avg margin

#### 4.2 Quote-to-Job Workflow (3–4 days)

**Database changes:**
- Add `jobId` field to `Quotation` and `Invoice` (links to `JobCosting`)
- Add `JobStatus` enum: PLANNING/IN_PROGRESS/COMPLETED/INVOICED

**Server logic:**
- `acceptQuoteToJob(quotationId)` — auto-creates `JobCosting` from accepted quote, copies line items as initial cost entries
- `convertJobToInvoice(jobId, data)` — creates invoice from job costs + profit margin
- `updateJobStatus(jobId, status)` — status transitions

**API routes:**
- `POST /api/quotations/[id]/accept-to-job` — accept quote and create job
- `POST /api/jobs/[id]/create-invoice` — convert job to invoice

**UI components:**
- `AcceptToJobButton` on accepted quotation detail
- `CreateInvoiceFromJobButton` on job detail
- `JobStatusBadge` on quotation/invoice cards

---

### Phase 5: Simplified CIS + VAT Computation (Weeks 11–13)

**Goal:** Track CIS deductions, compute VAT liability

#### 5.1 Simplified CIS (1–2 weeks)

**Database changes:**
- Add `CisDeduction` table (id, invoiceId, amountPence, rate, deductionDate, recordedAt)
- Extend `Invoice` with `cisDeductionRate` (default 20%)
- Add `CisSummary` view (computed from deductions)

**Server logic (`src/server/cis.ts`):**
- `recordCisDeduction(invoiceId, amount, rate)` — record deduction on invoice
- `getCisDeductions(businessId, year)` — list deductions suffered
- `getCisSummary(businessId, year)` — total deductions for self-assessment offset
- `exportCisCsv(businessId, year)` — CSV for accountant

**API routes:**
- `POST /api/invoices/[id]/cis-deduction` — record deduction
- `GET /api/cis/deductions` — list deductions
- `GET /api/cis/summary` — annual summary
- `GET /api/cis/export` — CSV export

**UI components:**
- `CisDeductionForm` on invoice detail — record deduction
- `CisSummaryPage` — annual deductions total
- `CisExport` — CSV download for accountant

#### 5.2 VAT Computation (1–2 weeks)

**Database changes:**
- Add `VatComputation` table (id, businessId, periodStart, periodEnd, totalSalesPence, totalPurchasesPence, vatDuePence, computedAt)
- Add `VatTransaction` table (id, invoiceId, type: SALES/PURCHASES, amountPence, vatAmountPence, vatRateBp, date)

**Server logic (`src/server/vat.ts`):**
- `computeVat(businessId, periodStart, periodEnd)` — aggregate sales/purchases by VAT rate
- `getVatComputation(businessId, periodStart, periodEnd)` — get computation details
- `getVatHistory(businessId)` — list past computations
- `exportVatCsv(businessId, periodStart, periodEnd)` — CSV for accountant

**API routes:**
- `POST /api/vat/compute` — compute VAT for period
- `GET /api/vat/computations` — list computations
- `GET /api/vat/computations/[id]` — get computation details
- `GET /api/vat/export` — CSV export

**UI components:**
- `VatComputationPage` — compute VAT for period
- `VatSummary` — breakdown by VAT rate
- `VatHistory` — list of past computations
- Dashboard: "VAT Liability" card

---

### Phase 6: Data Capture & Automation (Weeks 14–16)

**Goal:** Reduce manual entry, enable auto-categorisation

#### 6.1 Receipt Capture/OCR (3–4 days)

**Database changes:**
- Add `Receipt` table (id, businessId, expenseId?, imagePath, originalFilename, mimeType, sizeBytes, ocrStatus: PENDING/COMPLETE/FAILED, ocrResultJson, createdAt)
- Extend `BusinessExpense` with `receiptId`

**Server logic (`src/server/receipts.ts`):**
- `uploadReceipt(businessId, file)` — store receipt, queue for OCR
- `processOcr(receiptId)` — extract text (AI vision or third-party)
- `matchReceiptToExpense(receiptId, expenseId)` — link receipt to expense
- `listReceipts(businessId, filters)` — list with OCR status

**API routes:**
- `POST /api/receipts` — upload receipt
- `GET /api/receipts` — list receipts
- `GET /api/receipts/[id]` — get receipt details
- `POST /api/receipts/[id]/process` — trigger OCR
- `POST /api/receipts/[id]/match` — match to expense

**UI components:**
- `ReceiptUpload` — drag-drop or camera capture
- `ReceiptList` — list with OCR status
- `ReceiptMatcher` — match extracted data to expenses
- Integration with `ExpensesPage` — attach receipt to expense

#### 6.2 CSV Bank Import (3–4 days)

**Research decisions (FreeAgent/Xero/QuickBooks):**
- Matching a bank transaction to an invoice **auto-creates an InvoicePayment** and marks invoice as paid — this is the core reconciliation loop in all three competitors
- Dashboard card **only shows when unmatched > 0** (returns null when 0) — reduces clutter
- **Rule-based matching only** (amount + date + optional reference); AI auto-match deferred to future phase

**Database changes:**
- Add `BankImport` table (id, businessId, filename, originalFilename, importedAt, transactionCount, matchedCount, createdAt)
- Add `BankTransaction` table (id, bankImportId, businessId, date, description, amountPence, reference, status: UNMATCHED/MATCHED/IGNORED, matchedExpenseId?, matchedInvoiceId?, matchedAt?, createdAt)
- Add `bankTransactions` relation to `Invoice` and `BusinessExpense`

**Server logic (`src/server/bank-import.ts`):**
- `importCsv(businessId, file)` — parse CSV, create BankImport + BankTransaction records
- `listImports(businessId)` — list past imports
- `listTransactions(businessId, filters)` — list with status filters
- `matchTransactionToExpense(transactionId, expenseId)` — link to expense
- `matchTransactionToInvoice(transactionId, invoiceId)` — link to invoice + auto-create InvoicePayment + update invoice status
- `unmatchTransaction(transactionId)` — remove match, delete InvoicePayment if invoice match
- `getUnmatchedCount(businessId)` — for dashboard card

**CSV parser (`src/lib/csv-bank.ts`):**
- Flexible UK bank header detection (Date, Description, Amount, Debit, Credit, Reference, Transaction Date, Value Date, etc.)
- Handles single-amount (positive/negative) and dual-column (Debit/Credit) formats
- Date parsing: DD/MM/YYYY, YYYY-MM-DD, DD Mon YYYY
- Amount parsing: handles £, commas, parentheses for negatives

**API routes:**
- `POST /api/bank-imports` — upload CSV (multipart)
- `GET /api/bank-imports` — list imports
- `GET /api/bank-imports/[id]` — get import details + transactions
- `GET /api/bank-transactions` — list transactions
- `POST /api/bank-transactions/[id]/match` — match to invoice or expense
- `POST /api/bank-transactions/[id]/unmatch` — remove match

**UI components:**
- `BankImportPage` — upload wizard (file → preview → import), transaction list with status badges, match modal
- Match modal: click transaction → shows potential matches (expenses by amount, invoices by amount)
- Bulk match: select multiple → match all by amount
- Mobile: single-column table, slide-up match modal, 44px touch targets
- Dashboard: `UnmatchedTransactionsCard` — returns null when count = 0, shows count + "Review" button when > 0

#### 6.3 Self Assessment Support (3–4 days)

**Database changes:**
- Add `SelfAssessment` table (id, businessId, taxYear, status: DRAFT/SUBMITTED, totalIncomePence, totalExpensesPence, totalTaxPence, computedAt)

**Server logic (`src/server/self-assessment.ts`):**
- `computeSelfAssessment(businessId, taxYear)` — aggregate income/expenses from invoices/expenses/mileage/CIS
- `getSelfAssessment(businessId, taxYear)` — get assessment details
- `exportSelfAssessment(businessId, taxYear)` — CSV/PDF export for accountant

**API routes:**
- `GET /api/self-assessment/[taxYear]` — get assessment
- `POST /api/self-assessment/[taxYear]/compute` — recompute
- `GET /api/self-assessment/[taxYear]/export` — export

**UI components:**
- `SelfAssessmentPage` — overview of tax year
- `SelfAssessmentSummary` — income/expenses/tax breakdown
- `SelfAssessmentExport` — download for accountant
- Dashboard: "Tax Year Summary" card

---

## Timeline Summary

```
Weeks 1–3:   Phase 3 — Automated Reminders + Mileage
Weeks 4–6:   Phase 7 — Multi-User & Permissions
Weeks 7–10:  Phase 4 — Job Costing + Quote-to-Job
Weeks 11–13: Phase 5 — Simplified CIS + VAT Computation
Weeks 14–16: Phase 6 — Receipt Capture + CSV Import + Self Assessment
```

**Total: ~16 weeks (4 months)**

---

## Future Enhancements (Not Included)

| Feature | Rationale |
|---------|-----------|
| Bank Feeds (real-time) | CSV import covers 80% of benefit |
| Full CIS (contractor management) | 90% of users are subcontractors |
| VAT Submission (HMRC API) | Accountant handles submission |
| Multi-Currency | UK-only app, not relevant |
| Production MTD Submission | Blocked until HMRC opens 2027/28 credentials |

---

*Last updated: August 2026*
