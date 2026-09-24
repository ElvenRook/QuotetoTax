import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { mulBp } from "@/lib/money";
import { dispatchWebhookEvent } from "@/server/webhooks";

// ---------------------------------------------------------------------------
// Purchase Orders — CRUD + status transitions + activity log
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PoStatus = "DRAFT" | "APPROVED" | "SENT" | "RECEIVED" | "BILLED" | "CANCELLED";

export interface PurchaseOrderLineItemDto {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  totalPence: number;
  taxRateBp: number;
  category: string | null;
  notes: string | null;
}

export interface PurchaseOrderDto {
  id: string;
  businessId: string;
  poNumber: string;
  status: PoStatus;
  supplierId: string | null;
  supplierName: string | null;
  jobId: string | null;
  quotationId: string | null;
  invoiceId: string | null;
  invoice: {
    id: string;
    invoiceNumber: string;
    grandTotalPence: number;
    status: string;
  } | null;
  deliveryAddress: string | null;
  requiredDate: string | null;
  expectedDate: string | null;
  subtotalPence: number;
  vatBp: number;
  totalPence: number;
  notes: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  receivedAt: string | null;
  billedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  lineItems: PurchaseOrderLineItemDto[];
}

export interface CreatePoInput {
  supplierId?: string | null;
  jobId?: string | null;
  quotationId?: string | null;
  deliveryAddress?: string | null;
  requiredDate?: string | null;
  expectedDate?: string | null;
  notes?: string | null;
  lineItems?: Array<{
    description: string;
    quantity?: number;
    unit?: string;
    unitCostPence: number;
    taxRateBp?: number;
    category?: string | null;
    notes?: string | null;
  }>;
}

export type UpdatePoInput = Partial<Omit<CreatePoInput, "lineItems">> & {
  lineItems?: CreatePoInput["lineItems"];
};

