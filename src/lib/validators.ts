import { z } from "zod";

// ---------------------------------------------------------------------------
// Shared request schemas — all server routes validate against these.
// Values are UK-centric: GBP, dd/mm/yyyy, UK postcode-shaped fields.
// ---------------------------------------------------------------------------

export const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : v),
    z.string().trim().max(max).optional(),
  );

export const optionalEmail = z.preprocess(
  (v) => (v === undefined || v === "" ? undefined : v),
  z.email().max(254).optional(),
);

export const optionalUrl = z.preprocess(
  (v) => (v === undefined || v === "" ? undefined : v),
  z.url().max(2048).optional(),
);

export const bpInt = z.number().int().min(0).max(100_000); // 0..1000%
export const penceInt = z.number().int().safe();

export const businessCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  contactName: optionalText(120),
  addressLine1: optionalText(120),
  addressLine2: optionalText(120),
  city: optionalText(80),
  county: optionalText(80),
  postcode: optionalText(16),
  phone: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : v),
    z.string().trim().max(32).regex(/^[+()0-9\s-]*$/, "Invalid phone number").optional(),
  ),
  email: optionalEmail,
  website: optionalUrl,
  registrationNo: optionalText(64),
  vatNumber: optionalText(32),
});

export const businessSettingsUpdateSchema = z.object({
  currency: z.enum(["GBP"]).optional(),
  vatRateBp: bpInt.optional(),
  vatNumber: optionalText(32),
  paymentTerms: optionalText(1600),
  validityDays: z.number().int().min(1).max(3650).optional(),
  defaultLabourMarkupBp: bpInt.optional(),
  defaultMaterialMarkupBp: bpInt.optional(),
  defaultOverheadPctBp: bpInt.optional(),
  defaultProfitPctBp: bpInt.optional(),
  defaultContingencyPctBp: bpInt.optional(),
  defaultDiscountType: z.enum(["PERCENT", "FIXED"]).optional(),
  defaultDiscountValueBp: z.number().int().min(0).optional(),
  defaultLabourRatePence: penceInt.optional().nullable(),
  defaultTermsAndConditions: optionalText(10_000),
  bankDetailsJson: optionalText(2000),
  quoteNumberFormat: optionalText(120),
  defaultEmailSubject: optionalText(300),
  defaultEmailMessage: optionalText(8000),
});

export const businessUpdateSchema = businessCreateSchema.partial();

export const clientSchema = z.object({
  name: z.string().trim().min(1).max(120),
  companyName: optionalText(120),
  addressLine1: optionalText(120),
  addressLine2: optionalText(120),
  city: optionalText(80),
  county: optionalText(80),
  postcode: optionalText(16),
  phone: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : v),
    z.string().trim().max(32).regex(/^[+()0-9\s-]*$/, "Invalid phone number").optional(),
  ),
  email: optionalEmail,
  notes: optionalText(4000),
});

export const clientUpdateSchema = clientSchema.partial();

export const lineItemSchema = z.object({
  id: z.string().optional(),
  category: z.enum(["LABOUR", "MATERIAL", "EQUIPMENT", "SUBCONTRACTOR", "TRAVEL", "DISPOSAL", "OTHER"]),
  description: z.string().trim().max(500),
  quantity: z.number().min(0).max(1_000_000_000).finite(),
  unit: z.string().trim().max(32).default(""),
  unitCostPence: penceInt.min(0).nullish(),
  labourHours: z.number().min(0).max(1_000_000).finite().nullish(),
  labourRatePencePerHour: penceInt.min(0).nullish(),
  markupBp: bpInt.nullish(),
  isConfirmed: z.boolean().optional(),
  isAiSuggested: z.boolean().optional(),
});

export const lineItemsUpdateSchema = z.object({
  lineItems: z.array(lineItemSchema).max(500),
});

export const percentBpInput = z.string().trim().transform((s, ctx) => {
  const cleaned = s.replace(/%/g, "").replace(/[,\s]/g, "");
  if (!/^-?\d{1,4}(\.\d{1,4})?$/.test(cleaned)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid percentage" });
    return z.NEVER;
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid percentage" });
    return z.NEVER;
  }
  return Math.round(n * 100);
});

export const moneyInputSchema = z.string().trim().transform((s, ctx) => {
  const cleaned = s.replace(/[£,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    ctx.addIssue({ code: "custom", message: "Enter a valid amount" });
    return z.NEVER;
  }
  const [whole, frac] = cleaned.split(".");
  const w = whole === "" ? 0 : Number(whole);
  const f = frac ? Number(frac.padEnd(2, "0")) : 0;
  const pence = Math.abs(w) * 100 + f;
  return (cleaned.startsWith("-") ? -pence : pence);
});

// ---- Quotations -----------------------------------------------------------

export const lineItemSchema = z.object({
  id: z.string().optional(),
  category: z.enum(["LABOUR", "MATERIAL", "EQUIPMENT", "SUBCONTRACTOR", "TRAVEL", "DISPOSAL", "OTHER"]),
  description: z.string().trim().max(500),
  quantity: z.number().min(0).max(1_000_000_000).finite(),
  unit: z.string().trim().max(32).default(""),
  unitCostPence: z.number().int().min(0).nullish(),
  labourHours: z.number().min(0).max(1_000_000).finite().nullish(),
  labourRatePencePerHour: z.number().int().min(0).nullish(),
  markupBp: z.number().int().min(0).max(100_000).nullish(),
  isConfirmed: z.boolean().optional(),
  isAiSuggested: z.boolean().optional(),
  isManual: z.boolean().optional(),
});

export const lineItemsSchema = z.array(lineItemSchema).max(500);

const dateInputSchema = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd"),
);

export const quotationPatchSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).optional(),
  siteAddressLine1: optionalText(120),
  siteAddressLine2: optionalText(120),
  siteCity: optionalText(80),
  sitePostcode: optionalText(16),
  siteContact: optionalText(120),
  startDate: dateInputSchema.nullable(),
  completionDate: dateInputSchema.nullable(),
  numWorkers: z.number().int().min(0).max(500).nullable().optional(),
  estimatedManHours: z.number().int().min(0).max(10_000_000).nullable().optional(),
  workingHours: optionalText(200),
  scheduleNotes: optionalText(4000),
  vatRateBp: bpInt.optional(),
  labourMarkupBp: bpInt.optional(),
  materialMarkupBp: bpInt.optional(),
  overheadPctBp: bpInt.optional(),
  profitPctBp: bpInt.optional(),
  contingencyPctBp: bpInt.optional(),
  discountType: z.enum(["PERCENT", "FIXED"]).optional(),
  discountValueBp: z.number().int().min(0).optional(),
  paymentTerms: optionalText(1600),
  validityDays: z.number().int().min(1).max(3650).optional(),
  validUntil: dateInputSchema.nullable(),
});

export const quotationCandidateSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  title: z.string().trim().max(200).optional(),
});

export const quotationStatusSchema = z.object({
  status: z.enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"]),
});