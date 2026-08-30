import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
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
    const session = await requireApiUser();
    const { expenseId } = await params;
    const body = await readJson(req);

    const data: {
      hmrcCategoryId?: string;
      date?: Date;
      description?: string;
      amountPence?: bigint;
      receiptPath?: string | null;
    } = {};
    if (typeof body.hmrcCategoryId === "string") data.hmrcCategoryId = body.hmrcCategoryId;
    if (typeof body.date === "string") data.date = new Date(body.date);
    if (typeof body.description === "string") data.description = body.description;
    if (typeof body.amountPence === "number") data.amountPence = BigInt(body.amountPence);
    if ("receiptPath" in body) data.receiptPath = typeof body.receiptPath === "string" ? body.receiptPath : null;

    const expense = await updateExpense(session.user.id, expenseId, data);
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
    const session = await requireApiUser();
    const { expenseId } = await params;
    await deleteExpense(session.user.id, expenseId);

    await writeAudit({
      action: "expense.delete",
      businessId: null,
      userId: session.user.id,
      ip: getClientIp(_req),
      metadata: { expenseId },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
