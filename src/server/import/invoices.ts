import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { parseMoneyToPositivePence, parseMoneyToPence, parsePercentString } from "@/lib/import-engine/amount";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schemas — minimal and full depth
// ---------------------------------------------------------------------------

export const invoiceMinimalSchema = z.object({
  client_name: z.string().optional().default(""),
  invoice_number: z.string().min(1, "Invoice number is required"),
  issue_date: z.string().min(1, "Issue date is required"),
  due_date: z.string().min(1, "Due date is required"),
  total: z.string().min(1, "Total is required"),
  status: z.string().min(1, "Status is required"),
  amount_paid: z.string().optional().default(""),
});

export const invoiceFullSchema = z.object({
  client_name: z.string().optional().default(""),
  invoice_number: z.string().min(1, "Invoice number is required"),
  issue_date: z.string().min(1, "Issue date is required"),
  due_date: z.string().min(1, "Due date is required"),
  status: z.string().min(1, "Status is required"),
  line_description: z.string().min(1, "Line description is required"),
  qty: z.string().min(1, "Quantity is required"),
  unit_cost: z.string().min(1, "Unit cost is required"),
  vat_rate: z.string().optional().default(""),
  amount_paid: z.string().optional().default(""),
});

export type InvoiceMinimalRow = z.infer<typeof invoiceMinimalSchema>;
export type InvoiceFullRow = z.infer<typeof invoiceFullSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface InvoiceImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import historical invoices from validated CSV rows.
 *
 * Two modes:
 * - **Minimal**: One row per invoice. Creates invoice with the provided total
 *   and no line items. Totals are set directly.
 * - **Full**: Multiple rows per invoice (grouped by invoice number). Creates
 *   invoice with line items and computes totals from them.
 *
 * Invoices are created with ISSUED status (historical, not editable).
 * For PAID invoices, a payment record is also created.
 * Deduplication: invoice number (case-insensitive).
 */
export async function importInvoices(
  businessId: string,
  organizationId: string,
  userId: string,
  rows: Record<string, string>[],
  depth: "minimal" | "full" = "minimal",
): Promise<InvoiceImportResult> {
  // Load existing invoice numbers for dedup
  const existing = await db.invoice.findMany({
    where: { businessId },
    select: { invoiceNumber: true },
  });
  const existingNumbers = new Set(
    existing.map((i) => i.invoiceNumber.trim().toUpperCase()),
  );

  // Pre-load clients for name → ID mapping
  const clients = await db.client.findMany({
    where: { businessId, deletedAt: null },
    select: { id: true, name: true, companyName: true },
  });
  const clientByName = new Map<string, string>();
  for (const c of clients) {
    if (c.name) clientByName.set(c.name.trim().toLowerCase(), c.id);
    if (c.companyName) clientByName.set(c.companyName.trim().toLowerCase(), c.id);
  }

  // Load business settings
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { settings: true },
  });
  const settings = biz?.settings;
  const defaultVatRateBp = settings?.vatRateBp ?? 2000;
  const defaultPaymentTerms = settings?.defaultInvoicePaymentTerms ?? "Payment due within 30 days";
  const defaultPaymentDays = settings?.defaultInvoicePaymentDays ?? 30;

  const errors: RowError[] = [];

  if (depth === "minimal") {
    return importMinimalInvoices(
      businessId,
      organizationId,
      userId,
      rows,
      existingNumbers,
      clientByName,
      defaultVatRateBp,
      defaultPaymentTerms,
      defaultPaymentDays,
      errors,
    );
  } else {
    return importFullInvoices(
      businessId,
      organizationId,
      userId,
      rows,
      existingNumbers,
      clientByName,
      defaultVatRateBp,
      defaultPaymentTerms,
      defaultPaymentDays,
      errors,
    );
  }
}

// ---------------------------------------------------------------------------
// Minimal depth — one row per invoice, no line items
// ---------------------------------------------------------------------------

