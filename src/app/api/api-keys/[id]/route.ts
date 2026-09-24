import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { revokeApiKey } from "@/server/api-keys";
import { rateLimitHeaders } from "@/server/rate-limit";

/** DELETE /api/api-keys/[id] — revoke an API key */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:update");
    const _rl = rateLimitHeaders(`mut:delete:${org.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    await revokeApiKey(org.businessId, id);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "api_key.revoked",
      metadata: { entity: "ApiKey", entityId: id },
    });

    return jsonOk({ revoked: true });
  } catch (e) {
    return handleApiError(e);
  }
}
