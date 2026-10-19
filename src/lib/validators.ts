import { z } from "zod";
import { toE164 } from "@/lib/phone";
import { JOB_TASK_PRIORITIES } from "@/lib/job-pm";
import {
  MAX_CHECKLIST_NAME,
  MAX_CHECKLIST_TEMPLATES,
  MAX_TEMPLATE_ITEMS,
} from "@/lib/checklist-templates";

// ---------------------------------------------------------------------------
// Shared request schemas — all server routes validate against these.
// Values are UK-centric: GBP, dd/mm/yyyy, UK postcode-shaped fields.
// ---------------------------------------------------------------------------

export const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === undefined || v === null || v === "" ? undefined : v),
    z.string().trim().max(max).optional(),
  );

export const optionalEmail = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? undefined : v),
  z.email().max(254).optional(),
);

export const optionalUrl = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? undefined : v),
  z.url().max(2048).optional(),
);

// Loose UK phone: digits, spaces, + - ( ) . and an optional x/ext extension.
// Requires at least one digit, so free-text won't pass.
export const optionalPhone = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? undefined : v),
  z.string().trim().max(32).regex(/^(?=.*\d)[0-9+()\s.\-]*(ext|x)?\s*\d*$/i, "Invalid phone number").optional(),
);

// ---------------------------------------------------------------------------
// Clear-on-empty variants — used on UPDATE paths so that clearing a field in
// the UI actually persists as null (nullable columns) instead of being dropped
// (the old optional* helpers convert null/"" to undefined, which the DAO
// pick() silently ignores). undefined still means "leave untouched".
// ---------------------------------------------------------------------------

/** Nullable columns: null/"" both persist as null. */
export const nullableText = (max: number) =>
  z.preprocess(
    (v) => (v === undefined ? undefined : v === null || v === "" ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

export const nullableEmail = z.preprocess(
  (v) => (v === undefined ? undefined : v === null || v === "" ? null : v),
  z.email().max(254).nullable().optional(),
);

export const nullableUrl = z.preprocess(
  (v) => (v === undefined ? undefined : v === null || v === "" ? null : v),
  z.url().max(2048).nullable().optional(),
);

// Lenient URL for client websites: accepts "facebook.com/foo" (no scheme) by
// prepending https:// — CSV exports rarely include the protocol.
export const nullableLooseUrl = z.preprocess(
  (v) => {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    const s = String(v).trim();
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  },
  z.url().max(2048).nullable().optional(),
);

export const nullablePhone = z.preprocess(
  (v) => (v === undefined ? undefined : v === null || v === "" ? null : v),
  z
    .string()
    .trim()
    .max(32)
    .regex(/^(?=.*\d)[0-9+()\s.\-]*(ext|x)?\s*\d*$/i, "Invalid phone number")
    .nullable()
    .optional(),
);

/** Non-nullable string columns (have DB defaults): clearing persists as "". */
export const clearableString = (max: number) =>
  z.preprocess(
    (v) => (v === undefined ? undefined : v === null ? "" : v),
    z.string().trim().max(max).optional(),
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
  phone: optionalPhone,
  email: optionalEmail,
  website: optionalUrl,
  registrationNo: optionalText(64),
  vatNumber: optionalText(32),
  vatRateBp: bpInt.optional(),
  validityDays: z.number().int().min(1).max(3650).optional(),
  paymentTerms: optionalText(1600),
  defaultTermsAndConditions: optionalText(10_000),
});

export const businessSettingsUpdateSchema = z.object({
  currency: z.enum(["GBP"]).optional(),
  vatRateBp: bpInt.optional(),
  vatNumber: nullableText(32),
  paymentTerms: clearableString(1600),
  validityDays: z.number().int().min(1).max(3650).optional(),
  defaultLabourMarkupBp: bpInt.optional(),
  defaultMaterialMarkupBp: bpInt.optional(),
  defaultOverheadPctBp: bpInt.optional(),
  defaultProfitPctBp: bpInt.optional(),
  defaultContingencyPctBp: bpInt.optional(),
  defaultDiscountType: z.enum(["PERCENT", "FIXED"]).optional(),
  defaultDiscountValueBp: z.number().int().min(0).max(100_000).optional(),
  defaultLabourRatePence: penceInt.optional().nullable(),
  defaultTermsAndConditions: clearableString(10_000),
  includeCancellationNotice: z.boolean().optional(),
  defaultVariationClause: clearableString(5000),
  defaultDayRatePence: penceInt.optional().nullable(),
  defaultCalloutRatePence: penceInt.optional().nullable(),
  priceFluctuationThresholdBp: z.number().int().min(0).max(100_000).optional(),
  priceFixPeriodDays: z.number().int().min(0).max(365).optional(),
  defaultDepositPercentBp: z.number().int().min(0).max(100_000).optional().nullable(),
  requireDeposit: z.boolean().optional(),
  bankAccountName: nullableText(100),
  bankSortCode: nullableText(20),
  bankAccountNumber: nullableText(20),
  bankName: nullableText(100),
  quoteNumberFormat: clearableString(120),
  businessHours: nullableText(200),
  defaultEmailSubject: clearableString(300),
  defaultEmailMessage: clearableString(8000),
  isVatRegistered: z.boolean().optional(),
  invoiceNumberFormat: clearableString(120),
  creditNoteNumberFormat: clearableString(120),
  defaultInvoicePaymentTerms: clearableString(1600),
  defaultInvoicePaymentDays: z.number().int().min(1).max(3650).optional(),
  statutoryInterestBaseRateBp: z.number().int().min(0).max(20_000).optional(),
  recurringInvoiceRemindDays: z.number().int().min(0).max(365).optional(),
  aiPrivacyMode: z.boolean().optional(),
  bankAutoMatchEnabled: z.boolean().optional(),
  accountingMethod: z.enum(["cash", "accruals"]).optional(),
  reminderConfigJson: nullableText(1000),
  mileageRateConfig: nullableText(2000),
  bankPaymentReference: nullableText(50),
  gasSafeRegistrationNumber: nullableText(32),
  niceicRegistrationNumber: nullableText(32),
  ecaRegistrationNumber: nullableText(32),
  competentPersonSchemeId: nullableText(32),
  defaultCertReminderDays: z.number().int().min(1).max(365).optional(),
  brandColor: nullableText(7),
  xeroPushEnabled: z.boolean().optional(),
  xeroAccountMappingJson: nullableText(4000),
});

export const businessUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  contactName: nullableText(120),
  addressLine1: nullableText(120),
  addressLine2: nullableText(120),
  city: nullableText(80),
  county: nullableText(80),
  postcode: nullableText(16),
  phone: nullablePhone,
  email: nullableEmail,
  website: nullableUrl,
  registrationNo: nullableText(64),
  vatNumber: nullableText(32),
});

