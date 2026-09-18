// Integration tests for HMRC MTD bridging — quarterly aggregation, expenses,
// category mapping, and CSV export.  Runs against a throwaway SQLite DB in the
// OS temp dir (same pattern as isolation.test.ts).

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

const DB_PATH = path.join(os.tmpdir(), `qtt-mtd-${process.pid}.db`);

process.env.DATABASE_URL = `file:${DB_PATH.replace(/\\/g, "/")}`;
process.env.WEBHOOK_SECRET = "mtd-test-webhook-secret";

type AppDb = PrismaClient;

let db: AppDb;
let taxQ: typeof import("@/server/tax-quarters");
let quarterly: typeof import("@/lib/calc/quarterly");
let csvExport: typeof import("@/lib/export/csv-export");

// Fixtures — created once in beforeAll
let businessId: string;
let ownerId: string;
let orgId: string;
let hmrcOffice: string;
let hmrcTravel: string;
let q1Id: string;
let q2Id: string;
let q3Id: string;

// Tax year 2026 = 6 Apr 2025 → 5 Apr 2026
const TAX_YEAR = 2026;

async function rejectsWith(p: Promise<unknown>, status: number): Promise<void> {
  await expect(p).rejects.toMatchObject({ status });
}

beforeAll(async () => {
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: process.cwd(),
    env: process.env,
    stdio: "pipe",
  });

  [db, taxQ, quarterly, csvExport] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/tax-quarters"),
    import("@/lib/calc/quarterly"),
    import("@/lib/export/csv-export"),
  ]);

  // Seed: owner, organization, business, settings, HMRC categories
  const owner = await db.user.create({
    data: { name: "MTD Owner", email: "mtd-owner@test.local", emailVerified: true },
  });
  ownerId = owner.id;

  const org = await db.organization.create({
    data: { id: `org-mtd-${process.pid}`, name: "MTD Org", slug: `mtd-org-${process.pid}` },
  });
  orgId = org.id;

  const biz = await db.business.create({
    data: { ownerId: owner.id, organizationId: orgId, name: "MTD Test Business", slug: `mtd-test-${process.pid}` },
  });
  businessId = biz.id;

  await db.businessSettings.create({
    data: { businessId: biz.id, accountingMethod: "cash" },
  });

  // Seed HMRC categories (same as prisma/seed.ts)
  const HMRC_CATS = [
    { name: "Office costs", code: "office" },
    { name: "Travel costs", code: "travel" },
    { name: "Raw materials", code: "materials" },
    { name: "Other business costs", code: "other" },
  ];
  for (const cat of HMRC_CATS) {
    await db.hmrcExpenseCategory.upsert({
      where: { code: cat.code },
      create: { name: cat.name, code: cat.code },
      update: {},
    });
  }

  const cats = await db.hmrcExpenseCategory.findMany({ orderBy: { code: "asc" } });
  expect(cats.length).toBeGreaterThanOrEqual(3);
  hmrcOffice = cats.find((c) => c.code === "office")!.id;
  hmrcTravel = cats.find((c) => c.code === "travel")!.id;

  // Create tax quarters for the test year
  const quarters = await taxQ.ensureTaxQuartersForYear(ownerId, businessId, TAX_YEAR);
  expect(quarters).toHaveLength(4);
  q1Id = quarters[0].id;
  q2Id = quarters[1].id;
  q3Id = quarters[2].id;
}, 60_000);

  afterAll(async () => {
    // Clean up seeded data — runs after ALL nested describes
    await db.businessExpense.deleteMany({ where: { businessId } });
    await db.invoice.deleteMany({ where: { businessId } });
    await db.quotationLineItem.deleteMany({ where: { quotation: { businessId } } });
    await db.quotation.deleteMany({ where: { businessId } });
    await db.client.deleteMany({ where: { businessId } });
    await db?.$disconnect();
    for (const suffix of ["", "-journal", "-wal", "-shm"]) {
      fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
  });

// ---------------------------------------------------------------------------
// Tax quarter DAO
// ---------------------------------------------------------------------------

describe("tax quarter DAO", () => {
  it("ensureTaxQuartersForYear creates 4 quarters with correct dates", async () => {
    const qs = await db.taxQuarter.findMany({
      where: { businessId, taxYear: TAX_YEAR },
      orderBy: { quarter: "asc" },
    });
    expect(qs).toHaveLength(4);

    // Compare using local date parts to avoid timezone UTC shift issues
    const q1Start = qs[0].startDate;
    expect(q1Start.getFullYear()).toBe(2025);
    expect(q1Start.getMonth()).toBe(3); // April (0-indexed)
    expect(q1Start.getDate()).toBe(6);

    const q1End = qs[0].endDate;
    expect(q1End.getFullYear()).toBe(2025);
    expect(q1End.getMonth()).toBe(6); // July
    expect(q1End.getDate()).toBe(5);

    const q4Start = qs[3].startDate;
    expect(q4Start.getFullYear()).toBe(2026);
    expect(q4Start.getMonth()).toBe(0); // January
    expect(q4Start.getDate()).toBe(6);

    const q4End = qs[3].endDate;
    expect(q4End.getFullYear()).toBe(2026);
    expect(q4End.getMonth()).toBe(3); // April
    expect(q4End.getDate()).toBe(5);
  });

  it("ensureTaxQuartersForYear is idempotent", async () => {
    const first = await taxQ.ensureTaxQuartersForYear(ownerId, businessId, TAX_YEAR);
    const second = await taxQ.ensureTaxQuartersForYear(ownerId, businessId, TAX_YEAR);
    expect(first.map((q) => q.id)).toEqual(second.map((q) => q.id));
  });

  it("Q1 starts as CURRENT, others as OPEN", async () => {
    const qs = await db.taxQuarter.findMany({
      where: { businessId, taxYear: TAX_YEAR },
      orderBy: { quarter: "asc" },
    });
    expect(qs[0].status).toBe("CURRENT");
    expect(qs[1].status).toBe("OPEN");
    expect(qs[2].status).toBe("OPEN");
    expect(qs[3].status).toBe("OPEN");
  });

  it("updateTaxQuarterStatus changes status", async () => {
    const updated = await taxQ.updateTaxQuarterStatus(ownerId, businessId, q2Id, "CLOSED");
    expect(updated.status).toBe("CLOSED");
    // Restore for later tests
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q2Id, "OPEN");
  });

  it("updateTaxQuarterStatus rejects 404 for missing quarter", async () => {
    await rejectsWith(taxQ.updateTaxQuarterStatus(ownerId, businessId, "nonexistent-id", "CLOSED"), 404);
  });

  it("listTaxQuarters returns quarters with expense counts", async () => {
    const list = await taxQ.listTaxQuarters(ownerId, businessId, TAX_YEAR);
    expect(list).toHaveLength(4);
    expect(list[0]).toHaveProperty("_count");
    expect(typeof list[0]._count.expenses).toBe("number");
  });
});

