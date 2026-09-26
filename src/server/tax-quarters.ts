import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { saveAttachmentFile, deleteAttachmentFile } from "@/server/storage";
import { log } from "@/lib/log";
import { sniffMimeType } from "@/server/receipts";
import { getBusinessWithSettings } from "@/server/businesses";
import type { TaxQuarterStatus } from "@prisma/client";

// ---------------------------------------------------------------------------
// HMRC UK tax year: runs 6 April → 5 April.
// Q1: 6 Apr – 5 Jul, Q2: 6 Jul – 5 Oct, Q3: 6 Oct – 5 Jan, Q4: 6 Jan – 5 Apr.
// Deadlines: 31 Jul, 31 Oct, 31 Jan, 30 Apr.
// ---------------------------------------------------------------------------

interface QuarterDef {
  quarter: number;
  startDate: Date;
  endDate: Date;
  deadline: Date;
}

export function taxYearStart(taxYear: number): Date {
  return new Date(taxYear - 1, 3, 6); // 6 April of previous calendar year
}

export function taxYearEnd(taxYear: number): Date {
  return new Date(taxYear, 3, 5); // 5 April of the tax year
}

export function quarterDefinitions(taxYear: number): QuarterDef[] {
  return [
    {
      quarter: 1,
      startDate: new Date(taxYear - 1, 3, 6),
      endDate: new Date(taxYear - 1, 6, 5),
      deadline: new Date(taxYear - 1, 6, 31),
    },
    {
      quarter: 2,
      startDate: new Date(taxYear - 1, 6, 6),
      endDate: new Date(taxYear - 1, 9, 5),
      deadline: new Date(taxYear - 1, 9, 31),
    },
    {
      quarter: 3,
      startDate: new Date(taxYear - 1, 9, 6),
      endDate: new Date(taxYear, 0, 5),
      deadline: new Date(taxYear, 0, 31),
    },
    {
      quarter: 4,
      startDate: new Date(taxYear, 0, 6),
      endDate: new Date(taxYear, 3, 5), // 5 April
      deadline: new Date(taxYear, 3, 30),
    },
  ];
}

/**
 * Determine the current UK tax year and quarter based on today's date.
 */
export function currentTaxYearAndQuarter(now: Date = new Date()): {
  taxYear: number;
  quarter: number;
} {
  const month = now.getMonth(); // 0-indexed
  const day = now.getDate();

  // Tax year starts 6 April. If we're before 6 April, we're in the previous tax year.
  const calendarYear = now.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  const taxYear = isBeforeApril6 ? calendarYear : calendarYear + 1;

  // Determine quarter within the tax year
  const quarters = quarterDefinitions(taxYear);
  for (const q of quarters) {
    if (now >= q.startDate && now <= q.endDate) {
      return { taxYear, quarter: q.quarter };
    }
  }
  // Fallback: if exactly on a boundary, return Q4
  return { taxYear, quarter: 4 };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

export async function getHmrcCategories() {
  return db.hmrcExpenseCategory.findMany({ orderBy: { name: "asc" } });
}

export async function ensureTaxQuartersForYear(ownerId: string, businessId: string, taxYear: number) {

  const quarters = quarterDefinitions(taxYear);
  const results = [];

  for (const q of quarters) {
    const existing = await db.taxQuarter.findUnique({
      where: { businessId_taxYear_quarter: { businessId, taxYear, quarter: q.quarter } },
      include: { _count: { select: { expenses: true } } },
    });
    if (existing) {
      results.push(existing);
    } else {
      const created = await db.taxQuarter.create({
        data: {
          businessId,
          taxYear,
          quarter: q.quarter,
          startDate: q.startDate,
          endDate: q.endDate,
          deadline: q.deadline,
          status: q.quarter === 1 ? "CURRENT" : "OPEN",
        },
        include: { _count: { select: { expenses: true } } },
      });
      results.push(created);
    }
  }

  return results;
}

export async function listTaxQuarters(ownerId: string, businessId: string, taxYear?: number) {

  const where: Record<string, unknown> = { businessId };
  if (taxYear) where.taxYear = taxYear;

  return db.taxQuarter.findMany({
    where,
    orderBy: [{ taxYear: "desc" }, { quarter: "asc" }],
    include: { _count: { select: { expenses: true } } },
  });
}

export async function updateTaxQuarterStatus(ownerId: string, businessId: string, quarterId: string, status: TaxQuarterStatus) {

  const quarter = await db.taxQuarter.findFirst({
    where: { id: quarterId, businessId },
  });
  if (!quarter) throw new ApiError("Tax quarter not found", 404);

  return db.taxQuarter.update({
    where: { id: quarterId },
    data: { status },
  });
}

export async function getCategoryMappings(ownerId: string, businessId: string) {

  return db.lineItemCategoryMapping.findMany({
    where: { businessId },
    include: { hmrcCategory: true },
  });
}

export async function upsertCategoryMapping(
  ownerId: string,
  businessId: string,
  lineItemCategoryId: string,
  hmrcCategoryId: string,
) {

  // Verify the HMRC category exists
  const hmrcCat = await db.hmrcExpenseCategory.findUnique({ where: { id: hmrcCategoryId } });
  if (!hmrcCat) throw new ApiError("HMRC category not found", 404);

  const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });

  return db.lineItemCategoryMapping.upsert({
    where: { businessId_lineItemCategoryId: { businessId, lineItemCategoryId } },
    create: { businessId, organizationId: biz?.organizationId ?? "", lineItemCategoryId, hmrcCategoryId },
    update: { hmrcCategoryId },
  });
}