export const clientSchema = z.object({
  name: z.string().trim().min(1).max(120),
  companyName: nullableText(120),
  addressLine1: nullableText(120),
  addressLine2: nullableText(120),
  city: nullableText(80),
  county: nullableText(80),
  postcode: nullableText(16),
  phone: nullablePhone,
  mobile: nullablePhone,
  email: nullableEmail,
  website: nullableLooseUrl,
  vatNumber: nullableText(32),
  notes: nullableText(4000),
  emailChaserOptOut: z.boolean().optional(),
  smsChaserOptOut: z.boolean().optional(),
  portalEnabled: z.boolean().optional(),
});

export const clientUpdateSchema = clientSchema.partial();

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

export const specAttributeSchema = z.object({
  label: z.string().trim().min(1).max(120),
  value: z.string().trim().max(500),
});

/** Shared LineItemCategory enum values (quotation + invoice line items,
 *  job variation billing categories). */
export const lineItemCategoryEnum = z.enum([
  "LABOUR",
  "MATERIAL",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "TRAVEL",
  "DISPOSAL",
  "OTHER",
  "MILEAGE",
  "CAPITAL_ALLOWANCES",
]);

export const lineItemSchema = z.object({
  id: z.string().optional(),
  category: lineItemCategoryEnum,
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
  attributes: z.array(specAttributeSchema).max(20).optional(),
});

export const lineItemsSchema = z.array(lineItemSchema).max(500);

const dateInputSchema = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd").optional(),
);

