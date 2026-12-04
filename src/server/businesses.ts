import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import type { Prisma, Business } from "@prisma/client";

/**
 * Business DAO — every query is tenant-scoped by the owning user.
 * Users can only ever see/create/update their own business.
 */

export async function getBusinessByOwnerIdOrDefault(ownerId: string): Promise<Business | null> {
  return db.business.findFirst({
    where: { ownerId, deletedAt: null },
    orderBy: { createdAt: "asc" },
  });
}

export async function getBusinessIdForOwner(ownerId: string): Promise<string | null> {
  const business = await getBusinessByOwnerIdOrDefault(ownerId);
  return business?.id ?? null;
}

export async function getBusinessWithSettings(ownerId: string, businessId?: string) {
  const business = businessId
    ? await db.business.findFirst({ where: { id: businessId, ownerId, deletedAt: null }, include: { settings: true } })
    : await db.business.findFirst({ where: { ownerId, deletedAt: null }, include: { settings: true }, orderBy: { createdAt: "asc" } });
  if (!business) return null;
  // every business is created with settings, but guard for safety
  const settings = business.settings ?? (await createDefaultSettings(business.id));
  return { ...business, settings };
}

export type BusinessCreateInput = Omit<Prisma.BusinessUncheckedCreateInput, "ownerId" | "slug"> &
  Partial<Prisma.BusinessSettingsUncheckedCreateInput>;

export async function createBusiness(ownerId: string, input: BusinessCreateInput, _businessId?: string) {
  const existing = await db.business.findFirst({ where: { ownerId } });
  if (existing) throw new ApiError("A business profile already exists for this account.", 409);
  const slug = makeSlug(input.name, ownerId);
  await assertSlugAvailable(slug);
  return db.$transaction(async (tx) => {
    const business = await tx.business.create({
      data: {
        ownerId,
        name: input.name,
        slug,
        contactName: input.contactName?.trim() || null,
        addressLine1: input.addressLine1?.trim() || null,
        addressLine2: input.addressLine2?.trim() || null,
        city: input.city?.trim() || null,
        county: input.county?.trim() || null,
        postcode: input.postcode?.trim() || null,
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        website: input.website?.trim() || null,
        registrationNo: input.registrationNo?.trim() || null,
        vatNumber: input.vatNumber?.trim() || null,
      },
    });
    await tx.businessSettings.create({
      data: {
        ...createDefaultSettingsData(input),
        businessId: business.id,
      },
    });
    return business;
  });
}

function createDefaultSettingsData(
  input: Partial<Prisma.BusinessSettingsUncheckedCreateInput>,
): Prisma.BusinessSettingsUncheckedCreateWithoutBusinessInput {
  return {
    vatRateBp: typeof input.vatRateBp === "number" ? input.vatRateBp : 2000,
    validityDays: typeof input.validityDays === "number" ? input.validityDays : 30,
    ...(input.paymentTerms ? { paymentTerms: input.paymentTerms } : {}),
    ...(input.quoteNumberFormat ? { quoteNumberFormat: input.quoteNumberFormat } : {}),
    ...(input.defaultTermsAndConditions ? { defaultTermsAndConditions: input.defaultTermsAndConditions } : {}),
  };
}

export async function updateBusiness(
  ownerId: string,
  data: JsonPatch,
  businessId?: string,
): Promise<Business> {
  const existing = businessId
    ? await db.business.findFirst({ where: { id: businessId, ownerId, deletedAt: null } })
    : await getBusinessByOwnerIdOrDefault(ownerId);
  if (!existing) throw new ApiError("Business not found", 404);

  const allowed = pick(data, [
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
  ]);
  return db.business.update({
    where: { id: existing.id },
    data: sanitizeStrings(allowed),
  });
}

