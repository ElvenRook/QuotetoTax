import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import {
  createBusiness,
  getBusinessWithSettings,
  updateBusiness,
  updateBusinessSettings,
} from "@/server/businesses";
import { businessCreateSchema, businessUpdateSchema, businessSettingsUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/business — current business + settings
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:read");
    const business = await getBusinessWithSettings(session.user.id, businessId);
    if (!business) {
      return jsonOk({ business: null, settings: null });
    }
    return jsonOk(serializeBusiness(business));
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/business — create business + default settings (onboarding)
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId, orgId } = orgCtx;
    authorizeOrg(orgCtx, "business:create");
    const limited = rateLimitHeaders(`create-business:${getClientIp(req)}`, { limit: 10, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = businessCreateSchema.safeParse(body);
    if (!parsed.success) return jsonError("Please check the business details", 400, parsed.error.flatten().fieldErrors);

    const business = await createBusiness(session.user.id, parsed.data, businessId);
    await writeAudit({
      action: "business.create",
      organizationId: orgId,
      businessId: business.id,
      userId: session.user.id,
      ip: getClientIp(req),
    });

    const withSettings = await getBusinessWithSettings(session.user.id, businessId);
    broadcast(businessId, { type: "data-changed", domain: "business" });
    return jsonOk(serializeBusiness(withSettings!), 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/business — update profile and/or settings
export async function PATCH(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId, orgId } = orgCtx;
    authorizeOrg(orgCtx, "business:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const body = await readJson(req);
    const { profile, settings } = splitPatch(body);

    if (profile) {
      const parsedProfile = businessUpdateSchema.safeParse(profile);
      if (!parsedProfile.success) {
        return jsonError("Please check the business details", 400, parsedProfile.error.flatten().fieldErrors);
      }
      await updateBusiness(session.user.id, parsedProfile.data, businessId);
    }

    if (settings) {
      const parsedSettings = businessSettingsUpdateSchema.safeParse(settings);
      if (!parsedSettings.success) {
        return jsonError("Please check the business settings", 400, parsedSettings.error.flatten().fieldErrors);
      }
      await updateBusinessSettings(session.user.id, parsedSettings.data, businessId);
    }

    await writeAudit({
      action: "business.update",
      organizationId: orgId,
      businessId,
      userId: session.user.id,
      ip: getClientIp(req),
    });

    const withSettings = await getBusinessWithSettings(session.user.id, businessId);
    broadcast(businessId, { type: "data-changed", domain: "business" });
    return jsonOk(serializeBusiness(withSettings!));
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------

function splitPatch(body: Record<string, unknown>) {
  const profileKeys = [
    "name",
    "contactName",
    "addressLine1",
    "addressLine2",
    "city",
    "county",
    "postcode",
    "phone",
    "email",
    "website",
    "registrationNo",
    "vatNumber",
  ];
  const defaultSettingsKeys = [
    "currency",
    "vatRateBp",
    "defaultLabourMarkupBp",
    "defaultMaterialMarkupBp",
    "defaultOverheadPctBp",
    "defaultProfitPctBp",
    "defaultContingencyPctBp",
    "defaultDiscountType",
    "defaultDiscountValueBp",
    "defaultLabourRatePence",
    "defaultTermsAndConditions",
    "includeCancellationNotice",
    "defaultVariationClause",
    "defaultDayRatePence",
    "defaultCalloutRatePence",
    "priceFluctuationThresholdBp",
    "priceFixPeriodDays",
    "bankAccountName",
    "bankSortCode",
    "bankAccountNumber",
    "bankName",
    "paymentLinkUrl",
    "quoteNumberFormat",
    "businessHours",
    "defaultEmailSubject",
    "defaultEmailMessage",
    "validityDays",
    "paymentTerms",
    "vatNumber",
    "isVatRegistered",
    "invoiceNumberFormat",
    "creditNoteNumberFormat",
    "defaultInvoicePaymentTerms",
    "defaultInvoicePaymentDays",
    "statutoryInterestBaseRateBp",
    "recurringInvoiceRemindDays",
    "aiPrivacyMode",
    "bankAutoMatchEnabled",
    "accountingMethod",
    "reminderConfigJson",
    "mileageRateConfig",
    "bankPaymentReference",
    "taxFormPreference",
    "brandColor",
    "xeroPushEnabled",
    "xeroAccountMappingJson",
    "qboPushEnabled",
    "qboAccountMappingJson",
  ];
  const profile: Record<string, unknown> = {};
  const settings: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (profileKeys.includes(k)) profile[k] = v;
    else if (defaultSettingsKeys.includes(k)) settings[k] = v;
  }
  return { profile: isEmpty(profile) ? null : profile, settings: isEmpty(settings) ? null : settings };
}

function isEmpty(o: Record<string, unknown>): boolean {
  return Object.keys(o).length === 0;
}

function serializeBusiness(b: Awaited<ReturnType<typeof getBusinessWithSettings>>) {
  if (!b) return { business: null, settings: null };
  const { settings, ...business } = b;
  return {
    business: {
      ...business,
      hasLogo: Boolean(business.logoData),
      logoData: undefined,
    },
    settings: settings
      ? {
          ...settings,
          defaultLabourRatePence: settings.defaultLabourRatePence?.toString() ?? null,
          defaultDayRatePence: settings.defaultDayRatePence?.toString() ?? null,
          defaultCalloutRatePence: settings.defaultCalloutRatePence?.toString() ?? null,
        }
      : null,
  };
}