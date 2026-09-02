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
| Customer Portal | Minimal: extend share links | No login needed; fastest path to customer-facing features; builds on existing `/s/[token]` |
| E-signature | Typed name + audit trail | UK Electronic Communications Act 2000 compliant; no third-party signing service cost |
| Online payments | Bank transfer only (for now) | Stripe deferred; shows bank details on share page; Stripe can slot in later |
| Route Optimisation | Google Maps deep links | Free; zero API cost; Google handles optimisation; works on mobile |
| Google Calendar | OAuth2 per-user sync | Same credentials as Google sign-in; Account model already stores tokens |
| Google Sheets | Export to Sheets via API | Same OAuth scope as Calendar; eliminates manual CSV download |
| Asset Management | Full: tools, vehicles, plant | User requirement; depreciation feeds into Self Assessment capital allowances |
| Depreciation | Straight-line method | Simple, HMRC-acceptable, easy to compute and audit |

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

### Phase 8: Quote Acceptance + E-Signature + Customer Portal (Weeks 17–19)

**Goal:** Let customers accept/decline quotes from the existing share links; show bank details for payment. No login required.

**Dependencies:** Existing share link system at `/s/[token]` (`src/server/shares.ts`, `src/app/s/[token]/page.tsx`).

#### 8.1 Quote Acceptance Workflow (5–6 days)

**Database changes:**
```prisma
// Extend ShareLink model
model ShareLink {
  // ... existing fields ...
  // NEW fields:
  acceptedAt      DateTime?
  declinedAt      DateTime?
  declineReason   String?
  acceptedByName  String?     // customer typed name as "signature"
  acceptedByIp    String?
  acceptedByUA    String?
}

// Extend Quotation model — add acceptance tracking
model Quotation {
  // ... existing fields ...
  // NEW fields:
  customerAcceptedAt    DateTime?
  customerDeclinedAt    DateTime?
  customerDeclineReason String?
  acceptanceToken       String?     @unique  // permanent link for acceptance (separate from 30-day share)
}
```

**Server logic (`src/server/shares.ts` — extend):**
- `acceptQuote(token, { name, ipAddress, userAgent })` — validates token, records acceptance with audit trail (IP, browser, timestamp), updates `ShareLink` + `Quotation` status to ACCEPTED
- `declineQuote(token, { name, reason, ipAddress, userAgent })` — records decline with reason
- `getShareLink()` — extend to return `acceptedAt`, `declinedAt`, `declineReason`, `acceptedByName`

**API routes:**
- `POST /api/share/[token]/accept` — body: `{ name: string }` (required — acts as typed e-signature)
- `POST /api/share/[token]/decline` — body: `{ name?: string, reason?: string }`

**UI changes (`src/app/s/[token]/page.tsx`):**
- For QUOTATION type shares: show "Accept Quote" and "Decline" buttons at bottom
- Accept modal: text input for name ("Type your name to accept"), Accept/Cancel buttons
- On accept: call API, show confirmation with acceptance details (name, date, IP logged)
- On decline: optional reason text area, submit
- Show acceptance status badge: "Accepted by {name} on {date}" or "Declined on {date}"
- Accepted quotes show "This quote has been accepted" confirmation

**Email notifications:**
- On accept: send email to business owner ("Quote {QT-XXXXX} accepted by {client name}")
- On decline: send email with decline reason

#### 8.2 E-Signature on Share Links (2–3 days)

**This is part of 8.1** — the typed name acts as the e-signature. The audit trail (IP address, user agent, timestamp, typed name) provides legal evidence under the UK Electronic Communications Act 2000.

**No additional database changes needed** — the fields in 8.1 capture everything.

**UI enhancement:**
- Accept modal shows: "By typing your name below, you accept this quotation and its terms."
- After acceptance: show a "signed" card with name, date/time, IP address, and browser info
- PDF export of accepted quote includes the acceptance footer: "Accepted by {name} on {date} at {time} (IP: {ip})"

#### 8.3 Invoice Share Page — Bank Transfer Details (3–4 days)

**Extend the existing share link page** for INVOICE type shares to prominently show payment details.

**Server logic (`src/server/shares.ts` — extend):**
- `getShareLink()` already returns `outstandingPence` for invoices — use this to show payment section