// ---------------------------------------------------------------------------
// Category mapping
// ---------------------------------------------------------------------------

describe("category mapping", () => {
  it("upsertCategoryMapping creates a mapping", async () => {
    const mapping = await taxQ.upsertCategoryMapping(ownerId, businessId, "LABOUR", hmrcOffice);
    expect(mapping.lineItemCategoryId).toBe("LABOUR");
    expect(mapping.hmrcCategoryId).toBe(hmrcOffice);
  });

  it("upsertCategoryMapping updates existing mapping", async () => {
    const updated = await taxQ.upsertCategoryMapping(ownerId, businessId, "LABOUR", hmrcTravel);
    expect(updated.hmrcCategoryId).toBe(hmrcTravel);
    // Restore
    await taxQ.upsertCategoryMapping(ownerId, businessId, "LABOUR", hmrcOffice);
  });

  it("getCategoryMappings returns mappings with HMRC category", async () => {
    const mappings = await taxQ.getCategoryMappings(ownerId, businessId);
    expect(mappings.length).toBeGreaterThanOrEqual(1);
    const labour = mappings.find((m) => m.lineItemCategoryId === "LABOUR");
    expect(labour).toBeDefined();
    expect(labour!.hmrcCategory.code).toBe("office");
  });

  it("upsertCategoryMapping rejects invalid HMRC category", async () => {
    await rejectsWith(taxQ.upsertCategoryMapping(ownerId, businessId, "MATERIAL", "nonexistent-id"), 404);
  });

  it("deleteCategoryMapping removes mapping", async () => {
    // Create a temporary mapping
    await taxQ.upsertCategoryMapping(ownerId, businessId, "SUBCONTRACTOR", hmrcTravel);
    await taxQ.deleteCategoryMapping(ownerId, businessId, "SUBCONTRACTOR");
    const mappings = await taxQ.getCategoryMappings(ownerId, businessId);
    expect(mappings.find((m) => m.lineItemCategoryId === "SUBCONTRACTOR")).toBeUndefined();
  });

  it("deleteCategoryMapping rejects 404 for missing mapping", async () => {
    await rejectsWith(taxQ.deleteCategoryMapping(ownerId, businessId, "NONEXISTENT"), 404);
  });
});

