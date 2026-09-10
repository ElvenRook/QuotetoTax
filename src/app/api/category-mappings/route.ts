import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCategoryMappings, upsertCategoryMapping } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";

// GET /api/category-mappings — list current business's category mappings
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:read");
    const mappings = await getCategoryMappings(session.user.id, businessId);
    return jsonOk(mappings);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/category-mappings — upsert a mapping
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:create");
    const body = await readJson(req);

    if (!body.lineItemCategoryId || typeof body.lineItemCategoryId !== "string") {
      return jsonError("lineItemCategoryId is required", 400);
    }
    if (!body.hmrcCategoryId || typeof body.hmrcCategoryId !== "string") {
      return jsonError("hmrcCategoryId is required", 400);
    }

    const mapping = await upsertCategoryMapping(
      session.user.id,
      businessId,
      body.lineItemCategoryId,
      body.hmrcCategoryId,
    );
    return jsonOk(mapping);
  } catch (e) {
    return handleApiError(e);
  }
}
