import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { listSuppliers, createSupplier } from "@/server/suppliers";
import { z } from "zod";

const CreateSupplierSchema = z.object({
  name: z.string().min(1).max(200),
  contactName: z.string().max(200).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(50).optional().nullable(),
  addressLine1: z.string().max(200).optional().nullable(),
  addressLine2: z.string().max(200).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  county: z.string().max(100).optional().nullable(),
  postcode: z.string().max(20).optional().nullable(),
  website: z.string().url().optional().nullable(),
  vatNumber: z.string().max(30).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

/** GET /api/suppliers — list all suppliers */
export async function GET() {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "client:read"); // using client:read as proxy for supplier read
    const suppliers = await listSuppliers(org.businessId);
    return jsonOk(suppliers);
  } catch (e) {
    return handleApiError(e);
  }
}

/** POST /api/suppliers — create a new supplier */
export async function POST(req: NextRequest) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "client:create"); // using client:create as proxy for supplier create

    const rl = rateLimitHeaders(`supplier:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = CreateSupplierSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const supplier = await createSupplier(org.businessId, parsed.data);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "supplier.created",
      metadata: { entity: "Supplier", entityId: supplier.id, name: supplier.name },
    });

    return jsonOk(supplier, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