export const quotationPatchSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).optional(),
  tradeType: nullableText(120),
  specJson: nullableText(50_000),
  siteAddressLine1: nullableText(120),
  siteAddressLine2: nullableText(120),
  siteCity: nullableText(80),
  sitePostcode: nullableText(16),
  siteContact: nullableText(120),
  startDate: dateInputSchema,
  completionDate: dateInputSchema,
  numWorkers: z.number().int().min(0).max(500).nullable().optional(),
  estimatedManHours: z.number().int().min(0).max(10_000_000).nullable().optional(),
  workingHours: nullableText(200),
  scheduleNotes: nullableText(4000),
  vatRateBp: bpInt.optional(),
  labourMarkupBp: bpInt.optional(),
  materialMarkupBp: bpInt.optional(),
  overheadPctBp: bpInt.optional(),
  profitPctBp: bpInt.optional(),
  contingencyPctBp: bpInt.optional(),
  discountType: z.enum(["PERCENT", "FIXED"]).optional(),
  discountValueBp: z.number().int().min(0).max(100_000).optional(),
  paymentTerms: clearableString(1600),
  validityDays: z.number().int().min(1).max(3650).optional(),
  validUntil: dateInputSchema,
  scopeOfWork: nullableText(5000),
  methodStatement: nullableText(20_000),
  scheduleJson: nullableText(50_000),
  riskAssessmentJson: nullableText(50_000),
  assumptionsJson: nullableText(50_000),
  exclusionsJson: nullableText(50_000),
  aiWarningsJson: z.string().max(10_000).nullish(),
  depositPercentBp: z.number().int().min(0).max(100_000).nullable().optional(),
  paymentScheduleJson: nullableText(50_000),
});

export const quotationCandidateSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  title: z.string().trim().max(200).optional(),
});

export const quotationStatusSchema = z.object({
  status: z.enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"]),
});

// ---- Calendar ------------------------------------------------------------

const requiredDateInputSchema = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd"),
);

const calendarEventStatusEnum = z.enum(["SCHEDULED", "EN_ROUTE", "ON_SITE", "COMPLETED", "CANCELLED"]);

export const calendarEventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  date: requiredDateInputSchema,
  endDate: dateInputSchema,
  notes: optionalText(2000),
  status: calendarEventStatusEnum.optional(),
  estimatedDuration: z.number().int().min(1).max(1440).nullable().optional(),
  startTime: z.string().nullable().optional(),
  location: optionalText(500),
  assignedToId: z.string().nullable().optional(),
  quotationId: z.string().nullable().optional(),
});

export const calendarEventUpdateSchema = calendarEventSchema.partial();

export const calendarEventStatusSchema = z.object({
  status: calendarEventStatusEnum,
});

// ---- Invoices ------------------------------------------------------------

export const invoiceLineItemSchema = z.object({
  id: z.string().optional(),
  description: z.string().trim().max(500),
  quantity: z.number().min(0).max(1_000_000_000).finite(),
  unit: z.string().trim().max(32).default(""),
  unitCostPence: z.number().int().min(0).nullish(),
  labourHours: z.number().min(0).max(1_000_000).finite().nullish(),
  labourRatePencePerHour: z.number().int().min(0).nullish(),
  vatRateBp: z.number().int().min(0).max(100_000).default(2000),
  isConfirmed: z.boolean().optional(),
  isAiSuggested: z.boolean().optional(),
  isManual: z.boolean().optional(),
});

export const invoiceLineItemsSchema = z.array(invoiceLineItemSchema).max(500);

export const invoiceCreateSchema = z.object({
  sourceQuotationId: z.string().min(1).optional(),
  clientId: z.string().min(1).nullable().optional(),
  title: z.string().trim().max(200).optional(),
  description: z.string().max(10_000).optional(),
  isCisReverseCharge: z.boolean().optional(),
  cisDeductionRate: z.number().int().min(0).max(100_000).optional(),
  clientIsBusiness: z.boolean().optional(),
  paymentDueDays: z.number().int().min(1).max(3650).optional(),
  lineItems: invoiceLineItemsSchema.optional(),
});

export const invoicePatchSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).optional(),
  isCisReverseCharge: z.boolean().optional(),
  cisDeductionRate: z.number().int().min(0).max(100_000).optional(),
  clientIsBusiness: z.boolean().optional(),
  vatRateBp: z.number().int().min(0).max(100_000).optional(),
  paymentDueDays: z.number().int().min(1).max(3650).optional(),
  paymentTerms: z.string().max(1600).optional(),
  lineItems: invoiceLineItemsSchema.optional(),
  aiWarningsJson: z.string().max(10_000).nullish(),
  revise: z.boolean().optional(),
});

export const invoiceStatusSchema = z.object({
  status: z.enum(["SENT", "VOID"]),
  issuedAt: dateInputSchema,
  voidReason: z.string().trim().max(500).optional(),
});

