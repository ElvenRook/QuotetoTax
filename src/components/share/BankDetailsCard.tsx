"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

interface BankDetailsCardProps {
  bankAccountName: string | null;
  bankSortCode: string | null;
  bankAccountNumber: string | null;
  bankName: string | null;
  reference: string;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: select text
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-700"
      title={`Copy ${label}`}
    >
      {copied ? (
        <>
          <Check className="size-3" />
          Copied
        </>
      ) : (
        <>
          <Copy className="size-3" />
          Copy
        </>
      )}
    </button>
  );
}

export function BankDetailsCard({
  bankAccountName,
  bankSortCode,
  bankAccountNumber,
  bankName,
  reference,
}: BankDetailsCardProps) {
  if (!bankAccountName && !bankSortCode && !bankAccountNumber) return null;

  return (
    <div className="mt-6 border-t border-gray-100 pt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        Pay by bank transfer
      </h3>
      <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
        <dl className="space-y-2 text-sm">
          {bankAccountName && (
            <div className="flex items-center justify-between">
              <dt className="text-gray-600">Account name</dt>
              <dd className="flex items-center gap-2 font-medium text-gray-900">
                {bankAccountName}
                <CopyButton text={bankAccountName} label="account name" />
              </dd>
            </div>
          )}
          {bankSortCode && (
            <div className="flex items-center justify-between">
              <dt className="text-gray-600">Sort code</dt>
              <dd className="flex items-center gap-2 font-medium text-gray-900">
                {bankSortCode}
                <CopyButton text={bankSortCode} label="sort code" />
              </dd>
            </div>
          )}
          {bankAccountNumber && (
            <div className="flex items-center justify-between">
              <dt className="text-gray-600">Account number</dt>
              <dd className="flex items-center gap-2 font-medium text-gray-900">
                {bankAccountNumber}
                <CopyButton text={bankAccountNumber} label="account number" />
              </dd>
            </div>
          )}
          {bankName && (
            <div className="flex items-center justify-between">
              <dt className="text-gray-600">Bank</dt>
              <dd className="font-medium text-gray-900">{bankName}</dd>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-emerald-200 pt-2">
            <dt className="text-gray-600">Reference</dt>
            <dd className="flex items-center gap-2 font-semibold text-emerald-700">
              {reference}
              <CopyButton text={reference} label="reference" />
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