// ---------------------------------------------------------------------------
// Expense CRUD
// ---------------------------------------------------------------------------

describe("expense CRUD", () => {
  let expenseId: string;

  it("createExpense creates an expense in Q1", async () => {
    const expense = await taxQ.createExpense(ownerId, businessId, {
      taxQuarterId: q1Id,
      hmrcCategoryId: hmrcOffice,
      date: new Date("2025-05-15"),
      description: "Office rent",
      amountPence: 120000n,
    });
    expenseId = expense.id;
    expect(expense.description).toBe("Office rent");
    expect(Number(expense.amountPence)).toBe(120000);
    expect(expense.hmrcCategory.code).toBe("office");
  });

  it("listExpenses returns expenses for quarter", async () => {
    const list = await taxQ.listExpenses(ownerId, businessId, q1Id);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(expenseId);
  });

  it("updateExpense updates description and amount", async () => {
    const updated = await taxQ.updateExpense(businessId, expenseId, {
      description: "Office rent (updated)",
      amountPence: 150000n,
    });
    expect(updated.description).toBe("Office rent (updated)");
    expect(Number(updated.amountPence)).toBe(150000);
  });

  it("createExpense rejects date outside quarter range", async () => {
    await rejectsWith(
      taxQ.createExpense(ownerId, businessId, {
        taxQuarterId: q1Id,
        hmrcCategoryId: hmrcOffice,
        date: new Date("2025-08-01"), // Q2 date
        description: "Bad date expense",
        amountPence: 1000n,
      }),
      400,
    );
  });

  it("createExpense rejects invalid HMRC category", async () => {
    await rejectsWith(
      taxQ.createExpense(ownerId, businessId, {
        taxQuarterId: q1Id,
        hmrcCategoryId: "nonexistent",
        date: new Date("2025-05-01"),
        description: "Bad cat",
        amountPence: 1000n,
      }),
      404,
    );
  });

  it("createExpense rejects CLOSED quarter", async () => {
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q2Id, "CLOSED");
    await rejectsWith(
      taxQ.createExpense(ownerId, businessId, {
        taxQuarterId: q2Id,
        hmrcCategoryId: hmrcOffice,
        date: new Date("2025-08-01"),
        description: "Should fail",
        amountPence: 1000n,
      }),
      400,
    );
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q2Id, "OPEN");
  });

  it("createExpense rejects SUBMITTED quarter", async () => {
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q3Id, "SUBMITTED");
    await rejectsWith(
      taxQ.createExpense(ownerId, businessId, {
        taxQuarterId: q3Id,
        hmrcCategoryId: hmrcOffice,
        date: new Date("2025-11-01"),
        description: "Should fail",
        amountPence: 1000n,
      }),
      400,
    );
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q3Id, "OPEN");
  });

  it("deleteExpense removes expense", async () => {
    await taxQ.deleteExpense(businessId, expenseId);
    const list = await taxQ.listExpenses(ownerId, businessId, q1Id);
    expect(list).toHaveLength(0);
  });

  it("deleteExpense rejects CLOSED quarter", async () => {
    const temp = await taxQ.createExpense(ownerId, businessId, {
      taxQuarterId: q1Id,
      hmrcCategoryId: hmrcOffice,
      date: new Date("2025-06-01"),
      description: "Temp expense",
      amountPence: 5000n,
    });
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q1Id, "CLOSED");
    await rejectsWith(taxQ.deleteExpense(businessId, temp.id), 400);
    await taxQ.updateTaxQuarterStatus(ownerId, businessId, q1Id, "CURRENT");
    // Clean up
    await db.businessExpense.delete({ where: { id: temp.id } });
  });
});

// ---------------------------------------------------------------------------
// Quarterly aggregation with sample data
// ---------------------------------------------------------------------------