export const invoicePaymentSchema = z.object({
  amountPence: z.number().int().min(1).max(1_000_000_000_000),
  method: z.string().trim().max(80).nullish(),
  reference: z.string().trim().max(120).nullish(),
  notes: z.string().trim().max(2000).nullish(),
  receivedAt: z.preprocess(
    (v) => (v === null || v === undefined || v === "" ? undefined : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/, "Use yyyy-mm-dd or yyyy-mm-ddThh:mm")
      .optional(),
  ),
  // Cheque / card lifecycle fields
  chequeNumber: z.string().trim().max(40).nullish(),
  chequeDate: z.preprocess(
    (v) => (v === null || v === undefined || v === "" ? undefined : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd")
      .optional(),
  ),
});

export const bouncePaymentSchema = z.object({
  bounceReason: z.string().trim().max(500).nullish(),
});

export const clearPaymentSchema = z.object({});

// ---- Certificates --------------------------------------------------------

const certificateTypeEnum = z.enum([
  "CP12", "CP14", "BOILER_INSTALL", "BOILER_SERVICE", "COMMERCIAL_GAS",
  "OIL_INSTALL", "OIL_SERVICE", "OIL_LANDLORD", "OIL_WARNING",
  "EICR", "EIC", "MINOR_WORKS", "PAT", "DANGER_NOTICE", "EV_CHARGER", "SOLAR_PV",
  "FIRE_ALARM", "EMERGENCY_LIGHT", "FIRE_RISK",
  "LEGIONELLA", "RISK_ASSESSMENT", "METHOD_STATEMENT", "ASBESTOS", "PASMA", "IPAF", "CSCS",
  "WATER_REGS", "F_GAS", "MCS", "EPC", "UPLOAD",
]);

const certificateStatusEnum = z.enum(["DRAFT", "COMPLETED", "ARCHIVED"]);

export const certificateCreateSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  quotationId: z.string().min(1).nullable().optional(),
  certificateType: certificateTypeEnum,
  customLabel: optionalText(200),
  inspectionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd"),
  validUntil: z.preprocess(
    (v) => (v === null || v === undefined || v === "" ? undefined : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd").optional(),
  ),
  propertyAddressLine1: optionalText(120),
  propertyAddressLine2: optionalText(120),
  propertyCity: optionalText(80),
  propertyPostcode: optionalText(16),
  dataJson: z.record(z.string(), z.unknown()).optional(),
});

export const certificateUpdateSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  quotationId: z.string().min(1).nullable().optional(),
  customLabel: optionalText(200),
  status: certificateStatusEnum.optional(),
  inspectionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd").optional(),
  validUntil: z.preprocess(
    (v) => (v === null || v === undefined || v === "" ? undefined : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd").optional(),
  ).nullable(),
  propertyAddressLine1: optionalText(120),
  propertyAddressLine2: optionalText(120),
  propertyCity: optionalText(80),
  propertyPostcode: optionalText(16),
  dataJson: z.record(z.string(), z.unknown()).optional(),
});

export const certificateSignSchema = z.object({
  name: z.string().trim().min(1, "Engineer name is required").max(200),
  signatureDataUrl: z.string().min(1, "Signature is required"),
  regNumber: optionalText(64),
  idCardNumber: optionalText(64),
});

// ---- Recurring Invoices ---------------------------------------------------

export const recurringInvoicePatchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).optional(),
  clientId: z.string().min(1).nullable().optional(),
  isCisReverseCharge: z.boolean().optional(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUALLY"]).optional(),
  interval: z.number().int().min(1).max(100).optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  endAfterCount: z.number().int().min(1).max(999).nullable().optional(),
  endAt: z.string().trim().nullable().optional(),
  remindDaysBefore: z.number().int().min(0).max(365).optional(),
});

// ---------------------------------------------------------------------------
// Time Tracking
// ---------------------------------------------------------------------------

export const timeTrackingSettingsPatchSchema = z.object({
  timerMode: z.enum(["daily_clock_in", "per_job"]).optional(),
  breakTracking: z.boolean().optional(),
  gpsEnabled: z.boolean().optional(),
  gpsOnClockIn: z.boolean().optional(),
  gpsOnClockOut: z.boolean().optional(),
  gpsOnStatusChange: z.boolean().optional(),
  offlineEnabled: z.boolean().optional(),
  defaultLabourRatePence: z.number().int().min(0).nullable().optional(),
  gdprNoticeShown: z.boolean().optional(),
  gdprConsentAt: z.string().datetime().nullable().optional(),
});

