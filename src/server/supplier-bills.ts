import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";

// ---------------------------------------------------------------------------
// Supplier Bills — purchase invoices for VAT reclaim
//
// Money convention: all amounts in integer pence. Rates in basis points.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SupplierBillLineItemDto {
  id: string;
  billId: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  vatRateBp: number;
  totalPence: number;
  category: string | null;
  notes: string | null;
}

export interface SupplierBillDto {
  id: string;
  businessId: string;
  supplierId: string | null;
  supplierName: string | null;
  billNumber: string;
  status: string;
  supplierVatNumber: string | null;
  isVatRegistered: boolean;
  dateIssued: string;
  dateReceived: string | null;
  datePaid: string | null;
  subtotalPence: number;
  vatAmountPence: number;
  totalPence: number;
  notes: string | null;
  poId: string | null;
  jobId: string | null;
  lineItems: SupplierBillLineItemDto[];
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeBill(row: {
  id: string;
  businessId: string;
  supplierId: string | null;
  supplier?: { name: string } | null;
  billNumber: string;
  status: string;
  supplierVatNumber: string | null;
  isVatRegistered: boolean;
  dateIssued: Date;
  dateReceived: Date | null;
  datePaid: Date | null;
  subtotalPence: bigint;
  vatAmountPence: bigint;
  totalPence: bigint;
  notes: string | null;
  poId: string | null;
  jobId: string | null;
  lineItems?: Array<{
    id: string;
    billId: string;
    description: string;
    quantity: number;
    unit: string;
    unitCostPence: bigint;
    vatRateBp: number;
    totalPence: bigint;
    category: string | null;
    notes: string | null;
  }>;
  createdAt: Date;
  updatedAt: Date;
}): SupplierBillDto {
  return {
    id: row.id,
    businessId: row.businessId,
    supplierId: row.supplierId,
    supplierName: row.supplier?.name ?? null,
    billNumber: row.billNumber,
    status: row.status,
    supplierVatNumber: row.supplierVatNumber,
    isVatRegistered: row.isVatRegistered,
    dateIssued: row.dateIssued.toISOString(),
    dateReceived: row.dateReceived?.toISOString() ?? null,
    datePaid: row.datePaid?.toISOString() ?? null,
    subtotalPence: Number(row.subtotalPence),
    vatAmountPence: Number(row.vatAmountPence),
    totalPence: Number(row.totalPence),
    notes: row.notes,
    poId: row.poId,
    jobId: row.jobId,
    lineItems: (row.lineItems ?? []).map((li) => ({
      id: li.id,
      billId: li.billId,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: Number(li.unitCostPence),
      vatRateBp: li.vatRateBp,
      totalPence: Number(li.totalPence),
      category: li.category,
      notes: li.notes,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId
// ---------------------------------------------------------------------------

/**
 * Create a new supplier bill with line items.
 */
export async function createSupplierBill(
  businessId: string,
  input: {
    supplierId?: string | null;
    billNumber: string;
    status?: string;
    supplierVatNumber?: string | null;
    isVatRegistered?: boolean;
    dateIssued: string;
    dateReceived?: string | null;
    datePaid?: string | null;
    subtotalPence: number;
    vatAmountPence: number;
    totalPence: number;
    notes?: string | null;
    poId?: string | null;
    jobId?: string | null;
    lineItems: Array<{
      description: string;
      quantity?: number;
      unit?: string;
      unitCostPence: number;
      vatRateBp?: number;
      totalPence: number;
      category?: string;
      notes?: string;
    }>;
  },
): Promise<SupplierBillDto> {
  // Verify supplier belongs to this business (if provided)
  if (input.supplierId) {
    const supplier = await db.supplier.findFirst({
      where: { id: input.supplierId, businessId },
    });
    if (!supplier) throw new ApiError("Supplier not found", 404);
  }
  if (input.poId) {
    const po = await db.purchaseOrder.findFirst({ where: { id: input.poId, businessId } });
    if (!po) throw new ApiError("Purchase order not found", 404);
  }
  if (input.jobId) {
    const job = await db.jobCosting.findFirst({ where: { id: input.jobId, businessId } });
    if (!job) throw new ApiError("Job not found", 404);
  }

  // Check for duplicate bill number
  const existing = await db.supplierBill.findFirst({
    where: { businessId, billNumber: input.billNumber },
  });
  if (existing) throw new ApiError("A bill with this number already exists", 409);

  const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });

  const bill = await db.supplierBill.create({
    data: {
      businessId,
      organizationId: biz?.organizationId ?? "",
      supplierId: input.supplierId ?? null,
      billNumber: input.billNumber,
      status: input.status ?? "RECEIVED",
      supplierVatNumber: input.supplierVatNumber ?? null,
      isVatRegistered: input.isVatRegistered ?? true,
      dateIssued: new Date(input.dateIssued),
      dateReceived: input.dateReceived ? new Date(input.dateReceived) : null,
      datePaid: input.datePaid ? new Date(input.datePaid) : null,
      subtotalPence: BigInt(input.subtotalPence),
      vatAmountPence: BigInt(input.vatAmountPence),
      totalPence: BigInt(input.totalPence),
      notes: input.notes ?? null,
      poId: input.poId ?? null,
      jobId: input.jobId ?? null,
      lineItems: {
        create: input.lineItems.map((li) => ({
          description: li.description,
          quantity: li.quantity ?? 1,
          unit: li.unit ?? "",
          unitCostPence: BigInt(li.unitCostPence),
          vatRateBp: li.vatRateBp ?? 2000,
          totalPence: BigInt(li.totalPence),
          category: li.category ?? null,
          notes: li.notes ?? null,
        })),
      },
    },
    include: {
      supplier: { select: { name: true } },
      lineItems: true,
    },
  });

  return serializeBill(bill);
}

/**
 * Update a supplier bill.
 */
export async function updateSupplierBill(
  businessId: string,
  billId: string,
  patch: {
    supplierId?: string | null;
    billNumber?: string;
    status?: string;
    supplierVatNumber?: string | null;
    isVatRegistered?: boolean;
    dateIssued?: string;
    dateReceived?: string | null;
    datePaid?: string | null;
    subtotalPence?: number;
    vatAmountPence?: number;
    totalPence?: number;
    notes?: string | null;
    poId?: string | null;
    jobId?: string | null;
  },
): Promise<SupplierBillDto> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);

  // If changing bill number, check for duplicates
  if (patch.billNumber && patch.billNumber !== bill.billNumber) {
    const existing = await db.supplierBill.findFirst({
      where: { businessId, billNumber: patch.billNumber, id: { not: billId } },
    });
    if (existing) throw new ApiError("A bill with this number already exists", 409);
  }

  const data: Record<string, unknown> = {};
  if (patch.supplierId !== undefined) {
    if (patch.supplierId) {
      const supplier = await db.supplier.findFirst({ where: { id: patch.supplierId, businessId } });
      if (!supplier) throw new ApiError("Supplier not found", 404);
      data.supplierId = patch.supplierId;
    } else {
      data.supplierId = null;
    }
  }
  if (patch.billNumber !== undefined) data.billNumber = patch.billNumber;
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.supplierVatNumber !== undefined) data.supplierVatNumber = patch.supplierVatNumber;
  if (patch.isVatRegistered !== undefined) data.isVatRegistered = patch.isVatRegistered;
  if (patch.dateIssued !== undefined) data.dateIssued = new Date(patch.dateIssued);
  if (patch.dateReceived !== undefined) data.dateReceived = patch.dateReceived ? new Date(patch.dateReceived) : null;
  if (patch.datePaid !== undefined) data.datePaid = patch.datePaid ? new Date(patch.datePaid) : null;
  if (patch.subtotalPence !== undefined) data.subtotalPence = BigInt(patch.subtotalPence);
  if (patch.vatAmountPence !== undefined) data.vatAmountPence = BigInt(patch.vatAmountPence);
  if (patch.totalPence !== undefined) data.totalPence = BigInt(patch.totalPence);
  if (patch.notes !== undefined) data.notes = patch.notes;
  if (patch.poId !== undefined) {
    if (patch.poId) {
      const po = await db.purchaseOrder.findFirst({ where: { id: patch.poId, businessId } });
      if (!po) throw new ApiError("Purchase order not found", 404);
      data.poId = patch.poId;
    } else {
      data.poId = null;
    }
  }
  if (patch.jobId !== undefined) {
    if (patch.jobId) {
      const job = await db.jobCosting.findFirst({ where: { id: patch.jobId, businessId } });
      if (!job) throw new ApiError("Job not found", 404);
      data.jobId = patch.jobId;
    } else {
      data.jobId = null;
    }
  }

  if (Object.keys(data).length === 0) {
    const full = await db.supplierBill.findFirst({
      where: { id: billId, businessId },
      include: { supplier: { select: { name: true } }, lineItems: true },
    });
    return serializeBill(full!);
  }

  const updated = await db.supplierBill.update({
    where: { id: billId },
    data,
    include: {
      supplier: { select: { name: true } },
      lineItems: true,
    },
  });

  return serializeBill(updated);
}

/**
 * Get a single supplier bill by ID (tenant-scoped).
 */
export async function getSupplierBill(
  businessId: string,
  billId: string,
): Promise<SupplierBillDto> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
    include: {
      supplier: { select: { name: true } },
      lineItems: true,
    },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);
  return serializeBill(bill);
}

