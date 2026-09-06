import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { listCustomFields, createCustomField, CUSTOM_FIELD_TYPES } from "@/server/clients";
import { requireBusinessId } from "@/server/business-id";

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(CUSTOM_FIELD_TYPES).default("TEXT"),
});

// GET /api/clients/custom-fields
export async function GET() {
  try {
    const session = await requireApiUser();
    const fields = await listCustomFields(session.user.id);
    return jsonOk({ fields });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/clients/custom-fields
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const limited = rateLimitHeaders(`client-fields:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return jsonError("Please check the field details", 400);
    const field = await createCustomField(session.user.id, parsed.data.name, parsed.data.type);
    const businessId = await requireBusinessId(session.user.id);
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