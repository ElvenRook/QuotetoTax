import type { Quotation, QuotationLineItem } from "@prisma/client";
import type { CalcConfig, CalcLineItemInput } from "@/lib/calc/types";

// ---------------------------------------------------------------------------
// Quotation row → calc-engine mappers. Used by BOTH the totals writer
// (applyTotals in src/server/quotations.ts) and the variation projection
// (src/server/variations.ts, shares-render) so a preview computed for the
// customer can never diverge from what the writer will store — one mapping,
// one source of truth.
// ---------------------------------------------------------------------------

/** The pricing-configuration columns of a quotation the engine needs. */
export type QuoteConfigSource = Pick<
  Quotation,
  | "vatRateBp"
  | "labourMarkupBp"
  | "materialMarkupBp"
  | "overheadPctBp"
  | "profitPctBp"
  | "contingencyPctBp"
  | "discountType"
  | "discountValueBp"
>;

/** The line-item columns the engine reads (subset shared with reads that
 *  don't need ids/ordering). */
export type QuoteItemSource = Pick<
  QuotationLineItem,
  | "category"
  | "quantity"
  | "unit"
  | "unitCostPence"
  | "labourHours"
  | "labourRatePencePerHour"
  | "markupBp"
  | "isConfirmed"
>;

export function calcConfigFromQuote(q: QuoteConfigSource): CalcConfig {
  return {
    vatRateBp: q.vatRateBp,
    labourMarkupBp: q.labourMarkupBp,
    materialMarkupBp: q.materialMarkupBp,
    overheadPctBp: q.overheadPctBp,
    profitPctBp: q.profitPctBp,
    contingencyPctBp: q.contingencyPctBp,
    discountType: q.discountType,
    discountValueBp: q.discountValueBp,
  };
}

export function calcInputsFromItems(items: QuoteItemSource[]): CalcLineItemInput[] {
  return items.map((li) => ({
    category: li.category,
    quantity: li.quantity,
    unit: li.unit,
    unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
    labourHours: li.labourHours,
    labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
    markupBp: li.markupBp,
    isConfirmed: li.isConfirmed,
  }));
}
