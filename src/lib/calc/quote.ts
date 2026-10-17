import { mulBp, mulHoursPrice, mulQtyPrice, sum, BP_PER_ONE } from "@/lib/money";
import type {
  CalcBreakdown,
  CalcConfig,
  CalcItemResult,
  CalcLineItemInput,
} from "./types";

/**
 * Deterministic quotation calculation engine.
 *
 * Every money figure here is computed in integer pence via mulBp / mulQtyPrice
 * (bigint-backed, round-half-up). No floating point touches money.
 *
 * Formula order — explicit and auditable:
 *   1. per-item amount
 *        LABOUR   : labourHours × labourRatePencePerHour  (when both present)
 *                   else quantity × unitCostPence
 *        others   : quantity × unitCostPence
 *   2. per-item markup (category default or per-item override)
 *   3. category subtotals   = Σ amounts by category
 *   4. markupTotal          = Σ per-item markup
 *   5. baseSubtotal         = Σ (amount + markup)
 *   6. overhead             = base × overheadPctBp
 *   7. contingency          = (base + overhead) × contingencyPctBp
 *   8. discount             = PERCENT: (base+overhead+contingency) × discountBp
 *                            FIXED   : discountValueBp pence
 *   9. netSubtotal          = base + overhead + contingency − discount
 *  10. profit               = net × profitPctBp  (included in the price)
 *  11. priceExclVat         = net + profit
 *  12. vat                  = priceExclVat × vatRateBp
 *  13. grandTotal           = priceExclVat + vat
 *  14. margin               = profit / priceExclVat
 *
 * Items that are not yet confirmed (AI-suggested figures awaiting review) count
 * as zero toward totals until confirmed. They are still reported in itemResults
 * (with their would-be amounts) so the owner can verify before finalising.
 */

export function computeBreakdown(
  items: CalcLineItemInput[],
  config: CalcConfig,
): CalcBreakdown {
  const itemResults = items.map((it): CalcItemResult => computeItem(it, config));
  const confirmedItems = itemResults.filter((r) => r.isConfirmed);

  const labourSubtotalPence = sumByCategory(confirmedItems, "LABOUR");
  const materialSubtotalPence = sumByCategory(confirmedItems, "MATERIAL");
  const equipmentSubtotalPence = sumByCategory(confirmedItems, "EQUIPMENT");
  const subcontractorSubtotalPence = sumByCategory(confirmedItems, "SUBCONTRACTOR");
  // MILEAGE rolls into the travel bucket and CAPITAL_ALLOWANCES into other so
  // every confirmed pound is visible in the breakdown panel's stored subtotals.
  const travelSubtotalPence = sumByCategory(confirmedItems, "TRAVEL") + sumByCategory(confirmedItems, "MILEAGE");
  const disposalSubtotalPence = sumByCategory(confirmedItems, "DISPOSAL");
  const otherSubtotalPence = sumByCategory(confirmedItems, "OTHER") + sumByCategory(confirmedItems, "CAPITAL_ALLOWANCES");

  const markupTotalPence = sum(confirmedItems.map((r) => r.markupPence));
  const baseSubtotalPence = sum(confirmedItems.map((r) => r.totalPence));
  const overheadPence = mulBp(baseSubtotalPence, config.overheadPctBp);
  const preContingencyPence = baseSubtotalPence + overheadPence;
  const contingencyPence = mulBp(preContingencyPence, config.contingencyPctBp);
  const preDiscountPence = preContingencyPence + contingencyPence;

  const discountPence =
    config.discountType === "FIXED"
      ? Math.min(config.discountValueBp, preDiscountPence)
      : mulBp(preDiscountPence, config.discountValueBp);

  const netSubtotalPence = preDiscountPence - discountPence;
  const profitPence = mulBp(netSubtotalPence, config.profitPctBp);
  const priceExclVatPence = netSubtotalPence + profitPence;
  const vatAmountPence = mulBp(priceExclVatPence, config.vatRateBp);
  const grandTotalPence = priceExclVatPence + vatAmountPence;

  const estimateProfitMarginBp =
    priceExclVatPence > 0
      ? Math.round((profitPence * BP_PER_ONE) / priceExclVatPence)
      : 0;

  return {
    labourSubtotalPence,
    materialSubtotalPence,
    equipmentSubtotalPence,
    subcontractorSubtotalPence,
    travelSubtotalPence,
    disposalSubtotalPence,
    otherSubtotalPence,
    markupTotalPence,
    baseSubtotalPence,
    overheadPence,
    contingencyPence,
    discountPence,
    netSubtotalPence,
    profitPence,
    priceExclVatPence,
    vatRateBp: config.vatRateBp,
    vatAmountPence,
    grandTotalPence,
    estimateProfitMarginBp,
    itemResults,
  };
}

function computeItem(item: CalcLineItemInput, config: CalcConfig): CalcItemResult {
  const amountPence =
    item.category === "LABOUR" &&
    item.labourHours !== null &&
    item.labourHours !== undefined &&
    item.labourHours > 0 &&
    item.labourRatePencePerHour !== null &&
    item.labourRatePencePerHour !== undefined &&
    item.labourRatePencePerHour > 0
      ? mulHoursPrice(item.labourHours, item.labourRatePencePerHour)
      : mulQtyPrice(item.quantity, Math.max(item.unitCostPence ?? 0, 0));

  const markupBp = resolveMarkup(item, config);
  const markupPence = mulBp(amountPence, markupBp);

  return {
    category: item.category,
    quantity: item.quantity,
    unit: item.unit,
    unitCostPence: item.unitCostPence,
    amountPence,
    markupPence,
    totalPence: amountPence + markupPence,
    isConfirmed: item.isConfirmed,
  };
}

function resolveMarkup(item: CalcLineItemInput, config: CalcConfig): number {
  if (item.markupBp !== null && item.markupBp !== undefined) return item.markupBp;
  if (item.category === "LABOUR") return config.labourMarkupBp;
  if (item.category === "MATERIAL") return config.materialMarkupBp;
  return 0;
}

function sumByCategory(results: CalcItemResult[], category: string): number {
  return sum(results.filter((r) => r.category === category).map((r) => r.amountPence));
}