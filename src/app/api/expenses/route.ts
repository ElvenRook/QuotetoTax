import { NextRequest } from "next/server";
import { jsonOk, handleApiError } from "@/server/api-utils";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";

/** GET /api/expenses?unlinked=true — list expenses without a receipt attached */
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "expense:read");
    const url = new URL(req.url);
    const unlinked = url.searchParams.get("unlinked") === "true";

    if (!businessId) return jsonOk({ expenses: [] });

    const where: Record<string, unknown> = { businessId };
    if (unlinked) {
      where.receipts = { none: {} };
    }

    const expenses = await db.businessExpense.findMany({
      where,
      select: {
        id: true,
        date: true,
        description: true,
        amountPence: true,
      },
      orderBy: { date: "desc" },
      take: 200,
    });

    return jsonOk({
      expenses: expenses.map((e) => ({
        id: e.id,
        date: e.date.toISOString().split("T")[0],
        description: e.description,
        amountPence: Number(e.amountPence),
      })),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
