"use client";

import { Input, Textarea, Select, PercentInput, MoneyInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { ReceiptText, RefreshCw } from "lucide-react";

function numOr(v: unknown, fallback: number): number {
  if (v === "" || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function DefaultsSection({ settings, setS }: { settings: Record<string, string | number | boolean | null>; setS: (k: string, v: string | number | boolean | null) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="VAT rate (%)" htmlFor="vatRate" hint="UK VAT is 20%">
        <PercentInput id="vatRate" valueBp={settings.vatRateBp === "" ? null : numOr(settings.vatRateBp, 2000)} onChange={(bp) => setS("vatRateBp", bp === null ? "" : String(bp))} />
      </Field>
      <Field label="Quotes valid for (days)" htmlFor="validity" hint="Default 30 days">
        <Input id="validity" inputMode="numeric" value={String(settings.validityDays ?? 30)} onChange={(e) => setS("validityDays", e.target.value)} />
      </Field>
      <Field label="Default labour markup (%)" htmlFor="lm" optional>
        <PercentInput id="lm" valueBp={Number(settings.defaultLabourMarkupBp) || 0} onChange={(bp) => setS("defaultLabourMarkupBp", bp ?? 0)} />
      </Field>
      <Field label="Default material markup (%)" htmlFor="mm" optional>
        <PercentInput id="mm" valueBp={Number(settings.defaultMaterialMarkupBp) || 0} onChange={(bp) => setS("defaultMaterialMarkupBp", bp ?? 0)} />
      </Field>
      <Field label="Default overhead (%)" htmlFor="oh" optional>
        <PercentInput id="oh" valueBp={Number(settings.defaultOverheadPctBp) || 0} onChange={(bp) => setS("defaultOverheadPctBp", bp ?? 0)} />
      </Field>
      <Field label="Default profit (%)" htmlFor="pf" optional>
        <PercentInput id="pf" valueBp={Number(settings.defaultProfitPctBp) || 0} onChange={(bp) => setS("defaultProfitPctBp", bp ?? 0)} />
      </Field>
      <Field label="Default contingency (%)" htmlFor="ct" optional>
        <PercentInput id="ct" valueBp={Number(settings.defaultContingencyPctBp) || 0} onChange={(bp) => setS("defaultContingencyPctBp", bp ?? 0)} />
      </Field>
      <Field label="Default discount type" htmlFor="dt">
        <Select id="dt" value={String(settings.defaultDiscountType ?? "PERCENT")} onChange={(e) => setS("defaultDiscountType", e.target.value)}>
          <option value="PERCENT">Percentage (%)</option>
          <option value="FIXED">Fixed amount (£)</option>
        </Select>
      </Field>
      <Field label="Default discount value" htmlFor="dv" optional hint={String(settings.defaultDiscountType ?? "PERCENT") === "FIXED" ? "In pounds and pence, e.g. 25.00" : "As a percentage, e.g. 5"}>
        {String(settings.defaultDiscountType ?? "PERCENT") === "FIXED" ? (
          <MoneyInput
            id="dv"
            valuePence={settings.defaultDiscountValueBp === "" ? null : numOr(settings.defaultDiscountValueBp, 0)}
            onChange={(pence) => setS("defaultDiscountValueBp", pence === null ? "" : String(pence))}
          />
        ) : (
          <PercentInput
            id="dv"
            valueBp={settings.defaultDiscountValueBp === "" ? null : numOr(settings.defaultDiscountValueBp, 0)}
            onChange={(bp) => setS("defaultDiscountValueBp", bp === null ? "" : String(bp))}
          />
        )}
      </Field>
      <Field label="Default labour rate (£/hr)" htmlFor="lr" optional hint="Pre-fill the hourly rate for new labour line items.">
        <MoneyInput
          id="lr"
          valuePence={settings.defaultLabourRatePence ? Number(settings.defaultLabourRatePence) : null}
          onChange={(pence) => setS("defaultLabourRatePence", pence === null ? "" : String(pence))}
        />
      </Field>
      <Field label="Day rate (variation work)" htmlFor="dr" optional hint="Standard day rate for variation work, shown on quotes.">
        <MoneyInput
          id="dr"
          valuePence={settings.defaultDayRatePence ? Number(settings.defaultDayRatePence) : null}
          onChange={(pence) => setS("defaultDayRatePence", pence === null ? "" : String(pence))}
        />
      </Field>
      <Field label="Callout rate" htmlFor="cr" optional hint="Standard callout/attendance fee for variation work.">
        <MoneyInput
          id="cr"
          valuePence={settings.defaultCalloutRatePence ? Number(settings.defaultCalloutRatePence) : null}
          onChange={(pence) => setS("defaultCalloutRatePence", pence === null ? "" : String(pence))}
        />
      </Field>
      <Field label="Quote number format" htmlFor="qf" className="sm:col-span-2" hint="Placeholders: {SEQ:5} zero-padded sequence, {YYYY}, {YY}, {MM}. Must stay sequential and unique (HMRC requirement) — do not include client names or personal data.">
        <Input id="qf" value={String(settings.quoteNumberFormat ?? "QT-{SEQ:5}-{YYYY}")} onChange={(e) => setS("quoteNumberFormat", e.target.value)} />
      </Field>
      <Field label="Hours of business" htmlFor="bh" className="sm:col-span-2" optional hint="Shown on your quotation PDF, e.g. Mon–Fri 9am–5pm">
        <Input id="bh" value={String(settings.businessHours ?? "")} onChange={(e) => setS("businessHours", e.target.value)} />
      </Field>
      <Field label="Default payment terms" htmlFor="pt" className="sm:col-span-2">
        <Textarea id="pt" rows={2} value={String(settings.paymentTerms ?? "")} onChange={(e) => setS("paymentTerms", e.target.value)} />
      </Field>
      <div className="sm:col-span-2">
        <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <ReceiptText className="size-4 text-primary-600" aria-hidden /> Invoice defaults
        </h3>
      </div>
      <Field label="VAT registered" groupLabel className="sm:col-span-2" hint="When on, your VAT number appears on invoices and VAT is charged at your rate.">
        <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
          <input id="vatReg" type="checkbox" checked={Boolean(settings.isVatRegistered)} onChange={(e) => setS("isVatRegistered", e.target.checked)} className="mt-1 size-4" />
          <span>This business is registered for VAT</span>
        </label>
      </Field>
      <Field label="Invoice number format" htmlFor="inff" hint="Placeholders: {SEQ:5} zero-padded sequence, {YYYY}, {YY}, {MM}. Must stay sequential and unique (HMRC requirement) — do not include client names or personal data.">
        <Input id="inff" value={String(settings.invoiceNumberFormat ?? "INV-{SEQ:5}-{YYYY}")} onChange={(e) => setS("invoiceNumberFormat", e.target.value)} />
      </Field>
      <Field label="Credit note number format" htmlFor="cnff" hint="Placeholders: {SEQ:5} zero-padded sequence, {YYYY}, {YY}, {MM}. Must stay sequential and unique — do not include client names or personal data.">
        <Input id="cnff" value={String(settings.creditNoteNumberFormat ?? "CN-{SEQ:5}-{YYYY}")} onChange={(e) => setS("creditNoteNumberFormat", e.target.value)} />
      </Field>
      <Field label="Default payment due (days)" htmlFor="ipd" hint="How long clients have to pay, e.g. 30">
        <Input id="ipd" inputMode="numeric" value={String(settings.defaultInvoicePaymentDays ?? 30)} onChange={(e) => setS("defaultInvoicePaymentDays", e.target.value)} />
      </Field>
      <Field label="Default invoice payment terms" htmlFor="ipt" className="sm:col-span-2" hint="Shown on the invoice, e.g. 'Payment due within 30 days.'">
        <Textarea id="ipt" rows={2} value={String(settings.defaultInvoicePaymentTerms ?? "")} onChange={(e) => setS("defaultInvoicePaymentTerms", e.target.value)} />
      </Field>
      <Field label="Statutory interest base rate (BoE, %)" htmlFor="irb" className="sm:col-span-2" hint="Base rate used when a B2B invoice goes overdue; the Late Payment Act adds 8%.">
        <PercentInput id="irb" valueBp={settings.statutoryInterestBaseRateBp === "" ? null : numOr(settings.statutoryInterestBaseRateBp, 500)} onChange={(bp) => setS("statutoryInterestBaseRateBp", bp === null ? "" : String(bp))} />
      </Field>
      <div className="sm:col-span-2">
        <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <RefreshCw className="size-4 text-primary-600" aria-hidden /> Recurring invoice defaults
        </h3>
      </div>
      <Field label="Remind days before" htmlFor="rid" hint="How many days before the next run to show a reminder on the dashboard and calendar.">
        <Input id="rid" type="number" min={0} max={30} value={String(settings.recurringInvoiceRemindDays ?? 3)} onChange={(e) => setS("recurringInvoiceRemindDays", e.target.value)} />
      </Field>
    </div>
  );
}
