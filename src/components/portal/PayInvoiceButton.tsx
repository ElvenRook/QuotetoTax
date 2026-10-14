"use client";

import { useState } from "react";
import { clientApi, ClientApiError, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface BankTransferDetails {
  bankName: string | null;
  sortCode: string | null;
  accountNumber: string | null;
  accountName: string | null;
  paymentReference: string;
  instructions: string;
}

interface PayInvoiceButtonProps {
  invoiceId: string;
  outstandingPence: number;
}

export function PayInvoiceButton({ invoiceId, outstandingPence }: PayInvoiceButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bankDetails, setBankDetails] = useState<BankTransferDetails | null>(null);
  const [showMethods, setShowMethods] = useState(false);

  async function handlePay(method: "card" | "bacs_debit" | "bank_transfer") {
    setLoading(true);
    setError(null);
    setBankDetails(null);

    try {
      const result = await clientApi<{
        type: "checkout_session" | "bank_transfer";
        url?: string;
        sessionId?: string;
        bankDetails?: BankTransferDetails;
        amountPence: number;
        invoiceNumber: string;
      }>(`/api/invoices/${invoiceId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: method }),
      });

      if (result.type === "checkout_session" && result.url) {
        // Redirect to Stripe Checkout
        window.location.href = result.url;
      } else if (result.type === "bank_transfer" && result.bankDetails) {
        setBankDetails(result.bankDetails);
      }
    } catch (e) {
      if (e instanceof ClientApiError) {
        setError(errorMessage(e, "Payment failed"));
      } else {
        setError("An unexpected error occurred");
      }
    } finally {
      setLoading(false);
    }
  }

  if (outstandingPence <= 0) return null;

  if (bankDetails) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
        <h3 className="text-lg font-semibold text-gray-900">Bank Transfer Details</h3>
        <div className="mt-4 space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-gray-500 dark:text-zinc-400">Bank</p>
              <p className="font-medium text-gray-900">{bankDetails.bankName ?? "—"}</p>
            </div>
            <div>
              <p className="text-gray-500 dark:text-zinc-400">Account Name</p>
              <p className="font-medium text-gray-900">{bankDetails.accountName ?? "—"}</p>
            </div>
            <div>
              <p className="text-gray-500 dark:text-zinc-400">Sort Code</p>
              <p className="font-mono font-medium text-gray-900">{bankDetails.sortCode}</p>
            </div>
            <div>
              <p className="text-gray-500 dark:text-zinc-400">Account Number</p>
              <p className="font-mono font-medium text-gray-900">{bankDetails.accountNumber}</p>
            </div>
          </div>
          <div>
            <p className="text-gray-500 dark:text-zinc-400">Payment Reference</p>
            <p className="font-mono font-semibold text-amber-700 dark:text-amber-400">{bankDetails.paymentReference}</p>
            <p className="mt-1 text-xs text-gray-500 dark:text-zinc-400">
              Please use this reference to ensure your payment is allocated correctly.
            </p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-xs text-gray-600 whitespace-pre-wrap">{bankDetails.instructions}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
      <h3 className="text-lg font-semibold text-gray-900">Pay Invoice</h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-zinc-400">
        Outstanding: <span className="font-semibold text-amber-700 dark:text-amber-400">{formatPenceAsGBP(outstandingPence)}</span>
      </p>

      {error && (
        <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
      )}

      {!showMethods ? (
        <button
          onClick={() => setShowMethods(true)}
          className="mt-4 inline-flex items-center rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          Pay Now
        </button>
      ) : (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-medium text-gray-700">Choose payment method:</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => handlePay("card")}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
            >
              {loading ? "Processing..." : "Pay by Card"}
            </button>
            <button
              onClick={() => handlePay("bacs_debit")}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              {loading ? "Processing..." : "Pay by Direct Debit"}
            </button>
            <button
              onClick={() => handlePay("bank_transfer")}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              {loading ? "Processing..." : "Bank Transfer"}
            </button>
          </div>
          <button
            onClick={() => { setShowMethods(false); setError(null); }}
            className="text-xs text-gray-500 dark:text-zinc-400 hover:text-gray-700"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