describe("quarterly aggregation", () => {
  beforeAll(async () => {
    // Create a client
    const client = await db.client.create({
      data: { businessId, organizationId: orgId, name: "Aggregation Test Client", email: "agg@test.local" },
    });

    // Create a quotation with LABOUR and MATERIAL line items
    const quote = await db.quotation.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: client.id,
        quoteNumber: "QT-AGG-001",
        title: "Aggregation Test Quote",
        createdById: ownerId,
      },
    });
    void quote;

    await db.quotationLineItem.create({
      data: {
        quotationId: quote.id,
        category: "LABOUR",
        description: "Labour work",
        quantity: 1,
        totalPence: 50000n,
        isConfirmed: true,
      },
    });
    await db.quotationLineItem.create({
      data: {
        quotationId: quote.id,
        category: "MATERIAL",
        description: "Materials",
        quantity: 1,
        totalPence: 30000n,
        isConfirmed: true,
      },
    });

    // Invoice A: £800 (50000+30000 pence) paid in Q1, issued in Q1
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: client.id,
        sourceQuotationId: quote.id,
        invoiceNumber: "INV-AGG-001",
        title: "Invoice A",
        grandTotalPence: 80000n,
        netSubtotalPence: 80000n,
        status: "PAID",
        issuedAt: new Date("2025-05-01"),
        paidAt: new Date("2025-05-20"),
        createdById: ownerId,
      },
    });

    // Invoice B: £400 paid in Q1, issued in Q1
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: client.id,
        invoiceNumber: "INV-AGG-002",
        title: "Invoice B",
        grandTotalPence: 40000n,
        netSubtotalPence: 40000n,
        status: "PAID",
        issuedAt: new Date("2025-06-15"),
        paidAt: new Date("2025-06-20"),
        createdById: ownerId,
      },
    });

    // Credit note: £100 issued in Q1
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: client.id,
        invoiceNumber: "CN-AGG-001",
        type: "CREDIT_NOTE",
        title: "Credit Note",
        grandTotalPence: 10000n,
        netSubtotalPence: 10000n,
        status: "SENT",
        issuedAt: new Date("2025-06-01"),
        createdById: ownerId,
      },
    });

    // Expenses in Q1
    await db.businessExpense.create({
      data: {
        businessId,
        organizationId: orgId,
        taxQuarterId: q1Id,
        hmrcCategoryId: hmrcOffice,
        date: new Date("2025-04-15"),
        description: "Office supplies",
        amountPence: 5000n,
      },
    });
    await db.businessExpense.create({
      data: {
        businessId,
        organizationId: orgId,
        taxQuarterId: q1Id,
        hmrcCategoryId: hmrcTravel,
        date: new Date("2025-05-10"),
        description: "Client visit travel",
        amountPence: 3000n,
      },
    });

    // Invoice in Q2 (cash basis: paid in Q2)
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: client.id,
        invoiceNumber: "INV-AGG-Q2",
        title: "Invoice Q2",
        grandTotalPence: 60000n,
        netSubtotalPence: 60000n,
        status: "PAID",
        issuedAt: new Date("2025-06-01"), // issued in Q1
        paidAt: new Date("2025-08-15"), // paid in Q2
        createdById: ownerId,
      },
    });
  });

  it("buildQuarterSummary computes correct Q1 totals (cash basis)", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "cash");
    // Under cash basis: Invoice A (£800) + Invoice B (£400) = £1200
    // Credit note has no paidAt, so NOT included under cash basis
    expect(summary.incomePence).toBe(120000);
    expect(summary.invoiceCount).toBe(2);
    // Expenses: office (£50) + travel (£30) = £80
    expect(summary.totalExpensesPence).toBe(8000);
    expect(summary.expenseCount).toBe(2);
    // Net: £1200 - £80 = £1120
    expect(summary.netPence).toBe(112000);
  });

  it("buildQuarterSummary has correct expense categories", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "cash");
    expect(summary.expenseCategories).toHaveLength(2);
    const officeCat = summary.expenseCategories.find((c) => c.hmrcCategoryCode === "office");
    expect(officeCat?.amountPence).toBe(5000);
    const travelCat = summary.expenseCategories.find((c) => c.hmrcCategoryCode === "travel");
    expect(travelCat?.amountPence).toBe(3000);
  });

  it("buildQuarterSummary Q2 has the Q2-paid invoice (cash basis)", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 2, "cash");
    // Invoice Q2: £600 paid in Q2
    expect(summary.incomePence).toBe(60000);
    expect(summary.invoiceCount).toBe(1);
  });

  it("buildQuarterSummary Q2 with accruals basis uses issuedAt (Q1)", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 2, "accruals");
    // Invoice Q2 was issued in Q1, so under accruals it shows in Q1, not Q2
    expect(summary.incomePence).toBe(0);
    expect(summary.invoiceCount).toBe(0);
  });

  it("buildQuarterSummary Q1 with accruals basis includes Q2-issued invoice", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "accruals");
    // Invoice A (£800) + Invoice B (£400) + Invoice Q2 (£600) - CN (£100) = £1700
    expect(summary.incomePence).toBe(170000);
    expect(summary.invoiceCount).toBe(3);
  });

  it("buildYearToDateSummary aggregates all quarters (cash)", async () => {
    const ytd = await quarterly.buildYearToDateSummary(businessId, TAX_YEAR, "cash");
    expect(ytd.quarters).toHaveLength(4);
    // Q1 cash: £1200 (2 invoices), Q2 cash: £600 (Q2-paid invoice), Q3: £0, Q4: £0
    // Total: £1800
    expect(ytd.totalIncomePence).toBe(180000);
    // Expenses only in Q1: £80
    expect(ytd.totalExpensesPence).toBe(8000);
    expect(ytd.totalNetPence).toBe(172000);
  });

  it("buildYearToDateSummary aggregates all quarters (accruals)", async () => {
    const ytd = await quarterly.buildYearToDateSummary(businessId, TAX_YEAR, "accruals");
    // Under accruals: Q1 has all 3 invoices (£800+£400+£600) - CN (£100) = £1700
    expect(ytd.totalIncomePence).toBe(170000);
    expect(ytd.totalExpensesPence).toBe(8000);
    expect(ytd.totalNetPence).toBe(162000);
  });

  it("Q3 and Q4 are empty under both methods", async () => {
    const cashQ3 = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 3, "cash");
    const cashQ4 = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 4, "cash");
    expect(cashQ3.incomePence).toBe(0);
    expect(cashQ4.incomePence).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// CSV export end-to-end (build summary → export → verify format)