/**
 * List supplier bills for a business, optionally filtered by status.
 */
export async function listSupplierBills(
  businessId: string,
  opts?: { status?: string; supplierId?: string },
): Promise<SupplierBillDto[]> {
  const where: Record<string, unknown> = { businessId };
  if (opts?.status) where.status = opts.status;
  if (opts?.supplierId) where.supplierId = opts.supplierId;

  const bills = await db.supplierBill.findMany({
    where,
    include: {
      supplier: { select: { name: true } },
      lineItems: true,
    },
    orderBy: { dateIssued: "desc" },
    take: 500,
  });

  return bills.map(serializeBill);
}

/**
 * Delete a supplier bill.
 */
export async function deleteSupplierBill(
  businessId: string,
  billId: string,
): Promise<void> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);

  await db.supplierBill.delete({ where: { id: billId } });
}

/**
 * Add a line item to a supplier bill.
 */
export async function addSupplierBillLineItem(
  businessId: string,
  billId: string,
  input: {
    description: string;
    quantity?: number;
    unit?: string;
    unitCostPence: number;
    vatRateBp?: number;
    totalPence: number;
    category?: string;
    notes?: string;
  },
): Promise<SupplierBillLineItemDto> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);

  const item = await db.supplierBillLineItem.create({
    data: {
      billId,
      description: input.description,
      quantity: input.quantity ?? 1,
      unit: input.unit ?? "",
      unitCostPence: BigInt(input.unitCostPence),
      vatRateBp: input.vatRateBp ?? 2000,
      totalPence: BigInt(input.totalPence),
      category: input.category ?? null,
      notes: input.notes ?? null,
    },
  });

  return {
    id: item.id,
    billId: item.billId,
    description: item.description,
    quantity: item.quantity,
    unit: item.unit,
    unitCostPence: Number(item.unitCostPence),
    vatRateBp: item.vatRateBp,
    totalPence: Number(item.totalPence),
    category: item.category,
    notes: item.notes,
  };
}

/**
 * Delete a line item from a supplier bill.
 */
export async function deleteSupplierBillLineItem(
  businessId: string,
  billId: string,
  itemId: string,
): Promise<void> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);

  const item = await db.supplierBillLineItem.findFirst({
    where: { id: itemId, billId },
  });
  if (!item) throw new ApiError("Line item not found", 404);

  await db.supplierBillLineItem.delete({ where: { id: itemId } });
}
