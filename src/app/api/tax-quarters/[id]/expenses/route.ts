import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listExpenses, createExpense } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/tax-quarters/[id]/expenses — list expenses for a quarter
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:read");
    const { id } = await params;
    const expenses = await listExpenses(session.user.id, businessId, id);
    return jsonOk(expenses);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/tax-quarters/[id]/expenses — create an expense
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "expense:create");
    const { id } = await params;
    const body = await readJson(req);

    if (!body.hmrcCategoryId || typeof body.hmrcCategoryId !== "string") {
      return jsonError("HMRC category is required", 400);
    }
    if (!body.description || typeof body.description !== "string" || !body.description.trim()) {
      return jsonError("Description is required", 400);
    }
    if (!body.date || typeof body.date !== "string") {
      return jsonError("Date is required", 400);
    }
    if (body.amountPence === undefined || typeof body.amountPence !== "number" || !Number.isInteger(body.amountPence) || body.amountPence <= 0) {
      return jsonError("Amount must be a positive integer (pence)", 400);
    }

    const amountBig = BigInt(body.amountPence);
    const expense = await createExpense(session.user.id, businessId, {
      taxQuarterId: id,
      hmrcCategoryId: body.hmrcCategoryId,
      date: new Date(body.date),
      description: body.description,
      amountPence: amountBig,
    });

    await writeAudit({
      action: "expense.create",
      businessId,
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { quarterId: id, amount: Number(amountBig) },
    });

    return jsonOk(expense, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
