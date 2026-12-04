import type { Metadata } from "next";
import Link from "next/link";
import { getShare } from "@/server/shares";
import { formatPenceAsGBP } from "@/lib/money";
import { ShareAcceptancePanel } from "@/components/share/ShareAcceptancePanel";
import { VariationShareView } from "@/components/share/VariationShareView";
import { BankDetailsCard } from "@/components/share/BankDetailsCard";
import { SharePayPanel } from "@/components/share/SharePayPanel";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { MarkdownRenderer } from "@/components/ui/MarkdownRenderer";
import { parseSpecFields, tradeLabel } from "@/lib/spec";
import { env } from "@/lib/env";
import { SupportCta } from "@/components/ui/SupportCta";

export const metadata: Metadata = { title: "Shared document", robots: { index: false, follow: false } };

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function safeJson<T>(json: string | null | undefined): T | null {
  if (!json) return null;
  try { return JSON.parse(json) as T; } catch { return null; }
}

function formatSpecValue(v: string | number | boolean | undefined, unit?: string): string {
  if (v === undefined || v === null || v === "") return "";
  const display = typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
  return unit ? `${display} ${unit}` : display;
}

function SpecBadge({ label, value, unit }: { label: string; value: string | number | boolean | undefined; unit?: string }) {
  const formatted = formatSpecValue(value, unit);
  if (!formatted) return null;
  return (
    <div className="flex items-baseline justify-between gap-2 py-1">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="text-xs font-medium text-gray-900">{formatted}</span>
    </div>
  );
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
// The token IS the capability: unguessable and time-limited (30 days by
// default; invoice payment links can live up to 180 days to outlive the due
// date). No auth cookies; renders only what the business chose to share.
export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paid?: string; cancelled?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  let share;
  try {
    share = await getShare(token);
  } catch {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-gray-50 px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200">
          <h1 className="text-xl font-semibold text-gray-900">This link has expired</h1>
          <p className="mt-2 text-sm text-gray-600">
            Share links are time-limited for security. Ask the sender for a fresh link.
          </p>
          <div className="mt-4 flex justify-center">
            <SupportCta email={env.supportEmail} context="this link" />
          </div>
        </div>
      </main>
    );
  }

  const isQuote = share.documentType === "QUOTATION";
  const isCreditNote = share.documentType === "CREDIT_NOTE";
  const isCertificate = share.documentType === "CERTIFICATE";
  const isInvoice = share.documentType === "INVOICE";
  const currency = share.currency === "GBP" ? "GBP" : share.currency;
  // Only an issued, still-unpaid invoice can be paid — drafts/voids/paid
  // invoices never advertise payment options.
  const payableInvoice =
    isInvoice &&
    (share.status === "SENT" || share.status === "OVERDUE" || share.status === "PARTIAL") &&
    share.outstandingPence !== null &&
    share.outstandingPence > 0;

  // Variations get a dedicated customer view (approve/decline by typed name).
  // The guard also narrows ShareDocumentType below for ShareAcceptancePanel.
  if (share.documentType === "VARIATION") {
    return <VariationShareView share={share} token={token} />;
  }

  return (
    <main className="min-h-dvh bg-gray-50 px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-6 text-center">
          <p className="text-sm font-medium text-emerald-700">{share.business.name}</p>
          <h1 className="mt-1 text-2xl font-semibold text-gray-900">
            {isCreditNote ? "Credit Note" : isQuote ? "Quotation" : isCertificate ? "Certificate" : "Invoice"} {share.number}
          </h1>
          <p className="mt-1 text-sm text-gray-600">{share.title}</p>
          {(share.business.phone || share.business.email) && (
            <p className="mt-2 text-xs text-gray-500">
              {[share.business.phone, share.business.email].filter(Boolean).join(" · ")}
            </p>
          )}
        </header>

        {isInvoice && query?.paid === "1" && (
          <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <p className="font-semibold">Payment received — thank you.</p>
            <p className="mt-0.5 text-emerald-700">
              Your card payment was submitted successfully. It will show on this invoice once{" "}
              {share.business.name} confirms it — keep this page or your receipt email for your records.
            </p>
          </div>
        )}
        {isInvoice && query?.cancelled === "1" && (
          <div role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p className="font-semibold">Card payment cancelled</p>
            <p className="mt-0.5 text-amber-700">No money has been taken. You can try again below, or pay by bank transfer.</p>
          </div>
        )}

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
            {isQuote || isCertificate ? (
              <div>
                <dt className="text-xs uppercase tracking-wide text-gray-500">Valid until</dt>
                <dd className="mt-0.5 font-medium text-gray-900">{formatDate(share.validUntil)}</dd>
              </div>
            ) : isCreditNote ? null : (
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

          {/* Credit note details */}
          {isCreditNote && (share.creditNoteOfNumber || share.creditNoteReason) && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Credit note details</h3>
              <dl className="mt-2 space-y-1.5 text-sm">
                {share.creditNoteOfNumber && (
                  <div>
                    <dt className="text-gray-500">Original invoice</dt>
                    <dd className="mt-0.5 font-medium text-gray-900">{share.creditNoteOfNumber}</dd>
                  </div>
                )}
                {share.creditNoteReason && (
                  <div>
                    <dt className="text-gray-500">Reason</dt>
                    <dd className="mt-0.5 font-medium text-gray-900 whitespace-pre-wrap">{share.creditNoteReason}</dd>
                  </div>
                )}
              </dl>
            </div>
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

          {/* Job details (quotations only) */}
          {isQuote && (share.description || share.scopeOfWork || share.siteAddressLine1 || share.startDate) && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Job details</h3>
              <dl className="mt-2 space-y-1.5 text-sm">
                {share.description && (
                  <div>
                    <dt className="text-gray-500">Description</dt>
                    <dd className="mt-0.5 font-medium text-gray-900">{share.description}</dd>
                  </div>
                )}
                {share.scopeOfWork && (
                  <div>
                    <dt className="text-gray-500">Scope of work</dt>
                    <dd className="mt-0.5 font-medium text-gray-900 whitespace-pre-wrap">{share.scopeOfWork}</dd>
                  </div>
                )}
                {(share.siteAddressLine1 || share.siteCity || share.sitePostcode) && (
                  <div>
                    <dt className="text-gray-500">Site address</dt>
                    <dd className="mt-0.5 font-medium text-gray-900">
                      {[share.siteAddressLine1, share.siteCity, share.sitePostcode].filter(Boolean).join(", ")}
                    </dd>
                  </div>
                )}
                {share.startDate && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Start date</dt>
                    <dd className="font-medium text-gray-900">{formatDate(share.startDate)}</dd>
                  </div>
                )}
                {share.completionDate && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Completion date</dt>
                    <dd className="font-medium text-gray-900">{formatDate(share.completionDate)}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* Specification */}
          {isQuote && share.tradeType && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Specification</h3>
              <p className="mt-1 text-sm font-medium text-gray-900">{tradeLabel(share.tradeType)}</p>
              {(() => {
                const fields = parseSpecFields(share.specFieldsJson);
                if (fields.length === 0) return null;
                return (
                  <div className="mt-2 divide-y divide-gray-50">
                    {fields.map((f) => (
                      <SpecBadge key={f.key} label={f.label} value={f.value} unit={f.unit} />
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Collapsible detail sections */}
          {isQuote && share.methodStatement && (
            <div className="mt-6">
              <CollapsibleSection title="Method statement">
                <MarkdownRenderer content={share.methodStatement} />
              </CollapsibleSection>
            </div>
          )}

          {isQuote && (() => {
            const phases = safeJson<Array<{ name?: string; description?: string }>>(share.scheduleJson);
            if (!Array.isArray(phases) || phases.length === 0) return null;
            return (
              <div className="mt-6">
                <CollapsibleSection title="Programme">
                  <ol className="list-decimal list-inside space-y-1">
                    {phases.map((p, i) => (
                      <li key={i}>
                        <span className="font-medium">{p.name}</span>
                        {p.description ? <span className="text-gray-500"> — {p.description}</span> : null}
                      </li>
                    ))}
                  </ol>
                </CollapsibleSection>
              </div>
            );
          })()}

          {isQuote && (() => {
            const hazards = safeJson<Array<{ hazard?: string; whoMightBeHarmed?: string; likelihood?: string; severity?: string; controls?: string }>>(share.riskAssessmentJson);
            if (!Array.isArray(hazards) || hazards.length === 0) return null;
            return (
              <div className="mt-6">
                <CollapsibleSection title="Risk assessment">
                  <p className="mb-2 italic">Draft hazards, who might be harmed and controls — review before sending.</p>
                  <ol className="list-decimal list-inside space-y-2">
                    {hazards.map((h, i) => (
                      <li key={i}>
                        <span className="font-medium">{h.hazard}</span>
                        {h.likelihood || h.severity ? (
                          <span className="text-gray-500"> ({[h.likelihood, h.severity].filter(Boolean).join(" / ")})</span>
                        ) : null}
                        {h.whoMightBeHarmed && <div className="ml-4 text-gray-500">Affects: {h.whoMightBeHarmed}</div>}
                        {h.controls && <div className="ml-4 text-gray-500">Controls: {h.controls}</div>}
                      </li>
                    ))}
                  </ol>
                </CollapsibleSection>
              </div>
            );
          })()}

          {isQuote && share.variationClause && (
            <div className="mt-6">
              <CollapsibleSection title="Variations">
                <MarkdownRenderer content={share.variationClause} />
              </CollapsibleSection>
            </div>
          )}

          {isQuote && share.priceFixPeriodDays && (
            <div className="mt-6">
              <CollapsibleSection title="Material price fluctuation">
                <p className="text-xs text-gray-600">
                  Prices are fixed for <strong>{share.priceFixPeriodDays} days</strong> from the issue date.
                  {share.priceFluctuationThresholdBp ? (
                    <> Beyond a ±{(share.priceFluctuationThresholdBp / 100).toFixed(0)}% fluctuation, prices may be adjusted.</>
                  ) : null}
                </p>
                {(share.dayRatePence || share.calloutRatePence) && (
                  <dl className="mt-2 space-y-1 text-xs">
                    {share.dayRatePence && (
                      <div className="flex justify-between">
                        <dt className="text-gray-500">Day rate</dt>
                        <dd className="font-medium text-gray-900">{formatPenceAsGBP(share.dayRatePence)}</dd>
                      </div>
                    )}
                    {share.calloutRatePence && (
                      <div className="flex justify-between">
                        <dt className="text-gray-500">Call-out rate</dt>
                        <dd className="font-medium text-gray-900">{formatPenceAsGBP(share.calloutRatePence)}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </CollapsibleSection>
            </div>
          )}

          {isQuote && (() => {
            const items = safeJson<string[]>(share.assumptionsJson);
            if (!Array.isArray(items) || items.length === 0) return null;
            return (
              <div className="mt-6">
                <CollapsibleSection title="Assumptions">
                  <ul className="list-disc list-inside space-y-0.5">
                    {items.map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </CollapsibleSection>
              </div>
            );
          })()}

          {isQuote && (() => {
            const items = safeJson<string[]>(share.exclusionsJson);
            if (!Array.isArray(items) || items.length === 0) return null;
            return (
              <div className="mt-6">
                <CollapsibleSection title="Exclusions">
                  <ul className="list-disc list-inside space-y-0.5">
                    {items.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </CollapsibleSection>
              </div>
            );
          })()}

          {isQuote && (
            <div id="sign">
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
            </div>
          )}

          {isInvoice &&
            (share.bankAccountName ||
              share.bankSortCode ||
              share.bankAccountNumber ||
              share.paymentLinkUrl ||
              (payableInvoice && share.cardPaymentAvailable)) && (
            <section id="pay" className="mt-6 scroll-mt-6 border-t border-gray-100 pt-4">
              <h2 className="text-sm font-semibold text-gray-900">Pay this invoice</h2>
              {payableInvoice && share.outstandingPence !== null ? (
                <p className="mt-1 text-sm text-gray-600">
                  Amount due{" "}
                  <span className="font-semibold text-gray-900">
                    {formatPenceAsGBP(share.outstandingPence)}
                  </span>
                  {share.dueAt ? <> · due {formatDate(share.dueAt)}</> : null}
                </p>
              ) : (
                <p className="mt-1 text-sm text-gray-600">
                  This invoice is {STATUS_LABEL[share.status]?.toLowerCase() ?? "not payable"} — payment details are shown for reference.
                </p>
              )}
              {payableInvoice && share.cardPaymentAvailable && share.outstandingPence !== null && (
                <SharePayPanel
                  token={token}
                  amountPence={share.outstandingPence}
                  invoiceNumber={share.number}
                />
              )}
              {payableInvoice && !share.cardPaymentAvailable && share.paymentLinkUrl && (
                <div className="mt-4">
                  <a
                    href={share.paymentLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  >
                    Pay online
                  </a>
                  <p className="mt-2 text-xs text-gray-500">
                    Opens {share.business.name}&apos;s secure payment page. Please quote{" "}
                    <span className="font-mono">{share.paymentReference ?? share.number}</span> if asked for a reference.
                  </p>
                </div>
              )}
              <BankDetailsCard
                bankAccountName={share.bankAccountName}
                bankSortCode={share.bankSortCode}
                bankAccountNumber={share.bankAccountNumber}
                bankName={share.bankName}
                reference={share.paymentReference ?? share.number}
              />
              {(share.bankSortCode || share.bankAccountNumber) && (
                <p className="mt-2 text-xs text-gray-500">
                  Please use this reference so your payment can be matched to this invoice automatically.
                </p>
              )}
            </section>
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
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
            >
              Download PDF
            </Link>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center gap-1">
          <SupportCta email={env.supportEmail} context={isQuote ? "this quotation" : "this invoice"} />
          <p className="text-center text-xs text-gray-500">
            Sent by {share.business.name} via QuotetoTax · {currency}
          </p>
        </div>
      </div>
    </main>
  );
}