export const timeEntryCreateSchema = z.object({
  calendarEventId: z.string().min(1).nullable().optional(),
  jobId: z.string().min(1).nullable().optional(),
  type: z.enum(["LABOUR", "TRAVEL", "BREAK"]).optional(),
  startedAt: z.string().datetime().optional(),
  notes: z.string().max(2000).optional(),
  // Manual entry fields
  isManualEntry: z.boolean().optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  // GPS from client
  startLatitude: z.number().min(-90).max(90).optional(),
  startLongitude: z.number().min(-180).max(180).optional(),
  startAccuracy: z.number().min(0).optional(),
});

export const timeEntryPatchSchema = z.object({
  endedAt: z.string().datetime().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  type: z.enum(["LABOUR", "TRAVEL", "BREAK"]).optional(),
  // GPS from client on stop
  endLatitude: z.number().min(-90).max(90).optional(),
  endLongitude: z.number().min(-180).max(180).optional(),
  endAccuracy: z.number().min(0).optional(),
});

export const timeEntryStopSchema = z.object({
  endLatitude: z.number().min(-90).max(90).optional(),
  endLongitude: z.number().min(-180).max(180).optional(),
  endAccuracy: z.number().min(0).optional(),
  notes: z.string().max(2000).optional(),
});

// ---------------------------------------------------------------------------
// SMS — IV-03: recipient must normalise to E.164, numbers are bounded, and
// shareUrl is intentionally NOT accepted: the server always mints the share
// link itself (createShareLink), so a client-supplied URL can never reach
// the message body.
// ---------------------------------------------------------------------------

/** Normalise via toE164 (UK-aware; idempotent on already-normalised input),
 *  then require an E.164-shaped value: optional +, 8–15 digits, no leading 0. */
const e164Recipient = z.preprocess(
  (v) => (typeof v === "string" ? (toE164(v) ?? v) : v),
  z.string().regex(/^\+?[1-9]\d{7,14}$/, "Invalid phone number"),
);

export const sendQuoteSmsSchema = z.object({
  to: e164Recipient,
  quoteNumber: z.string().max(64).optional(),
  totalPence: z.number().int().min(0).optional(),
});

export const sendInvoiceSmsSchema = z.object({
  to: e164Recipient,
  invoiceNumber: z.string().max(64).optional(),
  totalPence: z.number().int().min(0).optional(),
});

export const testSmsSchema = z.object({
  to: e164Recipient,
});

// ---------------------------------------------------------------------------
// Workers for Hire — casual labour (employee ↔ CIS subcontractor)
// ---------------------------------------------------------------------------

export const WORKER_STATUSES = ["UNDETERMINED", "SELF_EMPLOYED", "EMPLOYEE"] as const;
export const CIS_RATE_BANDS = ["STANDARD", "HIGHER", "GROSS"] as const;
export const WORKER_RATE_UNITS = ["HOUR", "DAY", "WEEK", "JOB"] as const;
export const WORKER_PAYMENT_STATUSES = ["DRAFT", "APPROVED", "PAID", "CANCELLED"] as const;

const workerStatusSchema = z.enum(WORKER_STATUSES);
const cisRateBandSchema = z.enum(CIS_RATE_BANDS);
const workerRateUnitSchema = z.enum(WORKER_RATE_UNITS);
const workerPaymentStatusSchema = z.enum(WORKER_PAYMENT_STATUSES);

export const workerCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: nullablePhone,
  email: nullableEmail,
  addressLine1: nullableText(120),
  addressLine2: nullableText(120),
  city: nullableText(80),
  county: nullableText(80),
  postcode: nullableText(16),
  utr: nullableText(20),
  nationalInsuranceNumber: nullableText(20),
  verificationReference: nullableText(40),
  cisRateBand: cisRateBandSchema.nullable().optional(),
  defaultRatePence: penceInt.min(0).nullable().optional(),
  defaultRateUnit: workerRateUnitSchema.nullable().optional(),
  rightToWorkCheckedAt: z.coerce.date().nullable().optional(),
  notes: nullableText(4000),
});

export const workerUpdateSchema = workerCreateSchema.extend({
  status: workerStatusSchema.optional(),
  verifiedAt: z.coerce.date().nullable().optional(),
}).partial();

export const workerAssessmentSchema = z.object({
  answers: z.object({
    control: z.boolean(),
    substitution: z.boolean(),
    ownTools: z.boolean(),
    hirerPlant: z.boolean(),
    financialRisk: z.boolean(),
    paymentByResults: z.boolean(),
    integrated: z.boolean(),
  }),
  outcome: z.enum(["SELF_EMPLOYED", "EMPLOYEE"]),
  disclaimerAccepted: z.boolean().refine((v) => v === true, {
    message: "You must accept the disclaimer to record an assessment",
  }),
  cestUrl: z.string().url().max(2048).optional(),
});

