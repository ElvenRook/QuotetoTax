"use client";

import { Input, Textarea, PercentInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { MarkdownEditor } from "@/components/ui/MarkdownEditor";
import { EmailStatusCard } from "@/components/settings/EmailStatusCard";
import { SmsStatusCard } from "@/components/settings/SmsStatusCard";
import { RefreshCw, Landmark } from "lucide-react";

function numOr(v: unknown, fallback: number): number {
  if (v === "" || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function TermsSection({ settings, setS, businessEmail }: { settings: Record<string, string | number | boolean | null>; setS: (k: string, v: string | number | boolean | null) => void; businessEmail: string }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <EmailStatusCard businessEmail={businessEmail} />
      <SmsStatusCard />
      <Field label="Standard terms and conditions" htmlFor="tc" hint="Printed at the foot of every quotation PDF. Markdown formatting is supported.">
        <MarkdownEditor
          id="tc"
          rows={5}
          value={String(settings.defaultTermsAndConditions ?? "")}
          onChange={(v) => setS("defaultTermsAndConditions", v)}
          placeholder="Standard terms and conditions apply."
        />
      </Field>
      <Field label="Cancellation notice" htmlFor="cn" hint="Consumer Contracts Regulations 2013: shows the cancellation notice and Model Cancellation Form on quotation share pages and signed PDFs.">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input id="cn" type="checkbox" checked={Boolean(settings.includeCancellationNotice)} onChange={(e) => setS("includeCancellationNotice", e.target.checked)} className="mt-1 size-4" />
          <span>Include cancellation notice on residential quotations</span>
        </label>
      </Field>
      <Field label="Variation clause" htmlFor="vc" hint="Printed on quotation PDFs. Covers scope changes and extra work.">
        <Textarea id="vc" rows={4} value={String(settings.defaultVariationClause ?? "")} onChange={(e) => setS("defaultVariationClause", e.target.value)} />
      </Field>
      <div className="sm:col-span-2">
        <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
          <RefreshCw className="size-4 text-primary-600" aria-hidden /> Material price fluctuation
        </h3>
      </div>
      <Field label="Price fix period (days)" htmlFor="pfp" hint="How long the quoted price is guaranteed.">
        <Input id="pfp" inputMode="numeric" value={String(settings.priceFixPeriodDays ?? 30)} onChange={(e) => setS("priceFixPeriodDays", e.target.value)} />
      </Field>
      <Field label="Escalation threshold (%)" htmlFor="eth" hint="Supplier price increase percentage before passing to customer.">
        <PercentInput id="eth" valueBp={settings.priceFluctuationThresholdBp === "" ? null : numOr(settings.priceFluctuationThresholdBp, 500)} onChange={(bp) => setS("priceFluctuationThresholdBp", bp === null ? "" : String(bp))} />
      </Field>
      <div className="sm:col-span-2">
        <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
          <Landmark className="size-4 text-primary-600" aria-hidden /> Deposit &amp; payment schedule
        </h3>
      </div>
      <Field label="Default deposit (%)" htmlFor="ddp" hint="Percentage of quote total required upfront. Leave empty for no deposit.">
        <PercentInput id="ddp" valueBp={settings.defaultDepositPercentBp === "" || settings.defaultDepositPercentBp == null ? null : numOr(settings.defaultDepositPercentBp, 0)} onChange={(bp) => setS("defaultDepositPercentBp", bp === null ? "" : String(bp))} />
      </Field>
      <Field label="Require deposit" htmlFor="rd" hint="Enforce deposit on all new quotations.">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input id="rd" type="checkbox" checked={Boolean(settings.requireDeposit)} onChange={(e) => setS("requireDeposit", e.target.checked)} className="mt-1 size-4" />
          <span>Require deposit before work begins</span>
        </label>
      </Field>
      <Field label="Email subject" htmlFor="es" hint="Placeholders: {QUOTE_NUMBER}, {CLIENT_NAME}, {BUSINESS_NAME}">
        <Input id="es" value={String(settings.defaultEmailSubject ?? "Your quotation {QUOTE_NUMBER}")} onChange={(e) => setS("defaultEmailSubject", e.target.value)} />
      </Field>
      <Field label="Email message" htmlFor="em" hint="Body used when sending a quotation by email. Same placeholders apply.">
        <Textarea id="em" rows={6} value={String(settings.defaultEmailMessage ?? "")} onChange={(e) => setS("defaultEmailMessage", e.target.value)} />
      </Field>
    </div>
  );
}
