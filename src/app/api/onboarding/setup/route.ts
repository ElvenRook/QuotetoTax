import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { businessCreateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

/**
 * POST /api/onboarding/setup — atomic first-run setup.
 *
 * Creates Organization + Member + Business + BusinessSettings in one
 * transaction, and sets activeOrganizationId on the user's session.
 * Idempotent: if the user already has a business, returns early.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const limited = rateLimitHeaders(`onboarding-setup:${getClientIp(req)}`, { limit: 5, windowMs: 60_000 });
    if (limited) return limited;

    // Idempotent — skip if business already exists
    const existing = await db.business.findFirst({
      where: { ownerId: session.user.id, deletedAt: null },
    });
    if (existing) {
      return jsonOk({ businessId: existing.id, alreadySetup: true });
    }

    const body = await readJson(req);
    const parsed = businessCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the business details", 400, parsed.error.flatten().fieldErrors);
    }

    const data = parsed.data;
    const slug = makeSlug(data.name, session.user.id);
    await assertSlugAvailable(slug);

    const result = await db.$transaction(async (tx) => {
      // 1. Create Organization (id = cuid, slug from business name)
      const org = await tx.organization.create({
        data: {
          id: crypto.randomUUID(),
          name: data.name,
          slug,
        },
      });

      // 2. Create Member (owner role)
      await tx.member.create({
        data: {
          organizationId: org.id,
          userId: session.user.id,
          role: "owner",
        },
      });

      // 3. Create Business linked to org
      const business = await tx.business.create({
        data: {
          ownerId: session.user.id,
          organizationId: org.id,
          name: data.name,
          slug,
          contactName: data.contactName?.trim() || null,
          addressLine1: data.addressLine1?.trim() || null,
          addressLine2: data.addressLine2?.trim() || null,
          city: data.city?.trim() || null,
          county: data.county?.trim() || null,
          postcode: data.postcode?.trim() || null,
          phone: data.phone?.trim() || null,
          email: data.email?.trim() || null,
          website: data.website?.trim() || null,
          registrationNo: data.registrationNo?.trim() || null,
          vatNumber: data.vatNumber?.trim() || null,
        },
      });

      // 4. Create BusinessSettings with defaults
      await tx.businessSettings.create({
        data: {
          businessId: business.id,
          vatRateBp: typeof data.vatRateBp === "number" ? data.vatRateBp : 2000,
          validityDays: typeof data.validityDays === "number" ? data.validityDays : 30,
          ...(data.paymentTerms ? { paymentTerms: data.paymentTerms } : {}),
          ...(data.defaultTermsAndConditions ? { defaultTermsAndConditions: data.defaultTermsAndConditions } : {}),
        },
      });

      // 5. Set activeOrganizationId on all user sessions
      await tx.session.updateMany({
        where: { userId: session.user.id },
        data: { activeOrganizationId: org.id },
      });

      return { businessId: business.id, orgId: org.id };
    });

    await writeAudit({
      action: "business.create",
      businessId: result.businessId,
      userId: session.user.id,
      ip: getClientIp(req),
    });

    return jsonOk({ businessId: result.businessId, orgId: result.orgId }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// Helpers (duplicated from businesses.ts to avoid server-only import)
// ---------------------------------------------------------------------------

function makeSlug(name: string, ownerId: string): string {
  const base = (name || "business")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "business";
  const suffix = ownerId.slice(-6);
  return `${base}-${suffix}`.slice(0, 80);
}

async function assertSlugAvailable(slug: string) {
  const existing = await db.business.findUnique({ where: { slug } });
  if (existing) throw new ApiError("A business with this name already exists", 409);
}
