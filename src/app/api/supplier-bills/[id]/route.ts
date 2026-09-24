import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getSupplierBill, updateSupplierBill, deleteSupplierBill } from "@/server/supplier-bills";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const updateBillSchema = z.object({
  supplierId: z.string().min(1).nullable().optional(),
  billNumber: z.string().min(1).max(100).optional(),
  status: z.enum(["DRAFT", "RECEIVED", "VERIFIED", "PAID"]).optional(),
  supplierVatNumber: z.string().max(30).nullable().optional(),
  isVatRegistered: z.boolean().optional(),
  dateIssued: z.string().datetime().optional(),
  dateReceived: z.string().datetime().nullable().optional(),
  datePaid: z.string().datetime().nullable().optional(),
  subtotalPence: z.number().int().min(0).optional(),
  vatAmountPence: z.number().int().min(0).optional(),
  totalPence: z.number().int().min(0).optional(),
  notes: z.string().max(5000).nullable().optional(),
  poId: z.string().min(1).nullable().optional(),
  jobId: z.string().min(1).nullable().optional(),
});

// GET /api/supplier-bills/[id]
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoices:read");

    const { id } = await params;
    const bill = await getSupplierBill(orgCtx.businessId, id);
    return jsonOk(bill);
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/supplier-bills/[id]
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoices:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id } = await params;
    const body = await readJson(req);
    const parsed = updateBillSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const bill = await updateSupplierBill(orgCtx.businessId, id, parsed.data);
    return jsonOk(bill);
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/supplier-bills/[id]
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoices:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id } = await params;
    await deleteSupplierBill(orgCtx.businessId, id);
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
