import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { listCustomFields, createCustomField, CUSTOM_FIELD_TYPES } from "@/server/clients";

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(CUSTOM_FIELD_TYPES).default("TEXT"),
});

// GET /api/clients/custom-fields
export async function GET() {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:read");
    const fields = await listCustomFields(businessId);
    return jsonOk({ fields });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/clients/custom-fields
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:create");
    const limited = rateLimitHeaders(`client-fields:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return jsonError("Please check the field details", 400);
    const field = await createCustomField(businessId, parsed.data.name, parsed.data.type);
    await writeAudit({
      action: "client.field.create",
      userId: session.user.id,
      businessId,
      metadata: { fieldId: field.id, name: field.name, type: field.type },
      ip: getClientIp(req),
    });
    return jsonOk({ field }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}