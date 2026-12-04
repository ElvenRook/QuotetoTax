"use client";

import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

export function BankSection({ settings, setS }: { settings: Record<string, string | number | boolean | null>; setS: (k: string, v: string | number | boolean | null) => void }) {
  return (
    <div className="space-y-4">
      <Field label="Account name" htmlFor="bankAccountName" hint="Name on the bank account">
        <Input id="bankAccountName" value={String(settings.bankAccountName ?? "")} onChange={(e) => setS("bankAccountName", e.target.value)} />
      </Field>
      <Field label="Sort code" htmlFor="bankSortCode" hint="e.g. 12-34-56">
        <Input id="bankSortCode" value={String(settings.bankSortCode ?? "")} onChange={(e) => setS("bankSortCode", e.target.value)} />
      </Field>
      <Field label="Account number" htmlFor="bankAccountNumber" hint="e.g. 12345678">
        <Input id="bankAccountNumber" value={String(settings.bankAccountNumber ?? "")} onChange={(e) => setS("bankAccountNumber", e.target.value)} />
      </Field>
      <Field label="Bank name" htmlFor="bankName" hint="e.g. Barclays Business Banking">
        <Input id="bankName" value={String(settings.bankName ?? "")} onChange={(e) => setS("bankName", e.target.value)} />
      </Field>
      <p className="text-xs text-gray-500 dark:text-zinc-400">These details are shown on your quotation and invoice PDFs so clients know how to pay by BACS.</p>

      <div className="border-t border-slate-100 pt-4 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Your own payment link</h3>
        <Field
          label="Payment link (optional)"
          htmlFor="paymentLinkUrl"
          hint="Paste a Stripe Payment Link, PayPal, Square or GoCardless URL"
        >
          <Input
            id="paymentLinkUrl"
            type="url"
            inputMode="url"
            value={String(settings.paymentLinkUrl ?? "")}
            onChange={(e) => setS("paymentLinkUrl", e.target.value)}
            placeholder="https://buy.stripe.com/…"
          />
        </Field>
        <p className="mt-2 text-xs text-gray-500 dark:text-zinc-400">
          When set, invoice emails and the public invoice page show a <strong>Pay online</strong> button alongside
          your bank details. Use a link that lets the client enter the amount — we never take a cut or process the
          payment ourselves.
        </p>
      </div>

      <div className="border-t border-slate-100 pt-4 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Automatic matching</h3>
        <p className="mt-1 text-sm text-text-muted">
          When on, newly imported bank payments whose reference uniquely identifies one invoice — and exactly
          settles its balance — are matched automatically. You&apos;ll see an &quot;Auto&quot; badge on each row and
          can undo any match with one click. Payments imported before you turn this on always stay manual.
        </p>
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={Boolean(settings.bankAutoMatchEnabled)}
            onChange={(e) => setS("bankAutoMatchEnabled", e.target.checked)}
            className="mt-1 size-4"
          />
          <span>Auto-match new bank imports (reference-unique only)</span>
        </label>
      </div>
    </div>
  );
}
