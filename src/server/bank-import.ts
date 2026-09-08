import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { requireBusinessId } from "@/server/business-id";
import { computePaymentStatus } from "@/server/invoices";
import { parseBankCsv } from "@/lib/csv-bank";
import { log } from "@/lib/log";
import { writeAudit } from "@/server/audit";

// ---------------------------------------------------------------------------
// Bank Import & Reconciliation
//
// Import CSV bank statements, list transactions, and match them to invoices
// or expenses. Matching a bank transaction to an invoice auto-creates an
// InvoicePayment and marks the invoice as paid (core reconciliation loop).
// Money convention: all amounts in integer pence.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BankImportDto {
  id: string;
  businessId: string;
  originalFilename: string;
  transactionCount: number;
  matchedCount: number;
  createdAt: string;
}

export interface BankTransactionDto {
  id: string;
  bankImportId: string;
  date: string;
  description: string;
  amountPence: number;
  reference: string | null;
  status: string;
  matchedExpenseId: string | null;
  matchedInvoiceId: string | null;
  matchedAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeImport(row: {
  id: string;
  businessId: string;
  originalFilename: string;
  transactionCount: number;
  matchedCount: number;
  createdAt: Date;
}): BankImportDto {
  return {
    id: row.id,
    businessId: row.businessId,
    originalFilename: row.originalFilename,
    transactionCount: row.transactionCount,
    matchedCount: row.matchedCount,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeTransaction(row: {
  id: string;
  bankImportId: string;
  date: Date;
  description: string;
  amountPence: bigint;
  reference: string | null;
  status: string;
  matchedExpenseId: string | null;
  matchedInvoiceId: string | null;
  matchedAt: Date | null;
  createdAt: Date;
}): BankTransactionDto {
  return {
    id: row.id,
    bankImportId: row.bankImportId,
    date: row.date.toISOString(),
    description: row.description,
    amountPence: Number(row.amountPence),
    reference: row.reference,
    status: row.status,
    matchedExpenseId: row.matchedExpenseId,
    matchedInvoiceId: row.matchedInvoiceId,
    matchedAt: row.matchedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Import a CSV bank statement. Parses the CSV and creates BankImport +
 * BankTransaction records in a single transaction.
 */
export async function importCsv(
  ownerId: string,
  filename: string,
  csvText: string,
): Promise<BankImportDto> {
  const businessId = await requireBusinessId(ownerId);

  const parsed = parseBankCsv(csvText);

  if (parsed.errors.length > 0 && parsed.rows.length === 0) {
    throw new ApiError(`CSV parsing failed: ${parsed.errors[0].message}`, 400);
  }

  const MAX_BANK_CSV_ROWS = 10_000;
  if (parsed.rows.length > MAX_BANK_CSV_ROWS) {
    throw new ApiError(`CSV too large: ${parsed.rows.length} rows (max ${MAX_BANK_CSV_ROWS})`, 400);
  }

  const import_ = await db.$transaction(async (tx) => {
    const bankImport = await tx.bankImport.create({
      data: {
        businessId,
        filename: `${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
        originalFilename: filename,
        transactionCount: parsed.rows.length,
        matchedCount: 0,
      },
    });

    if (parsed.rows.length > 0) {
      await tx.bankTransaction.createMany({
        data: parsed.rows.map((row) => ({
          bankImportId: bankImport.id,
          businessId,
          date: new Date(`${row.date}T00:00:00`),
          description: row.description,
          amountPence: BigInt(row.amountPence),
          reference: row.reference || null,
          status: "UNMATCHED" as const,
        })),
      });
    }

    return bankImport;
  });

  log("info", "bank_import.created", {
    businessId,
    importId: import_.id,
    filename,
    transactionCount: parsed.rows.length,
    parseErrors: parsed.errors.length,
  });

  await writeAudit({
    action: "bank_import.create",
    businessId,
    userId: ownerId,
    metadata: {
      importId: import_.id,
      filename,
      transactionCount: parsed.rows.length,
    },
  });

  return serializeImport(import_);
}

/**
 * List past imports for a business.
 */
export async function listImports(ownerId: string): Promise<BankImportDto[]> {
  const businessId = await requireBusinessId(ownerId);

  const rows = await db.bankImport.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeImport);
}

/**
 * Get a single import by ID (tenant-scoped).
 */
export async function getImport(
  ownerId: string,
  importId: string,
): Promise<BankImportDto & { transactions: BankTransactionDto[] }> {
  const businessId = await requireBusinessId(ownerId);

  const import_ = await db.bankImport.findFirst({
    where: { id: importId, businessId },
    include: {
      transactions: { orderBy: { date: "asc" } },
    },
  });
  if (!import_) throw new ApiError("Bank import not found", 404);

  return {
    ...serializeImport(import_),
    transactions: import_.transactions.map(serializeTransaction),
  };
}

/**
 * List transactions for a business, optionally filtered by status.
 */
export async function listTransactions(
  ownerId: string,
  opts?: { status?: string; importId?: string },
): Promise<BankTransactionDto[]> {
  const businessId = await requireBusinessId(ownerId);

  const where: Record<string, unknown> = { businessId };
  if (opts?.status) where.status = opts.status;
  if (opts?.importId) where.bankImportId = opts.importId;

  const rows = await db.bankTransaction.findMany({
    where,
    orderBy: { date: "desc" },
  });

  return rows.map(serializeTransaction);
}

/**
 * Match a bank transaction to an expense.
 */
export async function matchTransactionToExpense(
  ownerId: string,
  transactionId: string,
  expenseId: string,
): Promise<BankTransactionDto> {
  const businessId = await requireBusinessId(ownerId);

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status === "MATCHED") throw new ApiError("Transaction is already matched", 409);

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
  });
  if (!expense) throw new ApiError("Expense not found", 404);

  const updated = await db.bankTransaction.update({
    where: { id: transactionId },
    data: {
      status: "MATCHED",
      matchedExpenseId: expenseId,
      matchedAt: new Date(),
    },
  });

  // Update the import's matched count
  await db.bankImport.update({
    where: { id: tx.bankImportId },
    data: { matchedCount: { increment: 1 } },
  });

  await writeAudit({
    action: "bank_transaction.match_expense",
    businessId,
    userId: ownerId,
    metadata: { transactionId, expenseId },
  });

  return serializeTransaction(updated);
}

/**
 * Match a bank transaction to an invoice. Auto-creates an InvoicePayment
 * and updates the invoice status (core reconciliation loop).
 */
export async function matchTransactionToInvoice(
  ownerId: string,
  transactionId: string,
  invoiceId: string,
): Promise<BankTransactionDto> {
  const businessId = await requireBusinessId(ownerId);

  const bankTx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!bankTx) throw new ApiError("Bank transaction not found", 404);
  if (bankTx.status === "MATCHED") throw new ApiError("Transaction is already matched", 409);

  const amountPence = Number(bankTx.amountPence);
  if (amountPence <= 0) {
    throw new ApiError("Only incoming payments (credits) can be matched to invoices", 400);
  }

  // Create the InvoicePayment and update invoice status in a transaction
  await db.$transaction(async (tx) => {
    // Re-read bank tx inside transaction to guard against concurrent matching
    const freshBankTx = await tx.bankTransaction.findFirst({ where: { id: transactionId } });
    if (!freshBankTx) throw new ApiError("Bank transaction not found", 404);
    if (freshBankTx.status === "MATCHED") throw new ApiError("Transaction is already matched", 409);

    // Re-read invoice inside transaction to guard against concurrent payments
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, businessId },
    });
    if (!invoice) throw new ApiError("Invoice not found", 404);
    if (invoice.type === "CREDIT_NOTE") throw new ApiError("Cannot match to a credit note", 409);
    if (invoice.status === "VOID" || invoice.status === "DRAFT") {
      throw new ApiError("Cannot match to a void or draft invoice", 409);
    }
    if (invoice.status === "PAID") throw new ApiError("Invoice is already fully paid", 409);

    // Generate payment reference
    const business = await tx.business.findFirst({ where: { id: businessId }, select: { paymentSeq: true } });
    if (!business) throw new ApiError("Business not found", 404);
    const nextSeq = business.paymentSeq + 1;
    const paymentRef = `PAY-${String(nextSeq).padStart(5, "0")}-${bankTx.date.getFullYear()}`;
    await tx.business.update({ where: { id: businessId }, data: { paymentSeq: nextSeq } });

    await tx.invoicePayment.create({
      data: {
        invoiceId,
        businessId,
        amountPence: BigInt(amountPence),
        paymentRef,
        method: "BACS",
        reference: bankTx.reference ?? `Bank import ${bankTx.description}`.substring(0, 120),
        notes: `Matched from bank transaction on ${bankTx.date.toISOString().split("T")[0]}`,
        receivedAt: bankTx.date,
        recordedById: ownerId,
      },
    });

    // Recalculate invoice status
    const grand = Number(invoice.grandTotalPence ?? 0);
    const allPayments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = allPayments.filter((p) => p.status !== "BOUNCED").reduce((acc, p) => acc + Number(p.amountPence), 0);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, bankTx.date, invoice.dueAt);

    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status,
        paidAt,
        updatedByUserId: ownerId,
      },
    });

    // Mark the bank transaction as matched
    await tx.bankTransaction.update({
      where: { id: transactionId },
      data: {
        status: "MATCHED",
        matchedInvoiceId: invoiceId,
        matchedAt: new Date(),
      },
    });

    // Update import matched count
    await tx.bankImport.update({
      where: { id: bankTx.bankImportId },
      data: { matchedCount: { increment: 1 } },
    });
  });

  await writeAudit({
    action: "bank_transaction.match_invoice",
    businessId,
    userId: ownerId,
    metadata: { transactionId, invoiceId, amountPence },
  });

  // Re-fetch the updated transaction
  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/**
 * Unmatch a bank transaction. If it was matched to an invoice, deletes the
 * associated InvoicePayment and recalculates invoice status.
 */
export async function unmatchTransaction(
  ownerId: string,
  transactionId: string,
): Promise<BankTransactionDto> {
  const businessId = await requireBusinessId(ownerId);

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status === "UNMATCHED") throw new ApiError("Transaction is not matched", 409);

  await db.$transaction(async (prismaTx) => {
    // If matched to an invoice, delete the associated payment and recalculate status
    if (tx.matchedInvoiceId) {
      // Find the payment that was created for this match
      const payment = await prismaTx.invoicePayment.findFirst({
        where: {
          invoiceId: tx.matchedInvoiceId,
          businessId,
          reference: { contains: tx.id.substring(0, 8) },
        },
      });

      // If we can't find by reference, find the most recent payment matching the amount/date
      const paymentToDelete = payment ?? await prismaTx.invoicePayment.findFirst({
        where: {
          invoiceId: tx.matchedInvoiceId,
          businessId,
          amountPence: tx.amountPence,
          receivedAt: tx.date,
        },
        orderBy: { createdAt: "desc" },
      });

      if (paymentToDelete) {
        await prismaTx.invoicePayment.delete({ where: { id: paymentToDelete.id } });

        // Recalculate invoice status
        const inv = await prismaTx.invoice.findFirst({ where: { id: tx.matchedInvoiceId, businessId } });
        if (inv) {
          const grand = Number(inv.grandTotalPence ?? 0);
          const payments = await prismaTx.invoicePayment.findMany({ where: { invoiceId: tx.matchedInvoiceId } });
          const totalPaid = payments.filter((p) => p.status !== "BOUNCED").reduce((acc, p) => acc + Number(p.amountPence), 0);
          const { status, paidAt } = computePaymentStatus(grand, totalPaid, null, inv.dueAt);

          await prismaTx.invoice.update({
            where: { id: tx.matchedInvoiceId },
            data: {
              status,
              paidAt,
              updatedByUserId: ownerId,
            },
          });
        }
      }
    }

    // Unmatch the transaction
    await prismaTx.bankTransaction.update({
      where: { id: transactionId },
      data: {
        status: "UNMATCHED",
        matchedExpenseId: null,
        matchedInvoiceId: null,
        matchedAt: null,
      },
    });

    // Decrement the import's matched count
    await prismaTx.bankImport.update({
      where: { id: tx.bankImportId },
      data: { matchedCount: { decrement: 1 } },
    });
  });

  await writeAudit({
    action: "bank_transaction.unmatch",
    businessId,
    userId: ownerId,
    metadata: { transactionId },
  });

  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/**
 * Get the count of unmatched transactions for the dashboard card.
 */
export async function getUnmatchedCount(ownerId: string): Promise<number> {
  const businessId = await requireBusinessId(ownerId);

  return db.bankTransaction.count({
    where: { businessId, status: "UNMATCHED" },
  });
}

/**
 * Suggest matches for a bank transaction — finds invoices by amount within
 * a tolerance window.
 */
export async function suggestMatches(
  ownerId: string,
  transactionId: string,
): Promise<{ invoices: Array<{ id: string; invoiceNumber: string; title: string; grandTotalPence: number; clientName: string | null }>; expenses: Array<{ id: string; description: string; amountPence: number; date: string }> }> {
  const businessId = await requireBusinessId(ownerId);

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);

  const amountPence = Number(tx.amountPence);
  const tolerance = Math.max(Math.abs(amountPence) * 0.05, 100); // 5% or £1 minimum

  // Find matching invoices (amount within tolerance, not fully paid, not draft/void)
  const invoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
      grandTotalPence: {
        gte: BigInt(amountPence - tolerance),
        lte: BigInt(amountPence + tolerance),
      },
    },
    include: { client: { select: { name: true } } },
    orderBy: { issuedAt: "desc" },
    take: 10,
  });

  // Find matching expenses
  const expenses = await db.businessExpense.findMany({
    where: {
      businessId,
      amountPence: {
        gte: BigInt(amountPence - tolerance),
        lte: BigInt(amountPence + tolerance),
      },
    },
    orderBy: { date: "desc" },
    take: 10,
  });

  return {
    invoices: invoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      title: inv.title,
      grandTotalPence: Number(inv.grandTotalPence ?? 0),
      clientName: inv.client?.name ?? null,
    })),
    expenses: expenses.map((exp) => ({
      id: exp.id,
      description: exp.description,
      amountPence: Number(exp.amountPence),
      date: exp.date.toISOString().split("T")[0],
    })),
  };
}

/**
 * Bulk match transactions by amount — matches all unmatched transactions to
 * their best invoice match (exact amount).
 */
export async function bulkMatchByAmount(
  ownerId: string,
): Promise<{ matched: number; skipped: number }> {
  const businessId = await requireBusinessId(ownerId);

  const unmatched = await db.bankTransaction.findMany({
    where: { businessId, status: "UNMATCHED" },
    orderBy: { date: "asc" },
  });

  let matched = 0;
  let skipped = 0;

  for (const tx of unmatched) {
    const amountPence = Number(tx.amountPence);
    if (amountPence <= 0) {
      skipped++;
      continue; // Only match incoming payments
    }

    // Find an exact amount match
    const invoice = await db.invoice.findFirst({
      where: {
        businessId,
        type: "INVOICE",
        status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
        grandTotalPence: BigInt(amountPence),
      },
    });

    if (invoice) {
      try {
        await matchTransactionToInvoice(ownerId, tx.id, invoice.id);
        matched++;
      } catch {
        skipped++;
      }
    } else {
      skipped++;
    }
  }

  return { matched, skipped };
}
