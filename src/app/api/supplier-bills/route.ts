import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createSupplierBill, listSupplierBills } from "@/server/supplier-bills";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const lineItemSchema = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().min(0).max(100000).optional(),
  unit: z.string().max(32).optional(),
  unitCostPence: z.number().int().min(0),
  vatRateBp: z.number().int().min(0).max(100000).optional(),
  totalPence: z.number().int(),
  category: z.string().max(32).optional(),
  notes: z.string().max(2000).optional(),
});

const createBillSchema = z.object({
  supplierId: z.string().min(1).nullable().optional(),
  billNumber: z.string().min(1).max(100),
  status: z.enum(["DRAFT", "RECEIVED", "VERIFIED", "PAID"]).optional(),
  supplierVatNumber: z.string().max(30).nullable().optional(),
  isVatRegistered: z.boolean().optional(),
  dateIssued: z.string().datetime(),
  dateReceived: z.string().datetime().nullable().optional(),
  datePaid: z.string().datetime().nullable().optional(),
  subtotalPence: z.number().int().min(0),
  vatAmountPence: z.number().int().min(0),
  totalPence: z.number().int().min(0),
  notes: z.string().max(5000).nullable().optional(),
  poId: z.string().min(1).nullable().optional(),
  jobId: z.string().min(1).nullable().optional(),
  lineItems: z.array(lineItemSchema).min(1).max(50),
});

// GET /api/supplier-bills?status=...&supplierId=...
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoices:read");

    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;
    const supplierId = url.searchParams.get("supplierId") ?? undefined;

    const bills = await listSupplierBills(orgCtx.businessId, { status, supplierId });
    return jsonOk({ bills });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/supplier-bills
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoices:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = createBillSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const bill = await createSupplierBill(orgCtx.businessId, parsed.data);
    return jsonOk(bill, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
