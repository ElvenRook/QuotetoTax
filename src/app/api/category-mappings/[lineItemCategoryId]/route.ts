import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { deleteCategoryMapping } from "@/server/tax-quarters";
import { handleApiError, jsonOk } from "@/server/api-utils";

// DELETE /api/category-mappings/[lineItemCategoryId] — remove a mapping
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ lineItemCategoryId: string }> },
) {
  try {
    const session = await requireApiUser();
    const { lineItemCategoryId } = await params;
    await deleteCategoryMapping(session.user.id, lineItemCategoryId);
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
