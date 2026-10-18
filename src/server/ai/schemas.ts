import "server-only";

import { z } from "zod";

/**
 * Zod schemas for AI structured output.
 *
 * Every AI response is parsed against these and REJECTED if it does not match.
 * AI output is never trusted, never used for totals, and always requires owner
 * review before being applied to a live quotation.
 *
 * Money is integer pence; percentages are basis points — the same rules as the
 * rest of the app. If the model returns something that doesn't fit, the request
 * fails with a VALIDATION_ERROR instead of corrupting a quotation.
 */

export const aiLineItemCategory = z.enum([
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

/** A suggested line item. Amounts are optional; totals are NEVER trusted. */
export const aiLineItemSchema = z.object({
  category: aiLineItemCategory,
  description: z.string().trim().min(1).max(500),
  quantity: z
    .number()
    .min(0)
    .max(1_000_000)
    .nullish()
    .transform((v) => v ?? 1),
  unit: z
    .string()
    .trim()
    .max(32)
    .nullish()
    .transform((v) => v ?? ""),
  unitCostPence: z.number().int().min(0).nullish(),
  labourHours: z.number().min(0).max(1_000_000).nullish(),
  labourRatePencePerHour: z.number().int().min(0).nullish(),
  note: z.string().trim().max(500).nullish(),
  // Trade-specific label/value detail shown under the item (e.g. Circuits: 3).
  attributes: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        value: z.string().trim().min(1).max(500),
      }),
    )
    .max(20)
    .nullish(),
});

export const aiLineItemsSchema = z
  .array(aiLineItemSchema)
  .max(40)
  .refine((items) => items.length > 0, "At least one line item is required");

/** Suggested quotation from a job description. */
export const aiQuoteSuggestionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  lineItems: aiLineItemsSchema,
});

/** Suggestions for improving an existing description. */
export const aiImproveDescriptionSchema = z.object({
  description: z.string().trim().min(1).max(5000),
  suggestedEdits: z.array(z.string().trim().min(1).max(300)).max(10),
});

/** Scope-of-works text + assumptions/exclusions. */
export const aiScopeOfWorkSchema = z.object({
  scopeOfWork: z.string().trim().min(1).max(5000),
  assumptions: z.array(z.string().trim().min(1).max(300)).max(12),
  exclusions: z.array(z.string().trim().min(1).max(300)).max(12),
});

/** High-level schedule for the job. */
export const aiScheduleSchema = z.object({
  phases: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(400),
      }),
    )
    .max(12),
});

/** Method statement for the work. */
export const aiMethodStatementSchema = z.object({
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(1200),
      }),
    )
    .max(16),
});

/** Risk assessment — always flagged for owner review, never sent unchecked. */
export const aiRiskAssessmentSchema = z.object({
  hazards: z
    .array(
      z.object({
        hazard: z.string().trim().min(1).max(300),
        whoMightBeHarmed: z.string().trim().min(1).max(300),
        likelihood: z.enum(["LOW", "MEDIUM", "HIGH"]),
        severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
        controls: z.string().trim().min(1).max(800),
      }),
    )
    .max(30),
});

/** A single dynamic spec-sheet field. Informational only — never affects totals. */
export const aiSpecFieldSchema = z.object({
  key: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(120),
  type: z.enum(["number", "text", "select", "boolean"]),
  unit: z.string().trim().max(32).nullish(),
  value: z.union([z.string(), z.number(), z.boolean()]).nullish(),
  options: z.array(z.string().trim().min(1).max(60)).max(20).nullish(),
  hint: z.string().trim().max(300).nullish(),
});

/** Trade-specific spec sheet drafted from a job description. */
export const aiDraftSpecSchema = z.object({
  tradeType: z.string().trim().min(1).max(120),
  fields: z.array(aiSpecFieldSchema).max(30),
});

/** A single drafted invoice line item. Amounts are optional; never trusted. */
export const aiInvoiceLineItemSchema = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z
    .number()
    .min(0)
    .max(1_000_000)
    .nullish()
    .transform((v) => v ?? 1),
  unit: z
    .string()
    .trim()
    .max(32)
    .nullish()
    .transform((v) => v ?? ""),
  unitCostPence: z.number().int().min(0).nullish(),
  labourHours: z.number().min(0).max(1_000_000).nullish(),
  labourRatePencePerHour: z.number().int().min(0).nullish(),
  vatRateBp: z.number().int().min(0).max(100_000).nullish(),
  note: z.string().trim().max(500).nullish(),
});

/** Draft invoice (title + line items) from an accepted quotation or job brief. */
export const aiDraftInvoiceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  lineItems: z.array(aiInvoiceLineItemSchema).max(40),
});

/** Payment chaser email. B2C variants must omit statutory-interest references. */
export const aiDraftChaserSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(4000),
  urgency: z.enum(["REMINDER", "SECOND", "FINAL"]),
});

/** Plain-language receivables summary for the dashboard. */
export const aiSummarizeReceivablesSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
});

/** A single drafted checklist item. */
export const aiChecklistItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullish(),
});

/**
 * Draft job checklist from the quote scope — never applied without review.
 * The client shows this as an editable preview before spawning tasks.
 */
export const aiChecklistDraftSchema = z.object({
  name: z.string().trim().min(1).max(120),
  items: z.array(aiChecklistItemSchema).min(1).max(50),
});

/** Receipt OCR extraction — vendor, date, line items, VAT, total. */
export const aiReceiptOcrSchema = z.object({
  vendorName: z.string().trim().min(1).max(200).nullish(),
  date: z.string().trim().max(40).nullish(),
  // §15 AI-06 — model output is untrusted: bound amounts so a hallucinated
  // or injected figure can't flow into expense/CSV code as a huge number.
  totalPence: z.number().int().min(0).max(100_000_000).nullish(),
  vatPence: z.number().int().min(0).max(100_000_000).nullish(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(500),
        amountPence: z.number().int().min(0).max(100_000_000),
      }),
    )
    .max(30)
    .nullish(),
  rawText: z.string().max(10_000).nullish(),
});

export const AI_SCHEMAS = {
  generateQuote: aiQuoteSuggestionSchema,
  suggestLineItems: z.object({ lineItems: aiLineItemsSchema }),
  improveDescription: aiImproveDescriptionSchema,
  draftScope: aiScopeOfWorkSchema,
  draftSchedule: aiScheduleSchema,
  draftMethodStatement: aiMethodStatementSchema,
  draftRiskAssessment: aiRiskAssessmentSchema,
  draftSpec: aiDraftSpecSchema,
  draftInvoice: aiDraftInvoiceSchema,
  draftChaser: aiDraftChaserSchema,
  summarizeReceivables: aiSummarizeReceivablesSchema,
  generateChecklist: aiChecklistDraftSchema,
} as const;

export type AiAction = keyof typeof AI_SCHEMAS;
export type AiOutput<A extends AiAction> = z.infer<(typeof AI_SCHEMAS)[A]>;