export async function deleteCategoryMapping(ownerId: string, businessId: string, lineItemCategoryId: string) {

  const mapping = await db.lineItemCategoryMapping.findFirst({
    where: { businessId, lineItemCategoryId },
  });
  if (!mapping) throw new ApiError("Category mapping not found", 404);

  await db.lineItemCategoryMapping.delete({ where: { id: mapping.id } });
}

/**
 * Compute annual turnover from invoice income and determine which HMRC
 * self-employment form the business needs (SA103S < £90k, SA103F ≥ £90k).
 *
 * Uses two aggregate queries over the tax-year range instead of building the
 * full year-to-date summary — same result (distributions preserve invoice
 * totals), but a handful of round trips instead of ~85, which is what timed
 * out the cross-browser e2e suite on CI runners.
 */
export async function computeTurnoverAndForm(
  ownerId: string,
  businessId: string,
  taxYear: number,
): Promise<{ turnoverPence: number; detectedForm: "SA103S" | "SA103F" }> {
  const business = await getBusinessWithSettings(ownerId, businessId);
  const accountingMethod = business?.settings?.accountingMethod ?? "cash";
  const dateField = accountingMethod === "cash" ? "paidAt" : "issuedAt";
  const range = { gte: taxYearStart(taxYear), lte: taxYearEnd(taxYear) };

  const [invoices, creditNotes] = await Promise.all([
    db.invoice.aggregate({
      where: {
        businessId,
        type: "INVOICE",
        status: { notIn: ["VOID", "DRAFT"] },
        grandTotalPence: { gt: 0 },
        ...(dateField === "paidAt" ? { paidAt: range } : { issuedAt: range }),
      },
      _sum: { grandTotalPence: true },
    }),
    db.invoice.aggregate({
      where: {
        businessId,
        type: "CREDIT_NOTE",
        status: { notIn: ["VOID"] },
        ...(dateField === "paidAt" ? { paidAt: range } : { issuedAt: range }),
      },
      _sum: { grandTotalPence: true },
    }),
  ]);

  const turnoverPence =
    Number(invoices._sum.grandTotalPence ?? 0) - Number(creditNotes._sum.grandTotalPence ?? 0);
  const detectedForm = turnoverPence >= 90_000_00 ? "SA103F" : "SA103S";
  return { turnoverPence, detectedForm };
}

// ---------------------------------------------------------------------------
// Expense CRUD
// ---------------------------------------------------------------------------

function serializeExpense(expense: {
  id: string;
  businessId: string;
  taxQuarterId: string;
  hmrcCategoryId: string;
  date: Date;
  description: string;
  amountPence: bigint;
  receiptPath: string | null;
  createdAt: Date;
  updatedAt: Date;
  hmrcCategory: { id: string; name: string; code: string; isDefault: boolean; createdAt: Date };
}) {
  return {
    ...expense,
    amountPence: Number(expense.amountPence),
  };
}

export async function listExpenses(ownerId: string, businessId: string, quarterId: string) {

  const quarter = await db.taxQuarter.findFirst({
    where: { id: quarterId, businessId },
  });
  if (!quarter) throw new ApiError("Tax quarter not found", 404);

  const expenses = await db.businessExpense.findMany({
    where: { taxQuarterId: quarterId },
    include: { hmrcCategory: true },
    orderBy: { date: "asc" },
  });
  return expenses.map(serializeExpense);
}