async function importMinimalInvoices(
  businessId: string,
  organizationId: string,
  userId: string,
  rows: Record<string, string>[],
  existingNumbers: Set<string>,
  clientByName: Map<string, string>,
  defaultVatRateBp: number,
  defaultPaymentTerms: string,
  defaultPaymentDays: number,
  errors: RowError[],
): Promise<InvoiceImportResult> {
  const toCreate: {
    invoiceData: {
      businessId: string;
      organizationId: string;
      clientId: string | null;
      invoiceNumber: string;
      title: string;
      status: "ISSUED" | "VOID";
      type: "INVOICE";
      vatRateBp: number;
      isCisReverseCharge: boolean;
      paymentTerms: string;
      paymentDueDays: number;
      issuedAt: Date;
      dueAt: Date;
      paidAt: Date | null;
      netSubtotalPence: bigint;
      vatAmountPence: bigint;
      grandTotalPence: bigint;
      isComputed: boolean;
      createdById: string;
    };
    paymentData: {
      businessId: string;
      amountPence: bigint;
      receivedAt: Date;
      recordedById: string;
      status: string;
    } | null;
  }[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const validated = invoiceMinimalSchema.safeParse(row);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = validated.data;

    // Validate status
    const rawStatus = data.status.toUpperCase();
    // Map common status strings to our internal status
    // VOID stays VOID; everything else maps to ISSUED (historical)
    let status: "ISSUED" | "VOID";
    if (rawStatus === "VOID") {
      status = "VOID";
    } else if (["PAID", "UNPAID", "OVERDUE", "ISSUED", "SENT"].includes(rawStatus)) {
      status = "ISSUED";
    } else {
      errors.push({
        row: rowNum,
        column: "status",
        message: `"${data.status}" is not a valid status. Must be one of: Paid, Unpaid, Overdue, Issued, Sent`,
        value: data.status,
      });
      continue;
    }

    // Parse dates
    const issueDateStr = parseDate(data.issue_date);
    if (!issueDateStr) {
      errors.push({ row: rowNum, column: "issue_date", message: `"${data.issue_date}" is not a valid date`, value: data.issue_date });
      continue;
    }
    const dueDateStr = parseDate(data.due_date);
    if (!dueDateStr) {
      errors.push({ row: rowNum, column: "due_date", message: `"${data.due_date}" is not a valid date`, value: data.due_date });
      continue;
    }

    const issuedAt = new Date(issueDateStr + "T00:00:00Z");
    const dueAt = new Date(dueDateStr + "T00:00:00Z");

    // Parse total
    const totalPence = parseMoneyToPositivePence(data.total);
    if (totalPence === null || totalPence <= 0) {
      errors.push({ row: rowNum, column: "total", message: `"${data.total}" is not a valid positive amount`, value: data.total });
      continue;
    }

    // Parse amount paid
    const amountPaid = parseMoneyToPence(data.amount_paid);
    const isPaid = rawStatus === "PAID" || (amountPaid !== null && amountPaid > 0);

    // Dedup check
    const invoiceNum = data.invoice_number.trim().toUpperCase();
    if (existingNumbers.has(invoiceNum)) {
      continue;
    }
    existingNumbers.add(invoiceNum);

    // Resolve client
    let clientId: string | null = null;
    if (data.client_name) {
      const nameKey = data.client_name.trim().toLowerCase();
      clientId = clientByName.get(nameKey) ?? null;
    }

    // Calculate VAT split from total (assuming total includes VAT)
    const vatRate = defaultVatRateBp / 10000; // e.g. 0.20 for 20%
    const netSubtotal = Math.round(totalPence / (1 + vatRate));
    const vatAmount = totalPence - netSubtotal;

    // Determine paid date
    let paidAt: Date | null = null;
    if (isPaid) {
      paidAt = issuedAt; // Historical: assume paid on issue date
    }

    toCreate.push({
      invoiceData: {
        businessId,
        organizationId,
        clientId,
        invoiceNumber: invoiceNum,
        title: data.client_name?.trim() || "Imported invoice",
        status,
        type: "INVOICE",
        vatRateBp: defaultVatRateBp,
        isCisReverseCharge: false,
        paymentTerms: defaultPaymentTerms,
        paymentDueDays: defaultPaymentDays,
        issuedAt,
        dueAt,
        paidAt,
        netSubtotalPence: BigInt(netSubtotal),
        vatAmountPence: BigInt(vatAmount),
        grandTotalPence: BigInt(totalPence),
        isComputed: false, // Historical: totals set directly, never recalculated
        createdById: userId,
      },
      paymentData: isPaid
        ? {
            businessId,
            amountPence: BigInt(totalPence),
            receivedAt: paidAt!,
            recordedById: userId,
            status: "CLEARED",
          }
        : null,
    });
  }

  // Create invoices + payments in a transaction
  let imported = 0;
  for (const item of toCreate) {
    await db.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({ data: item.invoiceData });
      if (item.paymentData) {
        await tx.invoicePayment.create({
          data: {
            invoiceId: invoice.id,
            ...item.paymentData,
          },
        });
      }
    });
    imported++;
  }

  return {
    imported,
    skippedExisting: 0,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Full depth — multi-row per invoice with line items
// ---------------------------------------------------------------------------

async function importFullInvoices(
  businessId: string,
  organizationId: string,
  userId: string,
  rows: Record<string, string>[],
  existingNumbers: Set<string>,
  clientByName: Map<string, string>,
  defaultVatRateBp: number,
  defaultPaymentTerms: string,
  defaultPaymentDays: number,
  errors: RowError[],
): Promise<InvoiceImportResult> {
  // Group rows by invoice number
  const grouped = new Map<string, Record<string, string>[]>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const validated = invoiceFullSchema.safeParse(row);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = validated.data;
    const invoiceNum = data.invoice_number.trim().toUpperCase();
    if (!grouped.has(invoiceNum)) {
      grouped.set(invoiceNum, []);
    }
    grouped.get(invoiceNum)!.push(row);
  }

  const invoicesToCreate: {
    invoiceData: Parameters<typeof db.invoice.create>[0]["data"];
    lineItems: {
      description: string;
      quantity: number;
      unit: string;
      unitCostPence: bigint;
      vatRateBp: number;
      sortOrder: number;
      isManual: boolean;
      isConfirmed: boolean;
    }[];
    paymentData: { amountPence: bigint; receivedAt: Date; recordedById: string; status: string } | null;
  }[] = [];

  for (const [invoiceNum, invoiceRows] of grouped) {
    // Dedup check
    if (existingNumbers.has(invoiceNum)) {
      continue;
    }
    existingNumbers.add(invoiceNum);

    // Use first row for header fields
    const firstRow = invoiceRows[0];
    const firstValidated = invoiceFullSchema.safeParse(firstRow);
    if (!firstValidated.success) continue;
    const header = firstValidated.data;

    // Validate status
    const rawStatus = header.status.toUpperCase();
    if (!["PAID", "UNPAID", "OVERDUE", "ISSUED", "SENT"].includes(rawStatus)) {
      errors.push({
        row: 2,
        column: "status",
        message: `"${header.status}" is not a valid status`,
        value: header.status,
      });
      continue;
    }

    // Parse dates
    const issueDateStr = parseDate(header.issue_date);
    const dueDateStr = parseDate(header.due_date);
    if (!issueDateStr) {
      errors.push({ row: 2, column: "issue_date", message: `"${header.issue_date}" is not a valid date`, value: header.issue_date });
      continue;
    }
    if (!dueDateStr) {
      errors.push({ row: 2, column: "due_date", message: `"${header.due_date}" is not a valid date`, value: header.due_date });
      continue;
    }

    const issuedAt = new Date(issueDateStr + "T00:00:00Z");
    const dueAt = new Date(dueDateStr + "T00:00:00Z");

    // Resolve client
    let clientId: string | null = null;
    if (header.client_name) {
      const nameKey = header.client_name.trim().toLowerCase();
      clientId = clientByName.get(nameKey) ?? null;
    }

    // Parse line items
    const lineItems: {
      description: string;
      quantity: number;
      unit: string;
      unitCostPence: bigint;
      vatRateBp: number;
      sortOrder: number;
      isManual: boolean;
      isConfirmed: boolean;
    }[] = [];

    let calculatedNet = 0;
    let calculatedVat = 0;

    for (let j = 0; j < invoiceRows.length; j++) {
      const lineRow = invoiceRows[j];
      const lineValidated = invoiceFullSchema.safeParse(lineRow);
      if (!lineValidated.success) continue;
      const lineData = lineValidated.data;

      const qty = parseFloat(lineData.qty);
      if (isNaN(qty) || qty <= 0) {
        errors.push({
          row: j + 2,
          column: "qty",
          message: `"${lineData.qty}" is not a valid quantity`,
          value: lineData.qty,
        });
        continue;
      }

      const unitCostPence = parseMoneyToPositivePence(lineData.unit_cost);
      if (unitCostPence === null) {
        errors.push({
          row: j + 2,
          column: "unit_cost",
          message: `"${lineData.unit_cost}" is not a valid amount`,
          value: lineData.unit_cost,
        });
        continue;
      }

      const vatRateBp = lineData.vat_rate
        ? (parsePercentString(lineData.vat_rate) ?? defaultVatRateBp)
        : defaultVatRateBp;

      const lineNet = Math.round(qty * unitCostPence);
      const lineVat = Math.round(lineNet * (vatRateBp / 10000));

      calculatedNet += lineNet;
      calculatedVat += lineVat;

      lineItems.push({
        description: lineData.line_description.trim(),
        quantity: qty,
        unit: "",
        unitCostPence: BigInt(unitCostPence),
        vatRateBp,
        sortOrder: j,
        isManual: true,
        isConfirmed: true,
      });
    }

    // Parse amount paid
    const amountPaid = parseMoneyToPence(header.amount_paid);
    const isPaid = rawStatus === "PAID" || (amountPaid !== null && amountPaid > 0);
    let paidAt: Date | null = null;
    if (isPaid) paidAt = issuedAt;

    invoicesToCreate.push({
      invoiceData: {
        businessId,
        organizationId,
        clientId,
        invoiceNumber: invoiceNum,
        title: header.client_name?.trim() || "Imported invoice",
        status: "ISSUED" as const,
        type: "INVOICE" as const,
        vatRateBp: defaultVatRateBp,
        isCisReverseCharge: false,
        paymentTerms: defaultPaymentTerms,
        paymentDueDays: defaultPaymentDays,
        issuedAt,
        dueAt,
        paidAt,
        netSubtotalPence: BigInt(calculatedNet),
        vatAmountPence: BigInt(calculatedVat),
        grandTotalPence: BigInt(calculatedNet + calculatedVat),
        isComputed: false,
        createdById: userId,
      },
      lineItems,
      paymentData: isPaid
        ? {
            amountPence: BigInt(calculatedNet + calculatedVat),
            receivedAt: paidAt!,
            recordedById: userId,
            status: "CLEARED",
          }
        : null,
    });
  }

  // Create invoices + line items + payments in transactions
  let imported = 0;
  for (const item of invoicesToCreate) {
    await db.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({ data: item.invoiceData });

      if (item.lineItems.length > 0) {
        await tx.invoiceLineItem.createMany({
          data: item.lineItems.map((li: typeof item.lineItems[number]) => ({
            invoiceId: invoice.id,
            ...li,
          })),
        });
      }

      if (item.paymentData) {
        await tx.invoicePayment.create({
          data: {
            invoiceId: invoice.id,
            businessId,
            ...item.paymentData,
          },
        });
      }
    });
    imported++;
  }

  return {
    imported,
    skippedExisting: 0,
    errors,
  };
}
