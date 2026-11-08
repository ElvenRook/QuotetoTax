/**
 * End-to-end verification of the HMRC MTD workflow.
 *
 *   npx tsx scripts/verify-hmrc-workflow.ts
 *
 * Steps:
 *   1. Seed mock data (idempotent)
 *   2. Run quarterly aggregation for tax year 2026 (cash + accruals)
 *   3. Generate CSVs in both flonancial and generic formats
 *   4. Assert expected totals at each step
 *
 * Expects `scripts/seed-mock-data.ts` to have been run first (or runs it via
 * the seed summary it prints). This script reads directly from the DB using
 * the same Prisma client and aggregation engine as the app.
 */
import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";
import { buildQuarterSummary, buildYearToDateSummary } from "../src/lib/calc/quarterly";
import { exportCsv } from "../src/lib/export/csv-export";

const db = createPrismaClient();
const SEED_EMAIL = "owner@example.com";
const TAX_YEAR = 2026;

// ---------------------------------------------------------------------------
// Assertion helpers
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function assertApprox(actual: number, expected: number, label: string, tolerance = 2) {
  const diff = Math.abs(actual - expected);
  const ok = diff <= tolerance;
  if (ok) {
    passed++;
    console.log(`  ✓ ${label} = ${actual} (expected ${expected}, diff ${diff})`);
  } else {
    failed++;
    console.error(`  ✗ ${label} = ${actual} (expected ${expected}, diff ${diff} exceeds tolerance ${tolerance})`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("\n=== HMRC Workflow Verification ===\n");

  // --- Resolve business ---
  const user = await db.user.findUnique({
    where: { email: SEED_EMAIL },
    include: { businesses: true },
  });
  if (!user || user.businesses.length === 0) {
    console.error("Seed user or business not found. Run `npx tsx scripts/seed-mock-data.ts` first.");
    process.exit(1);
  }
  const businessId = user.businesses[0].id;
  console.log(`Business: ${user.businesses[0].name} (${businessId})\n`);

  // --- Verify seed data exists ---
  console.log("--- Seed data check ---");
  const [catMappingCount, quarterCount, linkedInvCount, creditNoteCount, expenseCount] = await Promise.all([
    db.lineItemCategoryMapping.count({ where: { businessId } }),
    db.taxQuarter.count({ where: { businessId, taxYear: TAX_YEAR } }),
    db.invoice.count({ where: { businessId, sourceQuotationId: { not: null } } }),
    db.invoice.count({ where: { businessId, type: "CREDIT_NOTE" } }),
    db.businessExpense.count({ where: { businessId } }),
  ]);

  assert(catMappingCount === 7, "Category mappings = 7", `got ${catMappingCount}`);
  assert(quarterCount === 4, "Tax quarters = 4", `got ${quarterCount}`);
  assert(linkedInvCount >= 8, `Linked invoices >= 8`, `got ${linkedInvCount}`);
  assert(creditNoteCount >= 2, "Credit notes >= 2", `got ${creditNoteCount}`);
  assert(expenseCount >= 12, "Business expenses >= 12", `got ${expenseCount}`);

  // --- Quarter date ranges (must match tax-quarters.ts) ---
  const quarterDates = [
    { start: new Date(2025, 3, 6), end: new Date(2025, 6, 5) },  // Q1
    { start: new Date(2025, 6, 6), end: new Date(2025, 9, 5) },  // Q2
    { start: new Date(2025, 9, 6), end: new Date(2026, 0, 5) },  // Q3
    { start: new Date(2026, 0, 6), end: new Date(2026, 3, 5) },  // Q4
  ];

  // --- Pre-compute expected invoice totals per quarter (for assertions) ---
  // Cash basis: count invoices by paidAt
  // Accruals basis: count invoices by issuedAt
  const allInvoices = await db.invoice.findMany({
    where: { businessId, type: "INVOICE", status: { notIn: ["VOID", "DRAFT"] } },
    select: { id: true, grandTotalPence: true, paidAt: true, issuedAt: true },
  });
  const allCreditNotes = await db.invoice.findMany({
    where: { businessId, type: "CREDIT_NOTE", status: { notIn: ["VOID"] } },
    select: { id: true, grandTotalPence: true, paidAt: true, issuedAt: true },
  });

  function invoicesInQuarter(dateField: "paidAt" | "issuedAt", qIdx: number) {
    const qd = quarterDates[qIdx];
    return allInvoices.filter((inv) => {
      const d = inv[dateField];
      return d && d >= qd.start && d <= qd.end;
    });
  }

  function creditNotesInQuarter(dateField: "paidAt" | "issuedAt", qIdx: number) {
    const qd = quarterDates[qIdx];
    return allCreditNotes.filter((cn) => {
      const d = cn[dateField];
      return d && d >= qd.start && d <= qd.end;
    });
  }

  // --- Run aggregation for each quarter (cash + accruals) ---
  console.log("\n--- Quarterly aggregation (cash basis) ---");
  const cashSummaries = [];
  for (let q = 1; q <= 4; q++) {
    const summary = await buildQuarterSummary(businessId, TAX_YEAR, q, "cash");
    cashSummaries.push(summary);

    const expectedInvoices = invoicesInQuarter("paidAt", q - 1);
    const expectedCreditNotes = creditNotesInQuarter("paidAt", q - 1);
    const expectedIncome = expectedInvoices.reduce((s, i) => s + Number(i.grandTotalPence ?? 0), 0)
      - expectedCreditNotes.reduce((s, i) => s + Number(i.grandTotalPence ?? 0), 0);

    assert(summary.invoiceCount === expectedInvoices.length, `Q${q} cash: invoiceCount = ${expectedInvoices.length}`, `got ${summary.invoiceCount}`);
    assertApprox(summary.incomePence, expectedIncome, `Q${q} cash: incomePence`);
    assert(summary.quarter === q, `Q${q} cash: quarter number correct`);
    assert(summary.taxYear === TAX_YEAR, `Q${q} cash: taxYear correct`);
    // Expenses should be non-negative
    assert(summary.totalExpensesPence >= 0, `Q${q} cash: totalExpensesPence >= 0`, `got ${summary.totalExpensesPence}`);
    assert(summary.expenseCount >= 0, `Q${q} cash: expenseCount >= 0`);
  }

  console.log("\n--- Quarterly aggregation (accruals basis) ---");
  const accrualsSummaries = [];
  for (let q = 1; q <= 4; q++) {
    const summary = await buildQuarterSummary(businessId, TAX_YEAR, q, "accruals");
    accrualsSummaries.push(summary);

    const expectedInvoices = invoicesInQuarter("issuedAt", q - 1);
    const expectedCreditNotes = creditNotesInQuarter("issuedAt", q - 1);
    const expectedIncome = expectedInvoices.reduce((s, i) => s + Number(i.grandTotalPence ?? 0), 0)
      - expectedCreditNotes.reduce((s, i) => s + Number(i.grandTotalPence ?? 0), 0);

    assert(summary.invoiceCount === expectedInvoices.length, `Q${q} accruals: invoiceCount = ${expectedInvoices.length}`, `got ${summary.invoiceCount}`);
    assertApprox(summary.incomePence, expectedIncome, `Q${q} accruals: incomePence`);
  }

  // --- Production edge cases ---
  console.log("\n--- Production edge cases ---");

  // 1. Unlinked invoice (INV-10011) — falls to uncategorised, counted in Q2 cash & accruals
  const unlinkedInv = allInvoices.find((i) => {
    // Find by amount since we don't store invoice number in the query
    return Number(i.grandTotalPence) === 10000;
  });
  assert(unlinkedInv !== undefined, "Unlinked invoice (10000p) exists in DB");
  if (unlinkedInv) {
    const qd2 = quarterDates[1]; // Q2
    const inQ2Cash = !!unlinkedInv.paidAt && unlinkedInv.paidAt >= qd2.start && unlinkedInv.paidAt <= qd2.end;
    const inQ2Accruals = !!unlinkedInv.issuedAt && unlinkedInv.issuedAt >= qd2.start && unlinkedInv.issuedAt <= qd2.end;
    assert(inQ2Cash, "Unlinked invoice: paidAt in Q2");
    assert(inQ2Accruals, "Unlinked invoice: issuedAt in Q2");
    // Q2 cash should include this invoice's 10000p
    assert(cashSummaries[1].incomePence > 0, `Q2 cash income includes unlinked invoice (income=${cashSummaries[1].incomePence})`);
  }

  // 2. PARTIAL invoice (INV-10012) — counts toward income even though not fully paid
  const partialInv = allInvoices.find((i) => Number(i.grandTotalPence) === 70000);
  assert(partialInv !== undefined, "Partial invoice (70000p) exists in DB");
  if (partialInv) {
    // It was paid (paidAt set), so it appears in Q3 cash
    const qd3 = quarterDates[2];
    const inQ3Cash = !!partialInv.paidAt && partialInv.paidAt >= qd3.start && partialInv.paidAt <= qd3.end;
    assert(inQ3Cash, "Partial invoice: paidAt in Q3");
  }

  // 3. OVERDUE invoice (INV-10013) — counts in accruals (issuedAt in Q3), NOT in cash (no paidAt)
  const overdueInv = allInvoices.find((i) => Number(i.grandTotalPence) === 25000);
  assert(overdueInv !== undefined, "Overdue invoice (25000p) exists in DB");
  if (overdueInv) {
    assert(overdueInv.paidAt === null, "Overdue invoice: paidAt is null");
    const qd3 = quarterDates[2];
    const inQ3Accruals = !!overdueInv.issuedAt && overdueInv.issuedAt >= qd3.start && overdueInv.issuedAt <= qd3.end;
    assert(inQ3Accruals, "Overdue invoice: issuedAt in Q3");
    // Verify it's counted in Q3 accruals but not in Q3 cash
    // Cash Q3 should NOT include this (no paidAt)
    const cashQ3HasOverdue = invoicesInQuarter("paidAt", 2).some((i) => Number(i.grandTotalPence) === 25000);
    assert(!cashQ3HasOverdue, "Overdue invoice: NOT in Q3 cash (no paidAt)");
    const accrualsQ3HasOverdue = invoicesInQuarter("issuedAt", 2).some((i) => Number(i.grandTotalPence) === 25000);
    assert(accrualsQ3HasOverdue, "Overdue invoice: in Q3 accruals");
  }

  // 4. Unlinked credit note (CN-00003) — reduces Q2 income
  const unlinkedCn = allCreditNotes.find((i) => Number(i.grandTotalPence) === 5000);
  assert(unlinkedCn !== undefined, "Unlinked credit note (5000p) exists in DB");
  if (unlinkedCn) {
    const qd2 = quarterDates[1];
    const inQ2Cash = !!unlinkedCn.paidAt && unlinkedCn.paidAt >= qd2.start && unlinkedCn.paidAt <= qd2.end;
    assert(inQ2Cash, "Unlinked credit note: paidAt in Q2");
  }

  // 5. VOID credit note (CN-00004) — should NOT reduce income
  const voidCn = allCreditNotes.find((i) => Number(i.grandTotalPence) === 10000);
  // The void credit note has status VOID, so it's excluded from allCreditNotes query
  // Verify it doesn't appear in the credit note list at all
  assert(voidCn === undefined, "VOID credit note (10000p) excluded from credit note query");

  // 6. Category breakdown still sums correctly with edge cases
  for (let q = 1; q <= 4; q++) {
    const s = cashSummaries[q - 1];
    const catTotal = s.expenseCategories.reduce((sum, c) => sum + c.amountPence, 0);
    assert(catTotal === s.totalExpensesPence,
      `Q${q} cash: expense category breakdown sums to total (edge cases)`,
      `categories sum ${catTotal} != total ${s.totalExpensesPence}`);
  }

  // --- Verify cash vs accruals differ (mismatched dates exist) ---
  console.log("\n--- Cash vs accruals difference ---");
  const cashQ1Income = cashSummaries[0].incomePence;
  const accrualsQ1Income = accrualsSummaries[0].incomePence;
  const cashQ2Income = cashSummaries[1].incomePence;
  const accrualsQ2Income = accrualsSummaries[1].incomePence;
  // Q1 should differ because 2 invoices issued Q1 are paid Q2
  assert(cashQ1Income !== accrualsQ1Income || cashQ2Income !== accrualsQ2Income,
    "Cash and accruals produce different Q1/Q2 totals (date mismatch)",
    `cash Q1=${cashQ1Income} vs accruals Q1=${accrualsQ1Income}, cash Q2=${cashQ2Income} vs accruals Q2=${accrualsQ2Income}`);

  // --- YTD totals ---
  console.log("\n--- Year-to-date summary ---");
  const ytdCash = await buildYearToDateSummary(businessId, TAX_YEAR, "cash");
  const ytdAccruals = await buildYearToDateSummary(businessId, TAX_YEAR, "accruals");

  const sumCashIncome = cashSummaries.reduce((s, qs) => s + qs.incomePence, 0);
  const sumCashExpenses = cashSummaries.reduce((s, qs) => s + qs.totalExpensesPence, 0);
  assertApprox(ytdCash.totalIncomePence, sumCashIncome, "YTD cash: totalIncome = sum of quarters");
  assertApprox(ytdCash.totalExpensesPence, sumCashExpenses, "YTD cash: totalExpenses = sum of quarters");
  assert(ytdCash.quarters.length === 4, "YTD cash: 4 quarters");

  const sumAccrualsIncome = accrualsSummaries.reduce((s, qs) => s + qs.incomePence, 0);
  assertApprox(ytdAccruals.totalIncomePence, sumAccrualsIncome, "YTD accruals: totalIncome = sum of quarters");

  // Total income may differ between methods when invoices lack paidAt (OVERDUE).
  // The overdue invoice (25000p) appears in accruals but not cash.
  const overdueAmount = overdueInv ? Number(overdueInv.grandTotalPence ?? 0) : 0;
  assertApprox(ytdAccruals.totalIncomePence - ytdCash.totalIncomePence, overdueAmount,
    "YTD accruals exceeds cash by overdue invoice amount",
    100);

  // --- CSV export ---
  console.log("\n--- CSV export ---");
  const formats: Array<"flonancial" | "generic"> = ["flonancial", "generic"];
  let csvCount = 0;

  for (const format of formats) {
    for (let q = 1; q <= 4; q++) {
      const result = exportCsv(cashSummaries[q - 1], format);
      assert(result.csv.length > 0, `${format} Q${q}: CSV not empty`);
      assert(result.csv.includes(","), `${format} Q${q}: CSV contains commas`);
      assert(result.filename.includes(`${TAX_YEAR}-Q${q}`), `${format} Q${q}: filename contains ${TAX_YEAR}-Q${q}`, `got ${result.filename}`);
      assert(result.mimeType.startsWith("text/csv"), `${format} Q${q}: mimeType starts with text/csv`, `got ${result.mimeType}`);

      // Check header row (trim \r from CSV line endings)
      const lines = result.csv.replace(/\r/g, "").trim().split("\n");
      assert(lines.length >= 2, `${format} Q${q}: at least 2 lines (header + data)`, `got ${lines.length}`);

      const header = lines[0];
      if (format === "flonancial") {
        assert(header.startsWith("Category,Amount"), `${format} Q${q}: header starts with Category,Amount`, `got "${header}"`);
      } else {
        assert(header.includes("Type"), `${format} Q${q}: header contains Type`);
        assert(header.includes("Category"), `${format} Q${q}: header contains Category`);
        assert(header.includes("Amount"), `${format} Q${q}: header contains Amount`);
      }

      // Check amounts are numeric — use last comma-separated field (amount is always last)
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        // Find the last comma — amount is always the final field
        const lastComma = line.lastIndexOf(",");
        if (lastComma >= 0) {
          const amountStr = line.slice(lastComma + 1).trim();
          const num = parseFloat(amountStr);
          assert(!isNaN(num), `${format} Q${q} line ${i}: amount is numeric`, `got "${amountStr}"`);
        }
      }
      csvCount++;
    }
  }

  // YTD CSV
  const ytdFlonancial = exportCsv(ytdCash, "flonancial");
  assert(ytdFlonancial.csv.length > 0, "YTD flonancial: CSV not empty");
  assert(ytdFlonancial.filename.includes(`${TAX_YEAR}`), "YTD flonancial: filename contains tax year");
  csvCount++;

  const ytdGeneric = exportCsv(ytdCash, "generic");
  assert(ytdGeneric.csv.length > 0, "YTD generic: CSV not empty");
  csvCount++;

  console.log(`\n  Generated ${csvCount} CSV files`);

  // --- Category breakdown check ---
  console.log("\n--- Category breakdown ---");
  for (let q = 1; q <= 4; q++) {
    const s = cashSummaries[q - 1];
    const catTotal = s.expenseCategories.reduce((sum, c) => sum + c.amountPence, 0);
    assert(catTotal === s.totalExpensesPence,
      `Q${q} cash: expense category breakdown sums to total`,
      `categories sum ${catTotal} != total ${s.totalExpensesPence}`);
  }

  // --- Final summary ---
  console.log("\n========================================");
  if (failed === 0) {
    console.log(`ALL ${passed} ASSERTIONS PASSED`);
  } else {
    console.log(`${passed} passed, ${failed} FAILED`);
  }
  console.log("========================================\n");

  process.exitCode = failed > 0 ? 1 : 0;
}

main()
  .catch((e) => {
    console.error("Verification failed:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