export async function createExpense(
  ownerId: string,
  businessId: string,
  data: {
    taxQuarterId: string;
    hmrcCategoryId: string;
    date: Date;
    description: string;
    amountPence: bigint;
    receiptPath?: string;
  },
) {

  const quarter = await db.taxQuarter.findFirst({
    where: { id: data.taxQuarterId, businessId },
  });
  if (!quarter) throw new ApiError("Tax quarter not found", 404);
  if (quarter.status === "CLOSED" || quarter.status === "SUBMITTED") {
    throw new ApiError("Cannot add expenses to a closed or submitted quarter", 400);
  }

  // Verify HMRC category exists
  const hmrcCat = await db.hmrcExpenseCategory.findUnique({ where: { id: data.hmrcCategoryId } });
  if (!hmrcCat) throw new ApiError("HMRC category not found", 404);

  // Verify date falls within the quarter
  if (data.date < quarter.startDate || data.date > quarter.endDate) {
    throw new ApiError("Expense date must fall within the quarter dates", 400);
  }

  const created = await db.businessExpense.create({
    data: {
      businessId,
      taxQuarterId: data.taxQuarterId,
      hmrcCategoryId: data.hmrcCategoryId,
      date: data.date,
      description: data.description.trim(),
      amountPence: data.amountPence,
      receiptPath: data.receiptPath ?? null,
    },
    include: { hmrcCategory: true },
  });
  return serializeExpense(created);
}

export async function updateExpense(
  businessId: string,
  expenseId: string,
  data: {
    hmrcCategoryId?: string;
    date?: Date;
    description?: string;
    amountPence?: bigint;
    receiptPath?: string | null;
  },
) {
  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
    include: { taxQuarter: true },
  });
  if (!expense) throw new ApiError("Expense not found", 404);
  if (expense.taxQuarter.status === "CLOSED" || expense.taxQuarter.status === "SUBMITTED") {
    throw new ApiError("Cannot edit expenses in a closed or submitted quarter", 400);
  }

  // If changing quarter, verify new quarter
  if (data.hmrcCategoryId) {
    const hmrcCat = await db.hmrcExpenseCategory.findUnique({ where: { id: data.hmrcCategoryId } });
    if (!hmrcCat) throw new ApiError("HMRC category not found", 404);
  }

  const updateData: Record<string, unknown> = {};
  if (data.hmrcCategoryId) updateData.hmrcCategoryId = data.hmrcCategoryId;
  if (data.date) updateData.date = data.date;
  if (data.description) updateData.description = data.description.trim();
  if (data.amountPence !== undefined) updateData.amountPence = data.amountPence;
  if (data.receiptPath !== undefined) updateData.receiptPath = data.receiptPath;

  const updated = await db.businessExpense.update({
    where: { id: expenseId },
    data: updateData,
    include: { hmrcCategory: true },
  });
  return serializeExpense(updated);
}

export async function deleteExpense(businessId: string, expenseId: string) {
  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
    include: { taxQuarter: true },
  });
  if (!expense) throw new ApiError("Expense not found", 404);
  if (expense.taxQuarter.status === "CLOSED" || expense.taxQuarter.status === "SUBMITTED") {
    throw new ApiError("Cannot delete expenses in a closed or submitted quarter", 400);
  }

  await db.businessExpense.delete({ where: { id: expenseId } });
}

// ---------------------------------------------------------------------------
// Receipt upload (GDPR-compliant local storage)
// ---------------------------------------------------------------------------

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function uploadReceipt(
  businessId: string,
  expenseId: string,
  filename: string,
  _contentType: string,
  buffer: Buffer,
) {
  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new ApiError("Receipt too large (max 10 MB)", 413);
  }
  const detectedType = sniffMimeType(buffer);
  if (!detectedType || !ALLOWED_TYPES.has(detectedType)) {
    throw new ApiError("Only JPG, PNG, WebP and PDF receipts are accepted", 400);
  }

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
    include: { taxQuarter: true },
  });
  if (!expense) throw new ApiError("Expense not found", 404);
  if (expense.taxQuarter.status === "CLOSED" || expense.taxQuarter.status === "SUBMITTED") {
    throw new ApiError("Cannot modify expenses in a closed or submitted quarter", 400);
  }

  // Delete old receipt if exists
  if (expense.receiptPath) {
    await deleteAttachmentFile(expense.receiptPath).catch((e) => log("warn", "fire_and_forget.exp_receipt_file_delete_failed", { error: e instanceof Error ? e.message : String(e) }));
  }

  const relPath = await saveAttachmentFile(businessId, `expense-${expenseId}`, filename, buffer, detectedType);

  return db.businessExpense.update({
    where: { id: expenseId },
    data: { receiptPath: relPath },
  });
}
