import { formatPenceAsGBP } from "@/lib/money";
import { CATEGORY_LABELS } from "@/lib/calc/types";
import { VariationAcceptancePanel } from "./VariationAcceptancePanel";
import { SupportCta } from "@/components/ui/SupportCta";
import { env } from "@/lib/env";
import type { ShareViewDto } from "@/server/shares";

const VARIATION_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  SENT: "Awaiting your response",
  APPROVED: "Approved",
  DECLINED: "Declined",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function VariationShareView({
  share,
  token,
}: {
  share: ShareViewDto;
  token: string;
}) {
  const v = share.variation;
  if (!v) return null;

  const awaiting = v.status === "SENT";

  return (
    <main className="min-h-dvh bg-gray-50 px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-6 text-center">
          <p className="text-sm font-medium text-emerald-700">{share.business.name}</p>
          <h1 className="mt-1 text-2xl font-semibold text-gray-900">Variation Order</h1>
          <p className="mt-1 text-sm text-gray-600">
            Against {v.quoteNumber} — {v.title}
          </p>
          {v.jobTitle && <p className="mt-0.5 text-xs text-gray-500">Job: {v.jobTitle}</p>}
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
              <dd className="mt-0.5 font-medium text-gray-900">
                {VARIATION_STATUS_LABEL[v.status] ?? v.status}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">Raised</dt>
              <dd className="mt-0.5 font-medium text-gray-900">{formatDate(share.issuedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">Category</dt>
              <dd className="mt-0.5 font-medium text-gray-900">
                {CATEGORY_LABELS[v.category] ?? v.category}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">
                {awaiting ? "Link expires" : "Valid until"}
              </dt>
              <dd className="mt-0.5 font-medium text-gray-900">{formatDate(share.validUntil)}</dd>
            </div>
          </dl>

          {v.description && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Description
              </h3>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                {v.description}
              </p>
            </div>
          )}

          <div className="mt-6 border-t border-gray-100 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              What this adds
            </h3>
            <dl className="mt-2 space-y-1.5 text-sm">
              <div className="flex justify-between text-gray-600">
                <dt>Variation amount (net)</dt>
                <dd className="font-medium text-gray-900">
                  {formatPenceAsGBP(v.netDeltaPence)}
                </dd>
              </div>
              <div className="flex justify-between text-gray-600">
                <dt>VAT</dt>
                <dd className="font-medium text-gray-900">{formatPenceAsGBP(v.vatDeltaPence)}</dd>
              </div>
              <div className="flex justify-between border-t border-gray-100 pt-1.5 text-base font-semibold text-gray-900">
                <dt>Total added</dt>
                <dd>{formatPenceAsGBP(v.grandDeltaPence)}</dd>
              </div>
            </dl>

            <dl className="mt-4 space-y-1.5 border-t border-gray-100 pt-4 text-sm">
              <div className="flex justify-between text-gray-600">
                <dt>Contract total now</dt>
                <dd className="font-medium text-gray-900">
                  {formatPenceAsGBP(
                    v.status === "APPROVED" ? v.beforeGrandTotalPence : v.contractGrandTotalPence,
                  )}
                </dd>
              </div>
              <div className="flex justify-between text-gray-600">
                <dt>Contract total after approval</dt>
                <dd className="font-semibold text-gray-900">
                  {formatPenceAsGBP(v.afterGrandTotalPence)}
                </dd>
              </div>
            </dl>
          </div>

          {v.invoiceIssued && (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="font-medium">An invoice has already been issued for this job.</p>
              <p className="mt-1 text-xs leading-relaxed">
                Approving records your agreement and updates the quotation for this job — it does not
                change the invoice that has already been issued.
              </p>
            </div>
          )}

          <VariationAcceptancePanel
            token={token}
            variation={v}
            termsAndConditions={share.termsAndConditions}
            businessName={share.business.name}
          />

          <p className="mt-6 border-t border-gray-100 pt-4 text-xs leading-relaxed text-gray-500">
            This link expires on {formatDate(share.validUntil)}. If anything looks wrong, contact{" "}
            {share.business.name}
            {share.businessEmail ? ` at ${share.businessEmail}` : ""}.
          </p>
        </div>

        <div className="mt-6 flex justify-center">
          <SupportCta email={env.supportEmail} context="this variation order" />
        </div>
      </div>
    </main>
  );
}
