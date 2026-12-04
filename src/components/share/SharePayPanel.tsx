"use client";

import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { clientApi, ClientApiError, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface SharePayPanelProps {
  token: string;
  amountPence: number;
  invoiceNumber: string;
}

/**
 * Card payment from the public share page. The amount is display-only — the
 * server re-derives the balance from the invoice and never trusts this value.
 */
export function SharePayPanel({ token, amountPence, invoiceNumber }: SharePayPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePay() {
    setLoading(true);
    setError(null);
    try {
      const result = await clientApi<{ url: string }>(`/api/share/${token}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: "card" }),
      });
      window.location.href = result.url;
    } catch (e) {
      setError(e instanceof ClientApiError ? errorMessage(e, "Payment could not be started") : "An unexpected error occurred");
      setLoading(false);
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={handlePay}
        disabled={loading}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60"
      >
        {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <CreditCard className="size-4" aria-hidden="true" />}
        {loading ? "Redirecting to secure checkout…" : `Pay ${formatPenceAsGBP(amountPence)} by card`}
      </button>
      <p className="mt-2 text-xs text-gray-500">
        You will be redirected to a secure card checkout for invoice {invoiceNumber}. Card details are never
        seen by us.
      </p>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
