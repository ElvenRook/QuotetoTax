"use client";

import type { QuoteDto } from "@/server/quotations";
import { Field } from "@/components/ui/Field";
import { Input, Select, PercentInput, MoneyInput, Textarea } from "@/components/ui/inputs";

export function CostingPanel({ quote, onPatch }: { quote: QuoteDto; onPatch: (patch: Record<string, unknown>) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" data-testid="costing-panel">
      <Field label="Labour markup" htmlFor="labour-markup" optional>
        <PercentInput id="labour-markup" valueBp={quote.labourMarkupBp} onChange={(bp) => onPatch({ labourMarkupBp: bp ?? 0 })} />
      </Field>
      <Field label="Materials markup" htmlFor="mat-markup" optional>
        <PercentInput id="mat-markup" valueBp={quote.materialMarkupBp} onChange={(bp) => onPatch({ materialMarkupBp: bp ?? 0 })} />
      </Field>
      <Field label="Overhead allowance" htmlFor="overhead" optional>
        <PercentInput id="overhead" valueBp={quote.overheadPctBp} onChange={(bp) => onPatch({ overheadPctBp: bp ?? 0 })} />
      </Field>
      <Field label="Profit margin" htmlFor="profit" optional>
        <PercentInput id="profit" valueBp={quote.profitPctBp} onChange={(bp) => onPatch({ profitPctBp: bp ?? 0 })} />
      </Field>
      <Field label="Contingency" htmlFor="contingency" optional>
        <PercentInput id="contingency" valueBp={quote.contingencyPctBp} onChange={(bp) => onPatch({ contingencyPctBp: bp ?? 0 })} />
      </Field>
      <Field label="VAT rate" htmlFor="vat" optional hint="UK VAT 20%">
        <PercentInput id="vat" valueBp={quote.vatRateBp} onChange={(bp) => onPatch({ vatRateBp: bp ?? 0 })} />
      </Field>

      <Field label="Discount type" htmlFor="disc-type" optional>
        <Select id="disc-type" value={quote.discountType} onChange={(e) => onPatch({ discountType: e.target.value })}>
          <option value="PERCENT">Percentage</option>
          <option value="FIXED">Fixed amount (£)</option>
        </Select>
      </Field>
      <Field label={quote.discountType === "FIXED" ? "Discount amount" : "Discount percent"} htmlFor="disc-value" optional>
        {quote.discountType === "FIXED" ? (
          <MoneyInput id="disc-value" valuePence={quote.discountValueBp} onChange={(p) => onPatch({ discountValueBp: p ?? 0 })} />
        ) : (
          <PercentInput id="disc-value" valueBp={quote.discountValueBp} onChange={(bp) => onPatch({ discountValueBp: bp ?? 0 })} />
        )}
      </Field>
      <Field label="Valid for (days)" htmlFor="validity" optional>
        <Input id="validity" type="number" min={1} inputMode="numeric" value={quote.validityDays} onChange={(e) => onPatch({ validityDays: parseInt(e.target.value, 10) || 30 })} />
      </Field>

      <Field label="Payment terms" htmlFor="pay-terms" optional className="sm:col-span-3">
        <Textarea id="pay-terms" rows={2} value={quote.paymentTerms} onChange={(e) => onPatch({ paymentTerms: e.target.value })} />
      </Field>
    </div>
  );
}