"use client";

import { useMemo } from "react";
import { computeBreakdown } from "@/lib/calc/quote";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import type { CalcConfig, CalcBreakdown } from "@/lib/calc/types";
import type { LineItemDto, QuoteDto } from "@/server/quotations";
import { cn } from "@/lib/cn";

/** Line items (DTO) -> engine inputs. Same shape the server recomputes with. */
export function toCalcItems(items: LineItemDto[]): Parameters<typeof computeBreakdown>[0] {
  return items.map((it) => ({
    category: it.category,
    quantity: it.quantity,
    unit: it.unit,
    unitCostPence: it.unitCostPence,
    labourHours: it.labourHours,
    labourRatePencePerHour: it.labourRatePencePerHour,
    markupBp: it.markupBp,
    isConfirmed: it.isConfirmed,
  }));
}

export function calcConfigOf(quote: Pick<QuoteDto, "vatRateBp" | "labourMarkupBp" | "materialMarkupBp" | "overheadPctBp" | "profitPctBp" | "contingencyPctBp" | "discountType" | "discountValueBp">): CalcConfig {
  return {
    vatRateBp: quote.vatRateBp,
    labourMarkupBp: quote.labourMarkupBp,
    materialMarkupBp: quote.materialMarkupBp,
    overheadPctBp: quote.overheadPctBp,
    profitPctBp: quote.profitPctBp,
    contingencyPctBp: quote.contingencyPctBp,
    discountType: quote.discountType,
    discountValueBp: quote.discountValueBp,
  };
}

export function useLiveBreakdown(
  items: LineItemDto[],
  config: Pick<QuoteDto, "vatRateBp" | "labourMarkupBp" | "materialMarkupBp" | "overheadPctBp" | "profitPctBp" | "contingencyPctBp" | "discountType" | "discountValueBp">,
) {
  return useMemo(() => computeBreakdown(toCalcItems(items), calcConfigOf(config)), [items, config]);
}

function Row({ label, value, strong, accent }: { label: string; value: number; strong?: boolean; accent?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between py-1 text-sm", strong ? "font-semibold text-slate-900" : "text-slate-600")}>
      <span>{label}</span>
      <span className={cn(accent && "text-emerald-700 dark:text-emerald-400 font-medium")}>{formatPenceAsGBP(value)}</span>
    </div>
  );
}

export function BreakdownPanel({
  breakdown,
  showProfit = true,
  className,
}: {
  breakdown: CalcBreakdown;
  showProfit?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-slate-200 bg-slate-50/60 p-4", className)}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Quotation totals</p>
      <div className="mt-2">
        <Row label="Labour" value={breakdown.labourSubtotalPence} />
        <Row label="Materials" value={breakdown.materialSubtotalPence} />
        <Row label="Equipment / tools" value={breakdown.equipmentSubtotalPence} />
        <Row label="Subcontractors" value={breakdown.subcontractorSubtotalPence} />
        <Row label="Travel / call-out / mileage" value={breakdown.travelSubtotalPence} />
        <Row label="Waste / disposal" value={breakdown.disposalSubtotalPence} />
        <Row label="Other" value={breakdown.otherSubtotalPence} />
        <Row label="Markups" value={breakdown.markupTotalPence} />
        <Row label="Subtotal" value={breakdown.baseSubtotalPence} strong />
      </div>
      <div className="mt-2 border-t border-slate-200 pt-2">
        <Row label="Overheads" value={breakdown.overheadPence} />
        <Row label="Contingency" value={breakdown.contingencyPence} />
        <Row label="Discount" value={-breakdown.discountPence} />
        <Row label="Net subtotal (excl. VAT)" value={breakdown.netSubtotalPence} strong />
        {showProfit && breakdown.profitPence > 0 ? (
          <Row label="Estimated profit (included)" value={breakdown.profitPence} accent />
        ) : null}
        <div className="mt-2 flex items-center justify-between py-1.5 text-base font-semibold text-slate-900">
          <span>Grand total</span>
          <span className="text-lg">{formatPenceAsGBP(breakdown.grandTotalPence)}</span>
        </div>
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>VAT ({formatBpAsPercent(breakdown.vatRateBp)})</span>
          <span>{formatPenceAsGBP(breakdown.vatAmountPence)}</span>
        </div>
        {showProfit ? (
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>Est. profit margin</span>
            <span>{formatBpAsPercent(breakdown.estimateProfitMarginBp)}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}