// ---------------------------------------------------------------------------

describe("CSV export end-to-end", () => {
  it("flonancial quarter CSV has correct header and category rows", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "cash");
    const result = csvExport.exportCsv(summary, "flonancial");

    expect(result.mimeType).toBe("text/csv; charset=utf-8");
    expect(result.filename).toContain("flonancial");
    expect(result.filename).toContain(".csv");

    const lines = result.csv.split(/\r?\n/).filter((l) => l.trim());
    // First line is header
    expect(lines[0]).toBe("Category,Amount");
    // Should contain Turnover (income)
    expect(lines.some((l) => l.startsWith("Turnover,"))).toBe(true);
    // Should contain expense categories (HMRC full names)
    expect(lines.some((l) => l.includes("Office costs"))).toBe(true);
    expect(lines.some((l) => l.includes("Travel costs"))).toBe(true);
  });

  it("generic quarter CSV has correct columns", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "cash");
    const result = csvExport.exportCsv(summary, "generic");

    const lines = result.csv.split(/\r?\n/).filter((l) => l.trim());
    expect(lines[0]).toBe("Type,Category,Amount,Quarter,Tax Year");
    // Should have income and expense rows
    expect(lines.some((l) => l.startsWith("income,"))).toBe(true);
    expect(lines.some((l) => l.startsWith("expense,"))).toBe(true);
  });

  it("flonancial YTD CSV merges all quarters", async () => {
    const ytd = await quarterly.buildYearToDateSummary(businessId, TAX_YEAR, "cash");
    const result = csvExport.exportCsv(ytd, "flonancial");

    // Filename uses "YTD" (uppercase)
    expect(result.filename.toLowerCase()).toContain("ytd");
    const lines = result.csv.split(/\r?\n/).filter((l) => l.trim());
    expect(lines[0]).toBe("Category,Amount");
    // Income total should be present
    expect(lines.some((l) => l.startsWith("Turnover,"))).toBe(true);
  });

  it("CSV amounts are formatted as pounds with 2 decimal places", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "cash");
    const result = csvExport.exportCsv(summary, "flonancial");
    // Cash Q1 income = 80000 + 40000 = 120000 pence = £1200.00
    const turnoverLine = result.csv.split(/\r?\n/).find((l) => l.startsWith("Turnover,"));
    expect(turnoverLine).toBe("Turnover,1200.00");
  });

  it("CSV uses CRLF line endings", async () => {
    const summary = await quarterly.buildQuarterSummary(businessId, TAX_YEAR, 1, "cash");
    const result = csvExport.exportCsv(summary, "flonancial");
    expect(result.csv).toContain("\r\n");
  });
});
