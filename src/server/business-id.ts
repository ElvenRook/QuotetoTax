import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";

/**
 * Resolve the business ID for the current user within an organization.
 * Always requires orgId — the caller must provide the active organization.
 * Throws 404 if no business profile exists for this org.
 */
export async function requireBusinessId(ownerId: string, orgId: string): Promise<string> {
  const biz = await db.business.findFirst({
    where: { organizationId: orgId, deletedAt: null },
    select: { id: true },
  });
  if (!biz) throw new ApiError("No business profile found for this organization", 404);
  return biz.id;
}
