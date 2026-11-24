import { NextRequest } from "next/server";
import { authenticateApiKey, requireScope, v1Ok, v1Error, ApiKeyAuthError, v1RateLimit } from "../auth";
import { db } from "@/server/db";

/** GET /api/v1/clients — list clients */
export async function GET(req: NextRequest) {
  try {
    const { businessId, scopes, keyId } = await authenticateApiKey(req);
    const rate = v1RateLimit(keyId, req);
    if ("response" in rate) return rate.response;
    requireScope(scopes, "read:clients");

    const url = new URL(req.url);
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50"), 100);
    const cursor = url.searchParams.get("cursor");

    const clients = await db.client.findMany({
      where: { businessId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = clients.length > limit;
    const data = hasMore ? clients.slice(0, limit) : clients;

    return v1Ok(
      {
        items: data.map(c => ({
          id: c.id,
          name: c.name,
          companyName: c.companyName,
          email: c.email,
          phone: c.phone,
          address: [c.addressLine1, c.addressLine2, c.city, c.county, c.postcode].filter(Boolean).join(", "),
          createdAt: c.createdAt.toISOString(),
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
