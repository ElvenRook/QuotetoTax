import type { Metadata } from "next";
import Link from "next/link";
import { getShare } from "@/server/shares";
import { formatPenceAsGBP } from "@/lib/money";
import { ShareAcceptancePanel } from "@/components/share/ShareAcceptancePanel";
import { BankDetailsCard } from "@/components/share/BankDetailsCard";

export const metadata: Metadata = { title: "Shared document", robots: { index: false, follow: false } };

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
  ARCHIVED: "Archived",
  PARTIAL: "Partially paid",
  PAID: "Paid",
  OVERDUE: "Overdue",
  VOID: "Void",
};

// GET /s/[token] — public read-only view of a shared quotation or invoice.
// The token IS the capability: unguessable, expires after 30 days. No auth
// cookies; renders only what the business chose to share.
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let share;
  try {
    share = await getShare(token);
  } catch {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-gray-50 px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200">
          <h1 className="text-xl font-semibold text-gray-900">This link has expired</h1>
          <p className="mt-2 text-sm text-gray-600">
            Share links are only valid for 30 days. Ask the sender for a fresh link.
          </p>
        </div>
      </main>
    );
  }

  const isQuote = share.documentType === "QUOTATION";
  const currency = share.currency === "GBP" ? "GBP" : share.currency;

  return (
    <main className="min-h-dvh bg-gray-50 px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-6 text-center">
          <p className="text-sm font-medium text-emerald-700">{share.business.name}</p>
          <h1 className="mt-1 text-2xl font-semibold text-gray-900">
            {isQuote ? "Quotation" : "Invoice"} {share.number}
          </h1>
          <p className="mt-1 text-sm text-gray-600">{share.title}</p>
          {(share.business.phone || share.business.email) && (
            <p className="mt-2 text-xs text-gray-500">
              {[share.business.phone, share.business.email].filter(Boolean).join(" · ")}
            </p>
          )}
        </header>

        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200 sm:p-8">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">Status</dt>
              <dd className="mt-0.5 font-medium text-gray-900">{STATUS_LABEL[share.status] ?? share.status}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">Issued</dt>
              <dd className="mt-0.5 font-medium text-gray-900">{formatDate(share.issuedAt)}</dd>
            </div>
            {isQuote ? (
              <div>
                <dt className="text-xs uppercase tracking-wide text-gray-500">Valid until</dt>
                <dd className="mt-0.5 font-medium text-gray-900">{formatDate(share.validUntil)}</dd>
              </div>
            ) : (
              <div>
                <dt className="text-xs uppercase tracking-wide text-gray-500">Due</dt>
                <dd className="mt-0.5 font-medium text-gray-900">{formatDate(share.dueAt)}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">Total</dt>
              <dd className="mt-0.5 font-semibold text-gray-900">
                {share.grandTotalPence !== null ? formatPenceAsGBP(share.grandTotalPence) : "—"}
              </dd>
            </div>
          </dl>

          {share.lineItems.length > 0 && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <ul className="divide-y divide-gray-100">
                {share.lineItems.map((item, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 truncate text-gray-700">
                      {item.description}
                      <span className="ml-2 text-xs text-gray-400">
                        {item.quantity} × {item.unit || "unit"}
                      </span>
                    </span>
                    <span className="shrink-0 font-medium text-gray-900">
                      {item.totalPence !== null ? formatPenceAsGBP(item.totalPence) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
              {share.netSubtotalPence !== null && (
                <dl className="mt-2 space-y-1 border-t border-gray-100 pt-3 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <dt>Subtotal</dt>
                    <dd>{formatPenceAsGBP(share.netSubtotalPence)}</dd>
                  </div>
                  {share.vatAmountPence !== null && share.vatAmountPence > 0 && (
                    <div className="flex justify-between text-gray-600">
                      <dt>VAT</dt>
                      <dd>{formatPenceAsGBP(share.vatAmountPence)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-semibold text-gray-900">
                    <dt>Total</dt>
                    <dd>{share.grandTotalPence !== null ? formatPenceAsGBP(share.grandTotalPence) : "—"}</dd>
                  </div>
                  {!isQuote && share.outstandingPence !== null && share.outstandingPence > 0 && (
                    <div className="flex justify-between font-medium text-emerald-700">
                      <dt>Amount due</dt>
                      <dd>{formatPenceAsGBP(share.outstandingPence)}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          )}

          {share.paymentTerms && (
            <p className="mt-6 border-t border-gray-100 pt-4 text-xs leading-relaxed text-gray-500">
              {share.paymentTerms}
            </p>
          )}

          {/* Payment schedule / deposit */}
          {(() => {
            if (!isQuote || share.grandTotalPence == null || share.grandTotalPence === 0) return null;
            const total = share.grandTotalPence;
            const effectiveDepositBp = share.depositPercentBp ?? share.settings.defaultDepositPercentBp;
            const hasDeposit = effectiveDepositBp != null && effectiveDepositBp > 0;
            let milestones: Array<{ label: string; percentBp: number }> = [];
            if (share.paymentScheduleJson) {
              try { milestones = JSON.parse(share.paymentScheduleJson); } catch { /* ignore */ }
            }
            if (!hasDeposit && milestones.length === 0) return null;
            return (
              <div className="mt-6 border-t border-gray-100 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Payment schedule</h3>
                {hasDeposit ? (
                  <p className="mt-2 text-sm text-gray-700">
                    Deposit required: {((effectiveDepositBp / 10000) * 100).toFixed(0)}% ({formatPenceAsGBP(Math.round(total * effectiveDepositBp / 10000))})
                  </p>
                ) : null}
                {milestones.length > 0 ? (
                  <ul className="mt-1 space-y-1 text-sm text-gray-600">
                    {milestones.map((m, i) => (
                      <li key={i}>{m.label}: {((m.percentBp / 10000) * 100).toFixed(0)}% ({formatPenceAsGBP(Math.round(total * m.percentBp / 10000))})</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })()}

          <ShareAcceptancePanel
            token={token}
            documentType={share.documentType}
            status={share.status}
            customerAcceptedAt={share.customerAcceptedAt}
            customerDeclinedAt={share.customerDeclinedAt}
            customerDeclineReason={share.customerDeclineReason}
            acceptedByName={share.acceptedByName}
            termsAndConditions={share.termsAndConditions}
            showCancellationNotice={share.showCancellationNotice}
            businessName={share.business.name}
            businessEmail={share.businessEmail}
            businessAddress={share.businessAddress}
          />

          {!isQuote && (share.bankAccountName || share.bankSortCode || share.bankAccountNumber) && (
            <BankDetailsCard
              bankAccountName={share.bankAccountName}
              bankSortCode={share.bankSortCode}
              bankAccountNumber={share.bankAccountNumber}
              bankName={share.bankName}
              reference={share.number}
            />
          )}

          {isQuote && (share.bankAccountName || share.bankSortCode || share.bankAccountNumber) && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Bank details</h3>
              <dl className="mt-2 space-y-1 text-sm">
                {share.bankAccountName && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Account name</dt>
                    <dd className="font-medium text-gray-900">{share.bankAccountName}</dd>
                  </div>
                )}
                {share.bankSortCode && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Sort code</dt>
                    <dd className="font-medium text-gray-900">{share.bankSortCode}</dd>
                  </div>
                )}
                {share.bankAccountNumber && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Account number</dt>
                    <dd className="font-medium text-gray-900">{share.bankAccountNumber}</dd>
                  </div>
                )}
                {share.bankName && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Bank</dt>
                    <dd className="font-medium text-gray-900">{share.bankName}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          <div className="mt-6 flex justify-center">
            <Link
              href={`/api/share/${token}/pdf`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              Download PDF
            </Link>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-gray-400">
          Sent by {share.business.name} via Quotation Master · {currency}
        </p>
      </div>
    </main>
  );
}