export async function updateBusinessSettings(ownerId: string, data: JsonPatch, businessId?: string) {
  const existing = businessId
    ? await db.business.findFirst({ where: { id: businessId, ownerId, deletedAt: null } })
    : await getBusinessByOwnerIdOrDefault(ownerId);
  if (!existing) throw new ApiError("Business not found", 404);
  const allowed = pick(data, [
    "currency",
    "vatRateBp",
    "vatNumber",
    "paymentTerms",
    "validityDays",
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
    "defaultDepositPercentBp",
    "requireDeposit",
    "bankAccountName",
    "bankSortCode",
    "bankAccountNumber",
    "bankName",
    "paymentLinkUrl",
    "quoteNumberFormat",
    "businessHours",
    "defaultEmailSubject",
    "defaultEmailMessage",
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
    "checklistTemplatesJson",
    "mileageRateConfig",
    "bankPaymentReference",
    "gasSafeRegistrationNumber",
    "niceicRegistrationNumber",
    "ecaRegistrationNumber",
    "competentPersonSchemeId",
    "defaultCertReminderDays",
    "taxFormPreference",
    "brandColor",
    "xeroPushEnabled",
    "xeroAccountMappingJson",
    "qboPushEnabled",
    "qboAccountMappingJson",
  ]);
  const cleaned = sanitizeNumbers(allowed, [
    "vatRateBp",
    "validityDays",
    "defaultLabourMarkupBp",
    "defaultMaterialMarkupBp",
    "defaultOverheadPctBp",
    "defaultProfitPctBp",
    "defaultContingencyPctBp",
    "defaultDiscountValueBp",
    "defaultInvoicePaymentDays",
    "statutoryInterestBaseRateBp",
    "priceFluctuationThresholdBp",
    "priceFixPeriodDays",
    "defaultDepositPercentBp",
    "recurringInvoiceRemindDays",
    "defaultCertReminderDays",
  ]);

  // Background auto-match cut-off (server-managed, never client-writable):
  // a false→true transition stamps bankAutoMatchEnabledAt = now, so only rows
  // imported from that moment on are eligible — enabling the toggle never
  // auto-posts the existing backlog. Repeated saves while already enabled
  // leave the stamp untouched (the cut-off must not slide forward).
  if (typeof cleaned.bankAutoMatchEnabled === "boolean") {
    const current = await db.businessSettings.findUnique({
      where: { businessId: existing.id },
      select: { bankAutoMatchEnabled: true, bankAutoMatchEnabledAt: true },
    });
    if (cleaned.bankAutoMatchEnabled && !current?.bankAutoMatchEnabled) {
      cleaned.bankAutoMatchEnabledAt = new Date();
    }
  }

  return db.businessSettings.update({
    where: { businessId: existing.id },
    data: cleaned,
  });
}

export async function setBusinessLogo(ownerId: string, data: Buffer, mimeType: string, sizeBytes: number, businessId?: string) {
  const existing = businessId
    ? await db.business.findFirst({ where: { id: businessId, deletedAt: null } })
    : await getBusinessByOwnerIdOrDefault(ownerId);
  if (!existing) throw new ApiError("Business not found", 404);
  return db.business.update({
    where: { id: existing.id },
    data: { logoData: new Uint8Array(data), logoMimeType: mimeType, logoSizeBytes: sizeBytes },
  });
}

export async function getBusinessLogo(ownerId: string, businessId?: string) {
  const existing = businessId
    ? await db.business.findFirst({ where: { id: businessId, deletedAt: null } })
    : await getBusinessByOwnerIdOrDefault(ownerId);
  if (!existing?.logoData) return null;
  return {
    data: existing.logoData,
    mimeType: existing.logoMimeType ?? "image/png",
    sizeBytes: existing.logoSizeBytes ?? 0,
  };
}

export async function clearBusinessLogo(ownerId: string, businessId?: string) {
  const existing = businessId
    ? await db.business.findFirst({ where: { id: businessId, deletedAt: null } })
    : await getBusinessByOwnerIdOrDefault(ownerId);
  if (!existing) throw new ApiError("Business not found", 404);
  return db.business.update({
    where: { id: existing.id },
    data: { logoData: null, logoMimeType: null, logoSizeBytes: null },
  });
}

/**
 * Look up the active business for an owner, returning its id, VAT number and
 * settings.  Throws 404 if no business or settings exist.
 *
 * This is the single shared implementation previously duplicated as
 * `resolveBusiness()` in invoices.ts, quotations.ts and recurring-invoices.ts.
 */
export async function resolveBusiness(ownerId: string) {
  const biz = await getBusinessWithSettings(ownerId);
  if (!biz || !biz.settings) throw new ApiError("No business profile found", 404);
  return { businessId: biz.id, organizationId: biz.organizationId ?? "", vatNumber: biz.vatNumber ?? null, settings: biz.settings };
}

async function createDefaultSettings(businessId: string) {
  return db.businessSettings.create({
    data: { businessId },
  });
}

function makeSlug(name: string, ownerId: string): string {
  const base = (name || "business").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "business";
  const suffix = ownerId.slice(-6);
  return `${base}-${suffix}`.slice(0, 80);
}

async function assertSlugAvailable(slug: string) {
  const existing = await db.business.findUnique({ where: { slug } });
  if (existing) throw new ApiError("A business with this name already exists", 409);
}

// ---- tiny object helpers ------------------------------------------------

type JsonPatch = Record<string, unknown>;

function pick(obj: JsonPatch, keys: string[]): JsonPatch {
  const out: JsonPatch = {};
  for (const k of keys) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
}

function sanitizeStrings(obj: JsonPatch): JsonPatch {
  const out: JsonPatch = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}

function sanitizeNumbers(obj: JsonPatch, intKeys: string[]): JsonPatch {
  const out: JsonPatch = {};
  const bigIntKeys = ["defaultLabourRatePence", "defaultDayRatePence", "defaultCalloutRatePence"];
  for (const [k, v] of Object.entries(obj)) {
    if (intKeys.includes(k)) {
      const n = Number(v);
      out[k] = Number.isInteger(n) ? n : undefined;
    } else if (bigIntKeys.includes(k)) {
      out[k] = v === null ? null : typeof v === "number" ? BigInt(Math.round(v)) : undefined;
    } else {
      out[k] = typeof v === "string" ? v.trim() : v;
    }
  }
  return out;
}