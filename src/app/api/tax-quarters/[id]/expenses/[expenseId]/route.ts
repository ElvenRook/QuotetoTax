import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateExpense, deleteExpense } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getClientIp } from "@/server/api-utils";

// PUT /api/tax-quarters/[id]/expenses/[expenseId] — update an expense
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "expense:update");
    const { expenseId } = await params;
    const body = await readJson(req);

    const data: {
      hmrcCategoryId?: string;
      date?: Date;
      description?: string;
      amountPence?: bigint;
    } = {};
    if (typeof body.hmrcCategoryId === "string") data.hmrcCategoryId = body.hmrcCategoryId;
    if (typeof body.date === "string") data.date = new Date(body.date);
    if (typeof body.description === "string") data.description = body.description;
    if (typeof body.amountPence === "number") data.amountPence = BigInt(body.amountPence);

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