**UI changes (`src/app/s/[token]/page.tsx`):**
- For INVOICE type shares with `outstandingPence > 0`:
  - "Amount Due" section with prominent display
  - Bank transfer details card: sort code, account number, account name, bank name, payment reference
  - "Please pay by bank transfer using the details above" instruction text
  - Copy-to-clipboard buttons for sort code and account number
- Payment status: "Paid in full" / "Partially paid ({amount} of {total})" / "Outstanding: {amount}"
- If Stripe is added later, this section becomes the fallback when Stripe is not configured

---

### Phase 10: Google Calendar + Route Links + Sheets Export (Weeks 20–21)

**Goal:** Sync job events to Google Calendar, generate Google Maps route links from today's jobs, export data to Google Sheets.

**Dependencies:** Google OAuth already configured (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`). `Account` model stores `accessToken`/`refreshToken`.

#### 10.1 Google Calendar Sync (4–5 days)

**Database changes:**
```prisma
model CalendarEvent {
  // ... existing fields ...
  googleEventId    String?     // Google Calendar event ID for sync
  syncedAt         DateTime?   // last sync timestamp
}

model Quotation {
  // ... existing fields ...
  googleEventId    String?     // Google Calendar event ID for the job
}
```

**Environment variables:**
```ts
googleCalendarEnabled: flag("NEXT_PUBLIC_GOOGLE_CALENDAR_ENABLED"),
```

**OAuth scope update:**
- Add `https://www.googleapis.com/auth/calendar.events` to Google OAuth consent screen
- Existing users need to re-authorize (one-time)

**Server logic (`src/server/google-calendar.ts` — new module):**
- `getOAuthClient(userId)` — builds OAuth2 client from stored tokens in `Account` model
- `syncEventToGoogle(userId, event)` — creates/updates Google Calendar event from `CalendarEvent`
- `syncJobToGoogle(userId, quotation)` — creates Google Calendar event from quotation dates
- `removeEventFromGoogle(userId, googleEventId)` — deletes Google Calendar event
- `handleOAuthCallback(userId, code)` — exchanges auth code for tokens, stores in `Account`

**Integration points:**
- On `POST /api/calendar` (create event): also create Google Calendar event if sync enabled
- On `PATCH /api/calendar/[id]`: also update Google event
- On `DELETE /api/calendar/[id]`: also delete Google event
- On quotation date change: update corresponding Google event
- On `acceptQuoteToJob()`: auto-create Google Calendar event for job dates

**UI:**
- Settings page: "Google Calendar" toggle + "Connect Google Calendar" button
- Calendar view: show sync status indicator (green = synced, grey = local only)
- Job cards: "Add to Google Calendar" button

#### 10.2 Google Maps Route Links (2–3 days)

**Server logic (`src/server/routes.ts` — new module):**
- `generateRouteUrl(addresses: string[])` — builds Google Maps directions URL
  - Format: `https://www.google.com/maps/dir/?api=1&destination={last}&waypoints={others}&travelmode=driving`
  - URL-encode all addresses
- `getTodaysJobs(ownerId)` — queries quotations with `startDate = today` that are DRAFT/SENT/ACCEPTED, returns site addresses
- `getJobAddresses(ownerId, date)` — returns formatted addresses for a given date

**API routes:**
- `GET /api/routes/today` — returns Google Maps URL for today's jobs
- `GET /api/routes?date=yyyy-mm-dd` — returns URL for specific date

**UI:**
- Dashboard: "Today's Route" card (when jobs > 1 today)
  - Shows list of stops
  - "Open in Google Maps" button
- Calendar day view: "Plan Route" button when multiple jobs on same day

**Cost:** Free — no API key needed for Google Maps deep links.

#### 10.3 Google Sheets Export (2–3 days)

**Server logic (`src/server/google-sheets.ts` — new module):**
- `exportToSheets(userId, data, title)` — creates a Google Sheets spreadsheet and writes data
  - Uses existing `exportFlonancialQuarter()` / `exportFlonancialYearToDate()` data structures
  - Creates spreadsheet via `sheets.spreadsheets.create()`
  - Writes data via `sheets.spreadsheets.values.update()`
  - Returns spreadsheet URL

**API routes:**
- `POST /api/export/sheets` — body: `{ type: "quarter"|"ytd", taxYear?: string }` — exports to Google Sheets, returns URL

**UI:**
- Export modal: add "Export to Google Sheets" button alongside existing CSV download
- Dashboard export preview: add Sheets icon button
- Settings: "Google Sheets" toggle in integrations section

**Depends on:** Google OAuth with `drive.file` or `spreadsheets` scope.

---

### Phase 11: Full Asset Management (Weeks 22–27)

**Goal:** Track owned equipment, tools, vehicles, and plant hire — serial numbers, service dates, depreciation, assignment to jobs.

#### 11.1 Asset Registry (5–6 days)

**Database changes:**
```prisma
model Asset {
  id              String   @id @default(cuid())
  businessId      String
  business        Business @relation(fields: [businessId], references: [id], onDelete: Cascade)

  name            String                           // "Makita Drill DHP484Z"
  category        AssetCategory                    // TOOL | VEHICLE | PLANT | SAFETY | OTHER
  description     String?
  serialNumber    String?
  purchaseDate    DateTime?
  purchasePricePence BigInt?
  currentValuePence  BigInt?                       // manual override or computed
  warrantyExpiry  DateTime?
  nextServiceDate DateTime?
  status          AssetStatus @default(AVAILABLE)  // AVAILABLE | IN_USE | MAINTENANCE | RETIRED

  // Location/assignment
  assignedToJobId String?                          // link to JobCosting
  location        String?                          // "Van 1", "Workshop"
  notes           String?

  // Media
  photoPath       String?                          // stored in STORAGE_DIR

  // Maintenance log
  maintenanceLogs AssetMaintenanceLog[]

  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@index([businessId, category])
  @@index([businessId, status])
}

model AssetMaintenanceLog {
  id          String   @id @default(cuid())
  assetId     String
  asset       Asset    @relation(fields: [assetId], references: [id], onDelete: Cascade)

  type        String   // SERVICE | REPAIR | INSPECTION | CALIBRATION
  description String
  costPence   BigInt?
  performedAt DateTime
  performedBy String?  // internal or external provider
  nextDueDate DateTime?
  notes       String?

  createdAt   DateTime @default(now())

  @@index([assetId, performedAt])
}

enum AssetCategory {
  TOOL
  VEHICLE
  PLANT
  SAFETY
  OTHER
}

enum AssetStatus {
  AVAILABLE
  IN_USE
  MAINTENANCE
  RETIRED
}
```

**Server logic (`src/server/assets.ts` — new module):**
- Standard CRUD: `createAsset()`, `updateAsset()`, `deleteAsset()`, `getAsset()`, `listAssets()`
- Filtering: by category, status, next service date
- Summary: `getAssetSummary()` — total value, count by status, upcoming service dates
- Depreciation: `computeDepreciation(assetId)` — straight-line over useful life (configurable per category)
- Assign to job: `assignAssetToJob(assetId, jobId)` — sets status to IN_USE
- Release from job: `releaseAssetFromJob(assetId)` — sets status to AVAILABLE
- Maintenance: `addMaintenanceLog()`, `listMaintenanceLogs()`, `getUpcomingMaintenance()`

**API routes:**
- `GET /api/assets` — list with filters
- `POST /api/assets` — create
- `GET /api/assets/[id]` — get detail + maintenance history
- `PATCH /api/assets/[id]` — update
- `DELETE /api/assets/[id]` — soft delete (set status RETIRED)
- `POST /api/assets/[id]/assign` — assign to job
- `POST /api/assets/[id]/release` — release from job
- `POST /api/assets/[id]/maintenance` — add maintenance log
- `GET /api/assets/summary` — dashboard summary
- `GET /api/assets/upcoming-service` — assets needing service soon

#### 11.2 Asset UI (4–5 days)

**Pages:**
- `/assets` — asset list with filters (category, status), search, summary cards
- `/assets/new` — create form
- `/assets/[id]` — detail view with maintenance timeline, edit, assign/release buttons

**Components:**
- `AssetListPage` — table with columns: Name, Category, Status, Value, Assigned To, Next Service
- `AssetForm` — name, category, serial, dates, purchase price, location, photo upload
- `AssetDetail` — summary card + maintenance timeline + assignment history
- `AssetSummaryCard` — dashboard widget showing total value, count by status, upcoming maintenance
- `MaintenanceForm` — type, description, cost, date, next due
- `MaintenanceTimeline` — chronological list of maintenance events
- `AssetAssignButton` — assign/release from job
- `AssetPhotoUpload` — camera capture or file upload

**Dashboard card:**
- `AssetSummaryCard` — total assets, total value, "X need service this month"
- Only shown when assets > 0

#### 11.3 Asset ↔ Job Integration (3–4 days)

**Database changes:**
```prisma
model JobCosting {
  // ... existing fields ...
  assetAssignments AssetAssignment[]  // assets assigned to this job
}

model AssetAssignment {
  id          String   @id @default(cuid())
  assetId     String
  asset       Asset      @relation(fields: [assetId], references: [id], onDelete: Cascade)
  jobId       String
  job         JobCosting @relation(fields: [jobId], references: [id], onDelete: Cascade)

  assignedAt  DateTime @default(now())
  releasedAt  DateTime?
  notes       String?

  @@unique([assetId, jobId])  // one assignment per asset per job
}
```

**Integration points:**
- Job detail page: "Assigned Assets" section showing tools/vehicles used
- Asset detail: "Job History" showing where the asset has been used
- When creating invoice from job: optionally include asset usage as line items (e.g., "Plant hire: Makita Drill — 3 days")
- Maintenance scheduling: when asset is released from job, prompt for maintenance log

#### 11.4 Depreciation Calculator (2–3 days)

**Server logic:**
- `computeDepreciation(assetId)` — straight-line method:
  - Annual depreciation = (purchase price - residual value) / useful life (years)
  - Useful life defaults: Tools = 3 years, Vehicles = 5 years, Plant = 5 years, Safety = 2 years
  - Current value = purchase price - (annual depreciation × years owned)
- `getAssetValueSummary(businessId)` — total current value, total depreciation, book value
- Export: CSV with asset values for accountant

**API routes:**
- `GET /api/assets/[id]/depreciation` — depreciation breakdown
- `GET /api/assets/value-summary` — portfolio value summary
- `GET /api/assets/value-export` — CSV export for accountant

**Integration with Self Assessment:**
- Asset depreciation feeds into capital allowances computation in `src/server/self-assessment.ts`
- Add `CAPITAL_ALLOWANCES` to HMRC expense category mapping

---

## Timeline Summary

```
Weeks 1–3:   Phase 3  — Automated Reminders + Mileage
Weeks 4–6:   Phase 7  — Multi-User & Permissions
Weeks 7–10:  Phase 4  — Job Costing + Quote-to-Job
Weeks 11–13: Phase 5  — Simplified CIS + VAT Computation
Weeks 14–16: Phase 6  — Receipt Capture + CSV Import + Self Assessment
Weeks 17–19: Phase 8  — Quote Acceptance + E-Signature + Customer Portal
Weeks 20–21: Phase 10 — Google Calendar + Route Links + Sheets Export
Weeks 22–27: Phase 11 — Full Asset Management
```

**Total: ~27 weeks (6.5 months)**

### Dependencies Between Phases

```
Phase 3 (Reminders) ──→ Phase 8 (Portal)     [reminders + customer acceptance work together]
Phase 4 (Job Costing) ─→ Phase 11 (Assets)    [assign assets to jobs]
Phase 6 (Bank Import) ─→ Phase 10 (Calendar)  [route links from scheduled jobs]
```

---

## Future Enhancements (Not Included)

| Feature | Rationale |
|---------|-----------|
| Bank Feeds (real-time) | CSV import covers 80% of benefit |
| Full CIS (contractor management) | 90% of users are subcontractors |
| VAT Submission (HMRC API) | Accountant handles submission |
| Multi-Currency | UK-only app, not relevant |
| Production MTD Submission | Blocked until HMRC opens 2027/28 credentials |
| Stripe / Online Card Payments | Deferred — bank transfer is primary method; Stripe can slot into Phase 8 share page later |
| Route Optimisation API (VRP solver) | Google Maps deep links cover sole trader needs; full VRP is overkill for < 5 stops/day |

---

*Last updated: August 2026*
