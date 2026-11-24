import { NextRequest } from "next/server";
import { authenticateApiKey, requireScope, v1Ok, v1Error, ApiKeyAuthError, v1RateLimit } from "../../auth";
import { db } from "@/server/db";

/** GET /api/v1/clients/[id] — get a client */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { businessId, scopes, keyId } = await authenticateApiKey(_req);
    const rate = v1RateLimit(keyId, _req);
    if ("response" in rate) return rate.response;
    requireScope(scopes, "read:clients");
    const { id } = await params;

    const client = await db.client.findFirst({
      where: { id, businessId, deletedAt: null },
    });

    if (!client) return v1Error("Client not found", 404);

    return v1Ok(
      {
        id: client.id,
        name: client.name,
        companyName: client.companyName,
        email: client.email,
        phone: client.phone,
        mobile: client.mobile,
        address: {
          line1: client.addressLine1,
          line2: client.addressLine2,
          city: client.city,
          county: client.county,
          postcode: client.postcode,
        },
        vatNumber: client.vatNumber,
        notes: client.notes,
        createdAt: client.createdAt.toISOString(),
        updatedAt: client.updatedAt.toISOString(),
      },
      200,
      rate.headers,
    );
  } catch (e) {
    if (e instanceof ApiKeyAuthError) return v1Error(e.message, e.status, e.code);
    return v1Error("Internal server error", 500);
  }
}
