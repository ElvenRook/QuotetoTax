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
      <p className="text-xs text-gray-500">These details are shown on your quotation and invoice PDFs so clients know how to pay by BACS.</p>
    </div>
  );
}