export interface PoActivity {
  id: string;
  action: string;
  userId: string | null;
  userName: string | null;
  details: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Status transitions — industry standard lifecycle
// ---------------------------------------------------------------------------

const VALID_TRANSITIONS: Record<PoStatus, PoStatus[]> = {
  DRAFT: ["APPROVED", "CANCELLED"],
  APPROVED: ["SENT", "CANCELLED"],
  SENT: ["RECEIVED", "CANCELLED"],
  RECEIVED: ["BILLED"],
  BILLED: [],
  CANCELLED: [],
};

function validateTransition(current: PoStatus, next: PoStatus): void {
  if (!VALID_TRANSITIONS[current].includes(next)) {
    throw new ApiError(`Cannot transition from ${current} to ${next}`, 400);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function serializeLineItem(row: {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: unknown;
  totalPence: unknown;
  taxRateBp: number;
  category: string | null;
  notes: string | null;
}): PurchaseOrderLineItemDto {
  return {
    id: row.id,
    description: row.description,
    quantity: row.quantity,
    unit: row.unit,
    unitCostPence: Number(row.unitCostPence),
    totalPence: Number(row.totalPence),
    taxRateBp: row.taxRateBp,
    category: row.category,
    notes: row.notes,
  };
}

function serializePo(row: {
  id: string;
  businessId: string;
  poNumber: string;
  status: PoStatus;
  supplierId: string | null;
  supplier?: { name: string } | null;
  jobId: string | null;
  quotationId: string | null;
  invoiceId: string | null;
  invoice?: { id: string; invoiceNumber: string; grandTotalPence: unknown; status: string } | null;
  deliveryAddress: string | null;
  requiredDate: Date | null;
  expectedDate: Date | null;
  subtotalPence: unknown;
  vatBp: number;
  totalPence: unknown;
  notes: string | null;
  approvedAt: Date | null;
  sentAt: Date | null;
  receivedAt: Date | null;
  billedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  lineItems?: Array<{
    id: string;
    description: string;
    quantity: number;
    unit: string;
    unitCostPence: unknown;
    totalPence: unknown;
    taxRateBp: number;
    category: string | null;
    notes: string | null;
  }>;
}): PurchaseOrderDto {
  return {
    id: row.id,
    businessId: row.businessId,
    poNumber: row.poNumber,
    status: row.status,
    supplierId: row.supplierId,
    supplierName: row.supplier?.name ?? null,
    jobId: row.jobId,
    quotationId: row.quotationId,
    invoiceId: row.invoiceId ?? null,
    invoice: row.invoice
      ? {
          id: row.invoice.id,
          invoiceNumber: row.invoice.invoiceNumber,
          grandTotalPence: Number(row.invoice.grandTotalPence),
          status: row.invoice.status,
        }
      : null,
    deliveryAddress: row.deliveryAddress,
    requiredDate: row.requiredDate?.toISOString() ?? null,
    expectedDate: row.expectedDate?.toISOString() ?? null,
    subtotalPence: Number(row.subtotalPence),
    vatBp: row.vatBp,
    totalPence: Number(row.totalPence),
    notes: row.notes,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    sentAt: row.sentAt?.toISOString() ?? null,
    receivedAt: row.receivedAt?.toISOString() ?? null,
    billedAt: row.billedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lineItems: (row.lineItems ?? []).map(serializeLineItem),
  };
}

// ---------------------------------------------------------------------------
// PO Numbering — format: PO-{SEQ:5}-{YYYY}
// ---------------------------------------------------------------------------

async function generatePoNumber(businessId: string): Promise<string> {
  const business = await db.business.findUnique({ where: { id: businessId } });
  if (!business) throw new ApiError("Business not found", 404);

  const settings = await db.businessSettings.findUnique({ where: { businessId } });
  const fmt = settings?.poNumberFormat ?? "PO-{SEQ:5}-{YYYY}";

  const seq = business.poSeq + 1;
  const year = new Date().getFullYear().toString();
  const seqStr = seq.toString().padStart(5, "0");

  const poNumber = fmt
    .replace("{SEQ:5}", seqStr)
    .replace("{SEQ}", seq.toString())
    .replace("{YYYY}", year);

  // Increment sequence
  await db.business.update({
    where: { id: businessId },
    data: { poSeq: seq },
  });

  return poNumber;
}

// ---------------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------------

async function logActivity(
  poId: string,
  action: string,
  userId?: string,
  userName?: string,
  details?: string,
): Promise<void> {
  await db.purchaseOrderActivity.create({
    data: { poId, action, userId: userId ?? null, userName: userName ?? null, details: details ?? null },
  });
}

/** Get activity log for a PO. */
export async function getPoActivity(businessId: string, poId: string): Promise<PoActivity[]> {
  const po = await db.purchaseOrder.findFirst({ where: { id: poId, businessId } });
  if (!po) throw new ApiError("Purchase order not found", 404);

  const activities = await db.purchaseOrderActivity.findMany({
    where: { poId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return activities.map((a) => ({
    id: a.id,
    action: a.action,
    userId: a.userId,
    userName: a.userName,
    details: a.details,
    createdAt: a.createdAt.toISOString(),
  }));
}

// ---------------------------------------------------------------------------
// DAO
// ---------------------------------------------------------------------------

const PO_INCLUDE = {
  supplier: { select: { name: true } },
  lineItems: true,
  invoice: { select: { id: true, invoiceNumber: true, grandTotalPence: true, status: true } },
} as const;

/** List purchase orders for a business, optionally filtered by status. */
export async function listPurchaseOrders(
  businessId: string,
  status?: PoStatus,
): Promise<PurchaseOrderDto[]> {
  const where = status ? { businessId, status } : { businessId };
  const rows = await db.purchaseOrder.findMany({
    where,
    include: PO_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializePo);
}

/** Get a single PO by ID, scoped to business. */
export async function getPurchaseOrder(
  businessId: string,
  id: string,
): Promise<PurchaseOrderDto | null> {
  const row = await db.purchaseOrder.findFirst({
    where: { id, businessId },
    include: PO_INCLUDE,
  });
  if (!row) return null;
  return serializePo(row);
}

/** Create a new purchase order. */
export async function createPurchaseOrder(
  businessId: string,
  userId: string,
  userName: string,
  input: CreatePoInput,
): Promise<PurchaseOrderDto> {
  const poNumber = await generatePoNumber(businessId);

  // Validate supplier if provided
  if (input.supplierId) {
    const supplier = await db.supplier.findFirst({
      where: { id: input.supplierId, businessId },
    });
    if (!supplier) throw new ApiError("Supplier not found", 404);
  }

  // Validate job if provided
  if (input.jobId) {
    const job = await db.jobCosting.findFirst({
      where: { id: input.jobId, businessId },
    });
    if (!job) throw new ApiError("Job not found", 404);
  }

  // Validate quotation if provided
  if (input.quotationId) {
    const quote = await db.quotation.findFirst({
      where: { id: input.quotationId, businessId },
    });
    if (!quote) throw new ApiError("Quotation not found", 404);
  }

  // Calculate totals from line items
  const inputLineItems = input.lineItems ?? [];
  let subtotalPence = 0n;
  const lineItemData = inputLineItems.map((item) => {
    const qty = item.quantity ?? 1;
    const total = BigInt(Math.round(item.unitCostPence * qty));
    subtotalPence += total;
    return {
      description: item.description,
      quantity: qty,
      unit: item.unit ?? "",
      unitCostPence: BigInt(item.unitCostPence),
      totalPence: total,
      taxRateBp: item.taxRateBp ?? 2000,
      category: item.category ?? null,
      notes: item.notes ?? null,
    };
  });

  const settings = await db.businessSettings.findUnique({ where: { businessId } });
  const vatBp = settings?.vatRateBp ?? 2000;
  const vatAmount = (subtotalPence * BigInt(vatBp)) / 10000n;
  const totalPence = subtotalPence + vatAmount;

  const row = await db.purchaseOrder.create({
    data: {
      businessId,
      poNumber,
      supplierId: input.supplierId ?? null,
      jobId: input.jobId ?? null,
      quotationId: input.quotationId ?? null,
      deliveryAddress: input.deliveryAddress?.trim() || null,
      requiredDate: input.requiredDate ? new Date(input.requiredDate) : null,
      expectedDate: input.expectedDate ? new Date(input.expectedDate) : null,
      notes: input.notes?.trim() || null,
      subtotalPence,
      vatBp,
      totalPence,
      lineItems: { create: lineItemData },
    },
    include: PO_INCLUDE,
  });

  await logActivity(row.id, "created", userId, userName, `Created PO ${poNumber}`);

  log("info", "purchase_order.created", { poId: row.id, poNumber, businessId });
  return serializePo(row);
}

/** Update a purchase order (only in DRAFT status). */
export async function updatePurchaseOrder(
  businessId: string,
  id: string,
  userId: string,
  userName: string,
  input: UpdatePoInput,
): Promise<PurchaseOrderDto> {
  const existing = await db.purchaseOrder.findFirst({
    where: { id, businessId },
  });
  if (!existing) throw new ApiError("Purchase order not found", 404);
  if (existing.status !== "DRAFT") {
    throw new ApiError("Can only edit purchase orders in DRAFT status", 400);
  }

  const data: Record<string, unknown> = {};
  if (input.supplierId !== undefined) {
    if (input.supplierId) {
      const supplier = await db.supplier.findFirst({
        where: { id: input.supplierId, businessId },
      });
      if (!supplier) throw new ApiError("Supplier not found", 404);
    }
    data.supplierId = input.supplierId;
  }
  if (input.jobId !== undefined) {
    if (input.jobId) {
      const job = await db.jobCosting.findFirst({
        where: { id: input.jobId, businessId },
        select: { id: true },
      });
      if (!job) throw new ApiError("Job not found", 404);
    }
    data.jobId = input.jobId;
  }
  if (input.quotationId !== undefined) {
    if (input.quotationId) {
      const quotation = await db.quotation.findFirst({
        where: { id: input.quotationId, businessId },
        select: { id: true },
      });
      if (!quotation) throw new ApiError("Quotation not found", 404);
    }
    data.quotationId = input.quotationId;
  }
  if (input.deliveryAddress !== undefined) data.deliveryAddress = input.deliveryAddress?.trim() || null;
  if (input.requiredDate !== undefined) data.requiredDate = input.requiredDate ? new Date(input.requiredDate) : null;
  if (input.expectedDate !== undefined) data.expectedDate = input.expectedDate ? new Date(input.expectedDate) : null;
  if (input.notes !== undefined) data.notes = input.notes?.trim() || null;

  // Recalculate if line items changed
  if (input.lineItems !== undefined) {
    // Delete existing line items and recreate
    await db.purchaseOrderLineItem.deleteMany({ where: { poId: id } });

    const inputLineItems = input.lineItems;
    let subtotalPence = 0n;
    const lineItemData = inputLineItems.map((item) => {
      const qty = item.quantity ?? 1;
      const total = BigInt(Math.round(item.unitCostPence * qty));
      subtotalPence += total;
      return {
        poId: id,
        description: item.description,
        quantity: qty,
        unit: item.unit ?? "",
        unitCostPence: BigInt(item.unitCostPence),
        totalPence: total,
        taxRateBp: item.taxRateBp ?? 2000,
        category: item.category ?? null,
        notes: item.notes ?? null,
      };
    });

    const settings = await db.businessSettings.findUnique({ where: { businessId } });
    const vatBp = settings?.vatRateBp ?? 2000;
    const vatAmount = BigInt(mulBp(Number(subtotalPence), vatBp));
    const totalPence = subtotalPence + vatAmount;

    data.subtotalPence = subtotalPence;
    data.vatBp = vatBp;
    data.totalPence = totalPence;

    // Create new line items after update
    await db.purchaseOrder.update({
      where: { id },
      data,
    });

    await db.purchaseOrderLineItem.createMany({ data: lineItemData });

    const row = await db.purchaseOrder.findFirst({
      where: { id },
      include: PO_INCLUDE,
    });

    await logActivity(id, "edited", userId, userName, "Updated purchase order details");
    return serializePo(row!);
  }

  if (Object.keys(data).length === 0) {
    const row = await db.purchaseOrder.findFirst({ where: { id }, include: PO_INCLUDE });
    return serializePo(row!);
  }

  const row = await db.purchaseOrder.update({
    where: { id },
    data,
    include: PO_INCLUDE,
  });

  await logActivity(id, "edited", userId, userName, "Updated purchase order details");
  return serializePo(row);
}

/** Transition PO status. */
export async function transitionPoStatus(
  businessId: string,
  id: string,
  nextStatus: PoStatus,
  userId: string,
  userName: string,
  note?: string,
): Promise<PurchaseOrderDto> {
  const existing = await db.purchaseOrder.findFirst({
    where: { id, businessId },
  });
  if (!existing) throw new ApiError("Purchase order not found", 404);

  validateTransition(existing.status, nextStatus);

  const updateData: Record<string, unknown> = { status: nextStatus };
  const timestampField = `${nextStatus.toLowerCase()}At`;
  if (["APPROVED", "SENT", "RECEIVED", "BILLED", "CANCELLED"].includes(nextStatus)) {
    updateData[timestampField] = new Date();
  }

  const row = await db.purchaseOrder.update({
    where: { id },
    data: updateData,
    include: PO_INCLUDE,
  });

  await logActivity(
    id,
    "status_changed",
    userId,
    userName,
    `Status changed from ${existing.status} to ${nextStatus}${note ? `: ${note}` : ""}`,
  );

  // Create job cost entry when received (materials cost flows to job costing)
  // Idempotent: skip if a cost entry already exists for this PO
  if (nextStatus === "RECEIVED" && existing.jobId) {
    const existingEntry = await db.jobCostEntry.findFirst({
      where: {
        jobId: existing.jobId,
        notes: { contains: existing.poNumber },
      },
    });
    if (!existingEntry) {
      const poData = serializePo(row);
      await db.jobCostEntry.create({
        data: {
          jobId: existing.jobId,
          type: "MATERIAL",
          description: `PO ${existing.poNumber} — materials received`,
          amountPence: BigInt(poData.subtotalPence),
          category: "MATERIAL",
          notes: `Purchase order ${existing.poNumber}`,
        },
      });
      log("info", "purchase_order.cost_recorded", { poId: id, jobId: existing.jobId, amount: poData.subtotalPence });
    }
  }

  log("info", "purchase_order.status_changed", { poId: id, from: existing.status, to: nextStatus });

  // Fire-and-forget: dispatch webhook event for RECEIVED status
  if (nextStatus === "RECEIVED") {
    dispatchWebhookEvent(existing.businessId, "purchase_order.received", id).catch(() => {});
  }

  return serializePo(row);
}

/** Delete a purchase order (only in DRAFT or CANCELLED status). */
export async function deletePurchaseOrder(
  businessId: string,
  id: string,
  userId: string,
  userName: string,
): Promise<void> {
  const existing = await db.purchaseOrder.findFirst({ where: { id, businessId } });
  if (!existing) throw new ApiError("Purchase order not found", 404);
  if (existing.status !== "DRAFT" && existing.status !== "CANCELLED") {
    throw new ApiError("Can only delete purchase orders in DRAFT or CANCELLED status", 400);
  }

  // Delete line items and activity first (cascade should handle this, but be explicit)
  await db.purchaseOrderLineItem.deleteMany({ where: { poId: id } });
  await db.purchaseOrderActivity.deleteMany({ where: { poId: id } });
  await db.purchaseOrder.delete({ where: { id } });

  await logActivity(id, "deleted", userId, userName, `Deleted PO ${existing.poNumber}`);
  log("info", "purchase_order.deleted", { poId: id, poNumber: existing.poNumber, businessId });
}

/** Copy a quotation's line items to a new PO. */
export async function copyQuotationToPo(
  businessId: string,
  userId: string,
  userName: string,
  quotationId: string,
  supplierId?: string,
): Promise<PurchaseOrderDto> {
  const quote = await db.quotation.findFirst({
    where: { id: quotationId, businessId },
    include: { lineItems: true },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  const lineItems = quote.lineItems.map((li) => ({
    description: li.description,
    quantity: li.quantity,
    unit: li.unit,
    unitCostPence: Number(li.unitCostPence),
    taxRateBp: 2000, // default — quotation line items don't have taxRateBp
    category: li.category,
    notes: null as string | null,
  }));

  return createPurchaseOrder(businessId, userId, userName, {
    supplierId: supplierId ?? null,
    quotationId,
    notes: `Copied from quotation ${quote.quoteNumber}`,
    lineItems,
  });
}

// ---------------------------------------------------------------------------
// Invoice matching
// ---------------------------------------------------------------------------

/**
 * Link an invoice to a purchase order.
 * The PO must be in RECEIVED or BILLED status and belong to the same business.
 * The invoice must also belong to the same business.
 * Sets billedAt on the PO if transitioning from RECEIVED.
 */
export async function matchInvoice(
  businessId: string,
  poId: string,
  invoiceId: string,
  userId: string,
  userName: string,
): Promise<PurchaseOrderDto> {
  const po = await db.purchaseOrder.findFirst({
    where: { id: poId, businessId },
  });
  if (!po) throw new ApiError("Purchase order not found", 404);

  if (po.status !== "RECEIVED" && po.status !== "BILLED") {
    throw new ApiError("Can only link invoices to purchase orders in RECEIVED or BILLED status", 400);
  }

  if (po.invoiceId) {
    throw new ApiError("Purchase order is already linked to an invoice. Unlink first.", 409);
  }

  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
  });
  if (!invoice) throw new ApiError("Invoice not found", 404);

  if (invoice.status === "VOID") {
    throw new ApiError("Cannot link a VOID invoice", 400);
  }

  const updateData: Record<string, unknown> = { invoiceId };
  if (po.status === "RECEIVED") {
    updateData.billedAt = new Date();
    updateData.status = "BILLED";
  }

  const row = await db.purchaseOrder.update({
    where: { id: poId },
    data: updateData,
    include: PO_INCLUDE,
  });

  const transition = po.status === "RECEIVED" ? "RECEIVED → BILLED" : "BILLED (invoice linked)";
  await logActivity(
    poId,
    "invoice_linked",
    userId,
    userName,
    `Invoice ${invoice.invoiceNumber} linked (${transition})`,
  );

  log("info", "purchase_order.invoice_linked", {
    poId,
    invoiceId,
    poNumber: po.poNumber,
    invoiceNumber: invoice.invoiceNumber,
    businessId,
  });

  return serializePo(row);
}

/**
 * Unlink an invoice from a purchase order.
 * The PO must currently have an invoice linked.
 * Reverts status from BILLED → RECEIVED if the PO was auto-promoted on link.
 */
export async function unmatchInvoice(
  businessId: string,
  poId: string,
  userId: string,
  userName: string,
): Promise<PurchaseOrderDto> {
  const po = await db.purchaseOrder.findFirst({
    where: { id: poId, businessId },
    include: { invoice: { select: { invoiceNumber: true } } },
  });
  if (!po) throw new ApiError("Purchase order not found", 404);

  if (!po.invoiceId) {
    throw new ApiError("Purchase order is not linked to an invoice", 400);
  }

  const invoiceNumber = po.invoice?.invoiceNumber ?? "unknown";

  const row = await db.purchaseOrder.update({
    where: { id: poId },
    data: { invoiceId: null, billedAt: null, status: "RECEIVED" },
    include: PO_INCLUDE,
  });

  await logActivity(
    poId,
    "invoice_unlinked",
    userId,
    userName,
    `Invoice ${invoiceNumber} unlinked — reverted to RECEIVED`,
  );

  log("info", "purchase_order.invoice_unlinked", {
    poId,
    invoiceId: po.invoiceId,
    poNumber: po.poNumber,
    invoiceNumber,
    businessId,
  });

  return serializePo(row);
}
