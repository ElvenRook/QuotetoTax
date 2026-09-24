import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCategoryMappings, upsertCategoryMapping } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

const mappingSchema = z.object({
  lineItemCategoryId: z.string().min(1),
  hmrcCategoryId: z.string().min(1),
});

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
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const body = await readJson(req);
    const parsed = mappingSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const mapping = await upsertCategoryMapping(
      session.user.id,
      businessId,
      parsed.data.lineItemCategoryId,
      parsed.data.hmrcCategoryId,
    );
    return jsonOk(mapping);
  } catch (e) {
    return handleApiError(e);
  }
}
