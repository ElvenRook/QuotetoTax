import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getHmrcCategories } from "@/server/tax-quarters";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/hmrc-categories — list all HMRC expense categories
export async function GET(_req: NextRequest) {
  try {
    await requireApiUser();
    const categories = await getHmrcCategories();
    return jsonOk(categories);
  } catch (e) {
    return handleApiError(e);
  }
}
