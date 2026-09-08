import "server-only";

import { getBusinessWithSettings } from "@/server/businesses";
import { ApiError } from "@/server/errors";

/**
 * Resolve the authenticated owner's business ID.
 * Throws 404 if no business profile exists.
 */
export async function requireBusinessId(ownerId: string): Promise<string> {
  const biz = await getBusinessWithSettings(ownerId);
  if (!biz) throw new ApiError("No business profile found", 404);
  return biz.id;
}
