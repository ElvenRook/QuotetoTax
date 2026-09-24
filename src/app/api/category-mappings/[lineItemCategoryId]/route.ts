import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { deleteCategoryMapping } from "@/server/tax-quarters";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// DELETE /api/category-mappings/[lineItemCategoryId] — remove a mapping
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ lineItemCategoryId: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:create");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { lineItemCategoryId } = await params;
    await deleteCategoryMapping(session.user.id, businessId, lineItemCategoryId);
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
