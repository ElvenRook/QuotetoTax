import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { parseMoneyToPositivePence } from "@/lib/import-engine/amount";
import { validateStatus, PO_STATUSES } from "@/lib/import-engine/validators";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const purchaseOrderImportSchema = z.object({
  po_number: z.string().min(1, "PO number is required"),
  supplier_name: z.string().min(1, "Supplier name is required"),
  status: z.string().optional().default(""),
  order_date: z.string().optional().default(""),
  required_date: z.string().optional().default(""),
  total: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export type PurchaseOrderImportRow = z.infer<typeof purchaseOrderImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface PurchaseOrderImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import purchase orders from validated CSV rows.
 *
 * Deduplication: case-insensitive PO number match.
 * Supplier name is matched against existing suppliers.
 * If no matching supplier is found, a placeholder supplier is created.
 * POs are created with appropriate status and optional totals.
 */
export async function importPurchaseOrders(
  businessId: string,
  rows: Record<string, string>[],
): Promise<PurchaseOrderImportResult> {
  // Resolve organizationId from business
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { organizationId: true },
  });
  const organizationId = biz?.organizationId ?? "";

  // Load existing PO numbers for dedup
  const existingPos = await db.purchaseOrder.findMany({
    where: { businessId },
    select: { poNumber: true },
  });
  const existingNumbers = new Set(
    existingPos.map((po) => po.poNumber.trim().toUpperCase()),
  );

  // Pre-load suppliers for name → ID mapping
  const suppliers = await db.supplier.findMany({
    where: { businessId },
    select: { id: true, name: true },
  });
  const supplierByName = new Map<string, string>();
  for (const s of suppliers) {
    if (s.name) supplierByName.set(s.name.trim().toLowerCase(), s.id);
  }

  const toCreate: {
    poData: {
      businessId: string;
      organizationId: string | null;
      poNumber: string;
      status: "DRAFT" | "APPROVED" | "SENT" | "RECEIVED" | "BILLED" | "CANCELLED";
      supplierId: string | null;
      requiredDate: Date | null;
      expectedDate: Date | null;
      subtotalPence: bigint;
      totalPence: bigint;
      notes: string | null;
    };
    supplierName: string;
    rowNum: number;
  }[] = [];

  // Track suppliers that need to be created
  const suppliersToCreate = new Map<string, string>(); // name → temp key

  let skippedExisting = 0;
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const parsed = purchaseOrderImportSchema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = parsed.data;

    // Validate status
    let status: "DRAFT" | "APPROVED" | "SENT" | "RECEIVED" | "BILLED" | "CANCELLED" = "DRAFT";
    if (data.status) {
      const s = validateStatus(data.status, PO_STATUSES);
      if (s && ["DRAFT", "APPROVED", "SENT", "RECEIVED", "BILLED", "CANCELLED"].includes(s)) {
        status = s as typeof status;
      } else {
        errors.push({
          row: rowNum,
          column: "status",
          message: `Status must be one of: ${PO_STATUSES.join(", ")}`,
          value: data.status,
        });
        continue;
      }
    }

    // Parse order date (optional — maps to createdAt)
    // Note: PO doesn't have an explicit orderDate field; we use requiredDate/expectedDate

    // Parse required date (optional)
    let requiredDate: Date | null = null;
    if (data.required_date) {
      const dateStr = parseDate(data.required_date);
      if (!dateStr) {
        errors.push({ row: rowNum, column: "required_date", message: `"${data.required_date}" is not a valid date`, value: data.required_date });
        continue;
      }
      requiredDate = new Date(dateStr + "T00:00:00Z");
    }

    // Parse expected delivery date (optional — we use order_date for this)
    let expectedDate: Date | null = null;
    if (data.order_date) {
      const dateStr = parseDate(data.order_date);
      if (!dateStr) {
        errors.push({ row: rowNum, column: "order_date", message: `"${data.order_date}" is not a valid date`, value: data.order_date });
        continue;
      }
      expectedDate = new Date(dateStr + "T00:00:00Z");
    }

    // Parse total (optional)
    let totalPence = BigInt(0);
    if (data.total) {
      const parsed = parseMoneyToPositivePence(data.total);
      if (parsed === null || parsed < 0) {
        errors.push({ row: rowNum, column: "total", message: `"${data.total}" is not a valid amount`, value: data.total });
        continue;
      }
      totalPence = BigInt(parsed);
    }

    // Resolve supplier
    const supplierNameKey = data.supplier_name.trim().toLowerCase();
    const supplierId = supplierByName.get(supplierNameKey) ?? null;

    // If supplier not found, mark for creation
    if (!supplierId && !suppliersToCreate.has(supplierNameKey)) {
      suppliersToCreate.set(supplierNameKey, data.supplier_name.trim());
    }

    // Dedup check
    const poNum = data.po_number.trim().toUpperCase();
    if (existingNumbers.has(poNum)) {
      skippedExisting++;
      continue;
    }
    existingNumbers.add(poNum);

    toCreate.push({
      poData: {
        businessId,
        organizationId: organizationId || null,
        poNumber: poNum,
        status,
        supplierId,
        requiredDate,
        expectedDate,
        subtotalPence: totalPence,
        totalPence,
        notes: data.notes?.trim() || null,
      },
      supplierName: data.supplier_name.trim(),
      rowNum,
    });
  }

  // Create placeholder suppliers for unmatched names
  if (suppliersToCreate.size > 0) {
    await db.supplier.createMany({
      data: Array.from(suppliersToCreate.entries()).map(([_, name]) => ({
        businessId,
        name,
      })),
    });

    // Reload supplier mapping after creation
    const refreshedSuppliers = await db.supplier.findMany({
      where: { businessId },
      select: { id: true, name: true },
    });
    for (const s of refreshedSuppliers) {
      supplierByName.set(s.name.trim().toLowerCase(), s.id);
    }

    // Update supplier IDs in pending creates
    for (const item of toCreate) {
      const key = item.supplierName.toLowerCase();
      item.poData.supplierId = supplierByName.get(key) ?? null;
    }
  }

  // Create POs
  if (toCreate.length > 0) {
    await db.purchaseOrder.createMany({
      data: toCreate.map((item) => item.poData),
    });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}
