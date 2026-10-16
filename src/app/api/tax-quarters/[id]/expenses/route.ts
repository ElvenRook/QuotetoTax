import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listExpenses, createExpense } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

const createExpenseSchema = z.object({
  hmrcCategoryId: z.string().min(1),
  description: z.string().refine((v) => v.trim().length > 0, "Description is required"),
  date: z.string().min(1),
  amountPence: z.number().int().min(1),
  // VAT: amountPence is always the GROSS paid. vatRateBp drives derivation
  // of the VAT component when vatAmountPence is omitted (see createExpense).
  vatRateBp: z.number().int().min(0).max(10000).nullable().optional(),
  vatAmountPence: z.number().int().min(0).nullable().optional(),
  isVatReclaimable: z.boolean().optional(),
});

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
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = createExpenseSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const amountBig = BigInt(parsed.data.amountPence);
    const expense = await createExpense(session.user.id, businessId, {
      taxQuarterId: id,
      hmrcCategoryId: parsed.data.hmrcCategoryId,
      date: new Date(parsed.data.date),
      description: parsed.data.description,
      amountPence: amountBig,
      vatRateBp: parsed.data.vatRateBp ?? null,
      vatAmountPence:
        parsed.data.vatAmountPence !== null && parsed.data.vatAmountPence !== undefined
          ? BigInt(parsed.data.vatAmountPence)
          : null,
      isVatReclaimable: parsed.data.isVatReclaimable,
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
