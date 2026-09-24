import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { createApiKey, listApiKeys } from "@/server/api-keys";
import { z } from "zod";

/** AP-05: allowlist of scopes v1 routes actually enforce. */
export const API_KEY_SCOPES = ["read:quotes", "read:invoices", "read:clients"] as const;

const CreateApiKeySchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1).max(20),
  expiresAt: z.string().datetime().optional().nullable(),
});

/** GET /api/api-keys — list all API keys */
export async function GET() {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:read");
    const keys = await listApiKeys(org.businessId);
    return jsonOk(keys);
  } catch (e) {
    return handleApiError(e);
  }
}

/** POST /api/api-keys — create a new API key */
export async function POST(req: NextRequest) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:update");

    const rl = rateLimitHeaders(`api-key:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = CreateApiKeySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const { key, apiKey } = await createApiKey(
      org.businessId,
      parsed.data.name,
      parsed.data.scopes,
      parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "api_key.created",
      metadata: { entity: "ApiKey", entityId: apiKey.id, name: apiKey.name },
    });

    // Return the full key only on creation
    return jsonOk({ ...apiKey, key }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
