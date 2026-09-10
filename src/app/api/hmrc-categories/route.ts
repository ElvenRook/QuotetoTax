import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getHmrcCategories } from "@/server/tax-quarters";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/hmrc-categories — list all HMRC expense categories
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const categories = await getHmrcCategories();
    return jsonOk(categories);
  } catch (e) {
    return handleApiError(e);
  }
}
