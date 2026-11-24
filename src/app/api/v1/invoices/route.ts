import { NextRequest } from "next/server";
import { authenticateApiKey, requireScope, v1Ok, v1Error, ApiKeyAuthError, v1RateLimit } from "../auth";
import { db } from "@/server/db";

/** GET /api/v1/invoices — list invoices */
export async function GET(req: NextRequest) {
  try {
    const { businessId, scopes, keyId } = await authenticateApiKey(req);
    const rate = v1RateLimit(keyId, req);
    if ("response" in rate) return rate.response;
    requireScope(scopes, "read:invoices");

    const url = new URL(req.url);
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50"), 100);
    const cursor = url.searchParams.get("cursor");
    const status = url.searchParams.get("status");

    const where: Record<string, unknown> = { businessId };
    if (status) where.status = status;

    const invoices = await db.invoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { client: { select: { name: true } } },
    });

    const hasMore = invoices.length > limit;
    const data = hasMore ? invoices.slice(0, limit) : invoices;

    return v1Ok(
      {
        items: data.map(inv => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          status: inv.status,
          type: inv.type,
          clientName: inv.client?.name ?? null,
          grandTotalPence: Number(inv.grandTotalPence),
          issuedAt: inv.issuedAt?.toISOString() ?? null,
          createdAt: inv.createdAt.toISOString(),
        })),
        nextCursor: hasMore ? data[data.length - 1].id : null,
      },
      200,
      rate.headers,
    );
  } catch (e) {
    if (e instanceof ApiKeyAuthError) return v1Error(e.message, e.status, e.code);
    return v1Error("Internal server error", 500);
  }
}
