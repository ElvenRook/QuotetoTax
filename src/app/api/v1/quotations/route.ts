import { NextRequest } from "next/server";
import { authenticateApiKey, requireScope, v1Ok, v1Error, ApiKeyAuthError } from "../auth";
import { db } from "@/server/db";

/** GET /api/v1/quotations — list quotations */
export async function GET(req: NextRequest) {
  try {
    const { businessId, scopes } = await authenticateApiKey(req);
    requireScope(scopes, "read:quotes");

    const url = new URL(req.url);
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50"), 100);
    const cursor = url.searchParams.get("cursor");
    const status = url.searchParams.get("status");

    const where: Record<string, unknown> = { businessId };
    if (status) where.status = status;

    const quotes = await db.quotation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { client: { select: { name: true } } },
    });

    const hasMore = quotes.length > limit;
    const data = hasMore ? quotes.slice(0, limit) : quotes;

    return v1Ok({
      items: data.map(q => ({
        id: q.id,
        quoteNumber: q.quoteNumber,
        status: q.status,
        title: q.title,
        clientName: q.client?.name ?? null,
        grandTotalPence: q.grandTotalPence ? Number(q.grandTotalPence) : null,
        createdAt: q.createdAt.toISOString(),
      })),
      nextCursor: hasMore ? data[data.length - 1].id : null,
    });
  } catch (e) {
    if (e instanceof ApiKeyAuthError) return v1Error(e.message, e.status);
    return v1Error("Internal server error", 500);
  }
}
