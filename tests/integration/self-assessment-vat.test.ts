// Integration tests for the VAT-registered Self Assessment mode: basis-aware
// turnover/expenses, cash-basis net-VAT adjustment (box 30/16), expense VAT
// input, and the unregistered zero-change guarantee. Runs against its own
// throwaway Postgres schema (same pattern as mtd-quarterly.test.ts).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPgTestDb } from "../helpers/test-db";

const testDb = createPgTestDb("sa_vat");
process.env.WEBHOOK_SECRET = "sa-vat-test-webhook-secret";

type AppDb = PrismaClient;

let db: AppDb;
let sa: typeof import("@/server/self-assessment");

// Tax year 2026 = 6 Apr 2025 → 5 Apr 2026
const TAX_YEAR = 2026;

let orgId: string;
let ownerId: string;
let hmrcOffice: string;

// Businesses under test
let bizPlain: string; // unregistered, cash
let bizRegCash: string; // registered, cash
let bizRegAccruals: string; // registered, accruals
let bizRepayment: string; // registered, cash, net repayment

let q1Id: string; // for bizRegCash
let q1IdPlain: string;
let q1IdRepayment: string;

async function seedBusiness(
  name: string,
  opts: { vatRegistered: boolean; accountingMethod: string },
): Promise<string> {
  const biz = await db.business.create({
    data: {
      ownerId,
      organizationId: orgId,
      name,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${process.pid}`,
    },
  });
  await db.businessSettings.create({
    data: {
      businessId: biz.id,
      accountingMethod: opts.accountingMethod,
      isVatRegistered: opts.vatRegistered,
    },
  });
  return biz.id;
}

async function seedInvoice(
  businessId: string,
  number: string,
  opts: {
    grand: number;
    vat: number;
    issued: string;
    paid?: string;
    type?: "INVOICE" | "CREDIT_NOTE";
  },
): Promise<void> {
  const net = opts.grand - opts.vat;
  const invoice = await db.invoice.create({
    data: {
      businessId,
      organizationId: orgId,
      invoiceNumber: number,
      type: opts.type ?? "INVOICE",
      title: number,
      status: "PAID",
      grandTotalPence: BigInt(opts.grand),
      netSubtotalPence: BigInt(net),
      vatAmountPence: BigInt(opts.vat),
      issuedAt: new Date(opts.issued),
      paidAt: opts.paid ? new Date(opts.paid) : null,
      createdById: ownerId,
    },
  });
  // Confirmed line item — getNetVatPosition derives VAT from line items
  // (net × vatRateBp), same as the VAT page.
  await db.invoiceLineItem.create({
    data: {
      invoiceId: invoice.id,
      description: number,
      vatRateBp: 2000,
      subtotalPence: BigInt(net),
      totalPence: BigInt(opts.grand),
      isConfirmed: true,
    },
  });
}

async function seedExpense(
  businessId: string,
  quarterId: string,
  opts: {
    amount: number;
    vat?: number;
    vatRateBp?: number;
    reclaimable?: boolean;
  },
): Promise<void> {
  await db.businessExpense.create({
    data: {
      businessId,
      organizationId: orgId,
      taxQuarterId: quarterId,
      hmrcCategoryId: hmrcOffice,
      date: new Date("2025-05-10"),
      description: "Office supplies",
      amountPence: BigInt(opts.amount),
      vatAmountPence: opts.vat !== undefined ? BigInt(opts.vat) : null,
      vatRateBp: opts.vatRateBp ?? null,
      isVatReclaimable: opts.reclaimable ?? false,
    },
  });
}

async function seedBill(
  businessId: string,
  opts: { vat: number; issued: string },
): Promise<void> {
  // Line total excl VAT chosen so net × 20% = opts.vat (5000 at 25000).
  const net = Math.round(opts.vat * 10_000 / 2_000);
  const bill = await db.supplierBill.create({
    data: {
      businessId,
      organizationId: orgId,
      billNumber: `BILL-${Math.random().toString(36).slice(2, 8)}`,
      status: "PAID",
      dateIssued: new Date(opts.issued),
      subtotalPence: BigInt(net),
      vatAmountPence: BigInt(opts.vat),
      totalPence: BigInt(net + opts.vat),
    },
  });
  // Bills aggregate by line items too (totalPence = excl VAT, vatRateBp).
  await db.supplierBillLineItem.create({
    data: {
      billId: bill.id,
      description: "Materials",
      unitCostPence: BigInt(net),
      vatRateBp: 2000,
      totalPence: BigInt(net),
    },
  });
}

beforeAll(async () => {
  testDb.setup();

  [db, sa] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/self-assessment"),
  ]);

  const owner = await db.user.create({
    data: { name: "SA VAT Owner", email: `sa-vat-owner-${process.pid}@test.local`, emailVerified: true },
  });
  ownerId = owner.id;

  const org = await db.organization.create({
    data: { id: `org-sa-vat-${process.pid}`, name: "SA VAT Org", slug: `sa-vat-org-${process.pid}` },
  });
  orgId = org.id;

  await db.hmrcExpenseCategory.upsert({
    where: { code: "office" },
    create: { name: "Office costs", code: "office" },
    update: {},
  });
  hmrcOffice = (await db.hmrcExpenseCategory.findFirst({ where: { code: "office" } }))!.id;

  // --- Business A: unregistered, cash (legacy zero-change guarantee) ---
  bizPlain = await seedBusiness("SA Plain", { vatRegistered: false, accountingMethod: "cash" });
  const plainQuarters = await (
    await import("@/server/tax-quarters")
  ).ensureTaxQuartersForYear(ownerId, bizPlain, TAX_YEAR);
  q1IdPlain = plainQuarters[0].id;
  await seedInvoice(bizPlain, "INV-PLAIN", {
    grand: 120_000,
    vat: 0,
    issued: "2025-05-01",
    paid: "2025-05-20",
  });
  await seedExpense(bizPlain, q1IdPlain, { amount: 5_000 });

  // --- Business B: VAT-registered, cash ---
  bizRegCash = await seedBusiness("SA Reg Cash", { vatRegistered: true, accountingMethod: "cash" });
  const regQuarters = await (
    await import("@/server/tax-quarters")
  ).ensureTaxQuartersForYear(ownerId, bizRegCash, TAX_YEAR);
  q1Id = regQuarters[0].id;
  await seedInvoice(bizRegCash, "INV-REG", {
    grand: 120_000,
    vat: 20_000,
    issued: "2025-05-01",
    paid: "2025-05-20",
  });
  // Credit note raised in Q1 against the paid invoice (no paidAt of its own).
  await seedInvoice(bizRegCash, "CN-REG", {
    grand: 10_000,
    vat: 1_667,
    issued: "2025-06-01",
    type: "CREDIT_NOTE",
  });
  await seedBill(bizRegCash, { vat: 5_000, issued: "2025-05-15" });
  await seedExpense(bizRegCash, q1Id, { amount: 12_000, vat: 2_000, vatRateBp: 2_000, reclaimable: true });

  // --- Business C: VAT-registered, accruals ---
  bizRegAccruals = await seedBusiness("SA Reg Accruals", {
    vatRegistered: true,
    accountingMethod: "accruals",
  });
  const accQuarters = await (
    await import("@/server/tax-quarters")
  ).ensureTaxQuartersForYear(ownerId, bizRegAccruals, TAX_YEAR);
  await seedInvoice(bizRegAccruals, "INV-ACC", {
    grand: 120_000,
    vat: 20_000,
    issued: "2025-05-01",
    paid: "2025-05-20",
  });
  await seedInvoice(bizRegAccruals, "CN-ACC", {
    grand: 10_000,
    vat: 1_667,
    issued: "2025-06-01",
    type: "CREDIT_NOTE",
  });
  await seedExpense(bizRegAccruals, accQuarters[0].id, {
    amount: 12_000,
    vat: 2_000,
    vatRateBp: 2_000,
    reclaimable: true,
  });

  // --- Business D: registered, cash, net repayment ---
  bizRepayment = await seedBusiness("SA Repay", { vatRegistered: true, accountingMethod: "cash" });
  const repayQuarters = await (
    await import("@/server/tax-quarters")
  ).ensureTaxQuartersForYear(ownerId, bizRepayment, TAX_YEAR);
  q1IdRepayment = repayQuarters[0].id;
  await seedInvoice(bizRepayment, "INV-REPAY", {
    grand: 12_000,
    vat: 2_000,
    issued: "2025-05-01",
    paid: "2025-05-20",
  });
  await seedBill(bizRepayment, { vat: 5_000, issued: "2025-05-15" });
  await seedExpense(bizRepayment, q1IdRepayment, {
    amount: 6_000,
    vat: 1_000,
    vatRateBp: 2_000,
    reclaimable: true,
  });
});

afterAll(async () => {
  await db.businessExpense.deleteMany({ where: { businessId: { in: [bizPlain, bizRegCash, bizRegAccruals, bizRepayment] } } });
  await db.supplierBill.deleteMany({ where: { businessId: { in: [bizPlain, bizRegCash, bizRegAccruals, bizRepayment] } } });
  await db.invoice.deleteMany({ where: { businessId: { in: [bizPlain, bizRegCash, bizRegAccruals, bizRepayment] } } });
  await db.businessSettings.deleteMany({ where: { businessId: { in: [bizPlain, bizRegCash, bizRegAccruals, bizRepayment] } } });
  await db.business.deleteMany({ where: { id: { in: [bizPlain, bizRegCash, bizRegAccruals, bizRepayment] } } });
  await db?.$disconnect();
  testDb.teardown();
});

// ---------------------------------------------------------------------------
// buildSelfAssessment — VAT treatment
// ---------------------------------------------------------------------------

describe("buildSelfAssessment (VAT treatment)", () => {
  it("unregistered cash business keeps legacy figures (zero-change guarantee)", async () => {
    const r = await sa.buildSelfAssessment(bizPlain, TAX_YEAR, "cash");

    expect(r.isVatRegistered).toBe(false);
    expect(r.turnoverPence).toBe(120_000); // gross, no VAT in the data
    expect(r.vatAdjustmentPence).toBe(0);
    expect(r.vatAdjustmentKind).toBeNull();
    expect(r.expenseVatReclaimedPence).toBe(0);
    expect(r.totalExpensesPence).toBe(5_000);
    expect(r.netProfitPence).toBe(115_000);
    // No box-30 fold and no other-income row with an amount
    expect(r.sa103Boxes.find((b) => b.boxNumber === "30")).toBeUndefined();
    expect(r.otherBusinessIncomePence).toBe(0);
  });

  it("registered cash business: gross turnover, CN on issue, box-30 net VAT", async () => {
    const r = await sa.buildSelfAssessment(bizRegCash, TAX_YEAR, "cash");

    expect(r.isVatRegistered).toBe(true);
    // Invoice £1200 − CN £100 (dated by issue) = £1100
    expect(r.turnoverPence).toBe(110_000);

    // getNetVatPosition (single source, matches the VAT page / computeVat):
    // output = sales only 20000; CN line VAT is negated on the purchase side,
    // so input = 5000 (bills) + 2000 (expenses) − 1667 (CN) = 5333.
    // net = 14667 → expense (box 30).
    expect(r.vatAdjustmentPence).toBe(14_667);
    expect(r.vatAdjustmentKind).toBe("expense");
    expect(r.expenseVatReclaimedPence).toBe(2_000);

    // Total expenses = £120 expense + £146.67 net VAT
    expect(r.totalExpensesPence).toBe(12_000 + 14_667);
    expect(r.netProfitPence).toBe(110_000 - (12_000 + 14_667));

    // Box 30 carries the net VAT; box 32 includes it
    const box30 = r.sa103Boxes.find((b) => b.boxNumber === "30");
    expect(box30?.amountPence).toBe(14_667);
    const box32 = r.sa103Boxes.find((b) => b.boxNumber === "32");
    expect(box32?.amountPence).toBe(12_000 + 14_667);
    const box9 = r.sa103Boxes.find((b) => b.boxNumber === "9");
    expect(box9?.amountPence).toBe(110_000);
    const box36 = r.sa103Boxes.find((b) => b.boxNumber === "36");
    expect(box36?.amountPence).toBe(r.netProfitPence);
  });

  it("registered accruals business: net-of-VAT turnover, no box-30 line", async () => {
    const r = await sa.buildSelfAssessment(bizRegAccruals, TAX_YEAR, "accruals");

    expect(r.isVatRegistered).toBe(true);
    // (120000−20000) − (10000−1667) = 100000 − 8333 = 91667
    expect(r.turnoverPence).toBe(91_667);
    expect(r.vatAdjustmentPence).toBe(0);
    expect(r.vatAdjustmentKind).toBeNull();

    // Deductible expense = gross − reclaimable VAT
    expect(r.totalExpensesPence).toBe(10_000);
    expect(r.expenseVatReclaimedPence).toBe(2_000);
    expect(r.netProfitPence).toBe(81_667);
    // Accruals never folds a net VAT line into box 30
    expect(r.sa103Boxes.find((b) => b.boxNumber === "30")).toBeUndefined();
  });

  it("registered cash business with a net repayment adds other business income (box 16)", async () => {
    const r = await sa.buildSelfAssessment(bizRepayment, TAX_YEAR, "cash");

    expect(r.isVatRegistered).toBe(true);
    // output 2000; input 5000 (bills) + 1000 (expenses) = 6000 → net −4000
    expect(r.vatAdjustmentPence).toBe(-4_000);
    expect(r.vatAdjustmentKind).toBe("income");
    expect(r.otherBusinessIncomePence).toBe(4_000);

    const box101 = r.sa103Boxes.find((b) => b.boxNumber === "10.1");
    expect(box101?.amountPence).toBe(4_000);

    // Total expenses: no VAT expense; turnover gross
    expect(r.totalExpensesPence).toBe(6_000);
    expect(r.netProfitPence).toBe(12_000 + 4_000 - 6_000);
    // No box-30 fold for a repayment
    expect(r.sa103Boxes.find((b) => b.boxNumber === "30")).toBeUndefined();
  });

  it("exposes the same net VAT position as the VAT page source of truth", async () => {
    const { getNetVatPosition } = await import("@/server/vat");
    const { getTaxYearRange } = await import("@/server/mileage");
    const { start, end } = getTaxYearRange(TAX_YEAR);
    const net = await getNetVatPosition(bizRegCash, start, end);
    const r = await sa.buildSelfAssessment(bizRegCash, TAX_YEAR, "cash");
    expect(r.vatAdjustmentPence).toBe(net.netVatDuePence);
  });
});
