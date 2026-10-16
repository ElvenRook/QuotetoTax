import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateExpense, deleteExpense } from "@/server/tax-quarters";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

const updateExpenseSchema = z.object({
  hmrcCategoryId: z.string().optional(),
  date: z.string().optional(),
  description: z.string().optional(),
  amountPence: z.number().int().optional(),
  // VAT fields: null clears (e.g. rate 0 → vatRateBp: 0, or explicitly null);
  // omit to leave untouched. See updateExpense for derivation semantics.
  vatRateBp: z.number().int().min(0).max(10000).nullable().optional(),
  vatAmountPence: z.number().int().min(0).nullable().optional(),
  isVatReclaimable: z.boolean().optional(),
});

// PUT /api/tax-quarters/[id]/expenses/[expenseId] — update an expense
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "expense:update");
    const _rl = rateLimitHeaders(`mut:put:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { expenseId } = await params;
    const body = await readJson(req);
    const parsed = updateExpenseSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const data: {
      hmrcCategoryId?: string;
      date?: Date;
      description?: string;
      amountPence?: bigint;
      vatRateBp?: number | null;
      vatAmountPence?: bigint | null;
      isVatReclaimable?: boolean;
    } = {};
    if (parsed.data.hmrcCategoryId !== undefined) data.hmrcCategoryId = parsed.data.hmrcCategoryId;
    if (parsed.data.date !== undefined) data.date = new Date(parsed.data.date);
    if (parsed.data.description !== undefined) data.description = parsed.data.description;
    if (parsed.data.amountPence !== undefined) data.amountPence = BigInt(parsed.data.amountPence);
    if (parsed.data.vatRateBp !== undefined) data.vatRateBp = parsed.data.vatRateBp;
    if (parsed.data.vatAmountPence !== undefined)
      data.vatAmountPence =
        parsed.data.vatAmountPence === null ? null : BigInt(parsed.data.vatAmountPence);
    if (parsed.data.isVatReclaimable !== undefined)
      data.isVatReclaimable = parsed.data.isVatReclaimable;

    const expense = await updateExpense(orgCtx.businessId, expenseId, data);
    return jsonOk(expense);
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/tax-quarters/[id]/expenses/[expenseId] — delete an expense
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "expense:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { expenseId } = await params;
    await deleteExpense(orgCtx.businessId, expenseId);

    await writeAudit({
      action: "expense.delete",
      businessId: orgCtx.businessId,
      userId: orgCtx.session.user.id,
      ip: getClientIp(_req),
      metadata: { expenseId },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