export const workerShiftCreateSchema = z.object({
  date: z.coerce.date(),
  hours: z.number().positive().max(24 * 7).safe(),
  ratePence: penceInt.min(0),
  jobId: z.string().trim().max(64).nullable().optional(),
  note: nullableText(500),
});

export const workerShiftUpdateSchema = workerShiftCreateSchema.partial();

export const workerPaymentLineSchema = z.object({
  workerId: z.string().trim().min(1).max(64),
  hours: z.number().positive().max(24 * 31).safe().optional(),
  ratePence: penceInt.min(0).optional(),
  /** Explicit gross overrides hours × rate when both absent. */
  grossPence: penceInt.min(0).optional(),
  cisDisregardsPence: penceInt.min(0).optional(),
  shiftIds: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
});

export const workerPaymentRunSchema = z.object({
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  jobId: z.string().trim().max(64).nullable().optional(),
  method: z.enum(["CASH", "BANK", "OTHER"]).nullable().optional(),
  notes: nullableText(1000),
  lines: z.array(workerPaymentLineSchema).min(1).max(100),
}).refine((v) => v.periodEnd >= v.periodStart, {
  message: "Period end must be on or after period start",
  path: ["periodEnd"],
});

export const workerPaymentTransitionSchema = z.object({
  status: workerPaymentStatusSchema,
  method: z.enum(["CASH", "BANK", "OTHER"]).nullable().optional(),
});

// ---------------------------------------------------------------------------
// Job project management (PM-1) — tasks + activity notes
// ---------------------------------------------------------------------------

export const jobTaskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: nullableText(2000),
  priority: z.enum(JOB_TASK_PRIORITIES).optional(),
  dueAt: z.coerce.date().nullable().optional(),
  assigneeId: z.string().trim().min(1).max(64).nullable().optional(),
  /** PM-2: group the task into a named checklist (null/absent = free task). */
  checklistName: z.string().trim().min(1).max(MAX_CHECKLIST_NAME).nullable().optional(),
});

export const jobTaskUpdateSchema = jobTaskCreateSchema
  .extend({
    position: z.number().int().min(0).max(10_000).optional(),
  })
  .partial();

export const jobNoteSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

// ---------------------------------------------------------------------------
// PM-2 checklists
// ---------------------------------------------------------------------------

export const checklistItemInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullable().optional(),
});

/** Spawn a checklist onto a job: raw items, or a saved template id (or both — items win). */
export const jobChecklistSpawnSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_CHECKLIST_NAME),
    templateId: z.string().trim().min(1).max(64).optional(),
    items: z.array(checklistItemInputSchema).min(1).max(100).optional(),
  })
  .refine((v) => Boolean(v.templateId) || Boolean(v.items?.length), {
    message: "Provide a templateId or at least one item",
  });

export const jobChecklistFromLineItemsSchema = z.object({
  name: z.string().trim().min(1).max(MAX_CHECKLIST_NAME).optional(),
});

export const taskBatchDeleteSchema = z.object({
  taskIds: z.array(z.string().trim().min(1).max(64)).min(1).max(200),
});

export const checklistItemTemplateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullable().optional(),
});

export const checklistTemplateSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(MAX_CHECKLIST_NAME),
  tradeType: z.string().trim().max(120).nullable().optional(),
  items: z.array(checklistItemTemplateSchema).max(MAX_TEMPLATE_ITEMS),
});

export const checklistTemplatesSchema = z.array(checklistTemplateSchema).max(MAX_CHECKLIST_TEMPLATES);

// ---------------------------------------------------------------------------
// Job variations (change orders) — PM-3
// ---------------------------------------------------------------------------

/** Net (ex-VAT) agreed amount in integer pence: > 0, ≤ £100m. */
export const variationAmountPence = penceInt
  .refine((v) => v > 0, { message: "Amount must be greater than zero" })
  .refine((v) => v <= 10_000_000_000, { message: "Amount exceeds the maximum" });

export const variationCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: nullableText(2000),
  category: lineItemCategoryEnum.optional(),
  amountPence: variationAmountPence,
});

export const variationUpdateSchema = variationCreateSchema.partial();

export const variationApproveSchema = z.object({
  name: z.string().trim().min(1, "Name is required to accept").max(120),
});

export const variationDeclineSchema = z.object({
  reason: optionalText(1000),
});