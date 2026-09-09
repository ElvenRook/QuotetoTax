import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { getHmrcCategories } from "@/server/tax-quarters";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/hmrc-categories — list all HMRC expense categories
export async function GET(_req: NextRequest) {
  try {
    const { role } = await requireOrg();
    authorize(role, "tax:read");
    const categories = await getHmrcCategories();
    return jsonOk(categories);
  } catch (e) {
    return handleApiError(e);
  }
}
