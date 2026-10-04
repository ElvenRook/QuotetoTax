import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { getPortalQuotationDetail } from "@/server/portal-queries";
import { formatPenceAsGBP } from "@/lib/money";
import { PortalQuoteAcceptance } from "@/components/portal/PortalQuoteAcceptance";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_BADGES: Record<string, { bg: string; text: string; label: string }> = {
  SENT: { bg: "bg-blue-100", text: "text-blue-700", label: "Sent" },
  ACCEPTED: { bg: "bg-emerald-100", text: "text-emerald-700", label: "Accepted" },
  REJECTED: { bg: "bg-red-100", text: "text-red-700", label: "Rejected" },
  EXPIRED: { bg: "bg-gray-100", text: "text-gray-500", label: "Expired" },
};

function Badge({ status }: { status: string }) {
  const badge = STATUS_BADGES[status] ?? { bg: "bg-gray-100", text: "text-gray-500", label: status };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badge.bg} ${badge.text}`}>
      {badge.label}
    </span>
  );
}

function SiteAddress({ quote }: { quote: { siteAddressLine1: string | null; siteCity: string | null; sitePostcode: string | null } }) {
  const parts = [quote.siteAddressLine1, quote.siteCity, quote.sitePostcode].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <div className="col-span-2">
      <p className="text-gray-500">Site address</p>
      <p className="font-medium text-gray-900">{parts.join(", ")}</p>
    </div>
  );
}

export default async function PortalQuoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);
  const ctx = token ? await validatePortalSession(token) : null;
  if (!ctx) return null;

  const quote = await getPortalQuotationDetail(ctx.clientId, ctx.businessId, id);
  if (!quote) notFound();

  return (
    <div className="space-y-6">
      {/* Back link */}
      <Link href="/portal/quotes" className="text-sm font-medium text-emerald-600 hover:text-emerald-700">
        &larr; All quotations
      </Link>

      {/* Header */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">{quote.title}</h1>
            <p className="mt-1 text-sm text-gray-500">{quote.quoteNumber}</p>
          </div>
          <Badge status={quote.status} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-gray-500">Issued</p>
            <p className="font-medium text-gray-900">{formatDate(quote.issuedAt)}</p>
          </div>
          <div>
            <p className="text-gray-500">Valid until</p>
            <p className="font-medium text-gray-900">{formatDate(quote.validUntil)}</p>
          </div>
          <SiteAddress quote={quote} />
        </div>

        {/* Totals */}
        <div className="mt-6 flex items-center justify-end gap-6 text-sm">
          {quote.netSubtotalPence !== null && (
            <div className="text-right">
              <p className="text-gray-500">Net</p>
              <p className="font-semibold text-gray-900">{formatPenceAsGBP(quote.netSubtotalPence)}</p>
            </div>
          )}
          {quote.vatAmountPence !== null && quote.vatAmountPence > 0 && (
            <div className="text-right">
              <p className="text-gray-500">VAT</p>
              <p className="font-semibold text-gray-900">{formatPenceAsGBP(quote.vatAmountPence)}</p>
            </div>
          )}
          <div className="text-right">
            <p className="text-gray-500">Total</p>
            <p className="text-lg font-bold text-gray-900">
              {quote.grandTotalPence !== null ? formatPenceAsGBP(quote.grandTotalPence) : "—"}
            </p>
          </div>
        </div>

        {/* Download PDF — signed copy after acceptance, fresh render otherwise */}
        <div className="mt-6 flex justify-end border-t border-gray-100 pt-4">
          <a
            href={`/api/portal/quotes/${quote.id}/pdf`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
          >
            <Download className="size-4" aria-hidden="true" />
            Download PDF
          </a>
        </div>
      </div>

      {/* Line items */}
      {quote.lineItems.length > 0 && (
        <div className="rounded-2xl bg-white shadow-sm ring-1 ring-gray-200">
          <div className="border-b border-gray-200 px-6 py-3">
            <h2 className="text-sm font-semibold text-gray-900">Line items</h2>
          </div>
          <div className="divide-y divide-gray-100">
            {quote.lineItems.map((item, idx) => (
              <div key={idx} className="px-6 py-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">{item.description}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {item.quantity} {item.unit}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-gray-900">
                    {item.totalPence !== null ? formatPenceAsGBP(item.totalPence) : "—"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Description */}
      {quote.description && (
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
          <h2 className="text-sm font-semibold text-gray-900">Description</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600">{quote.description}</p>
        </div>
      )}

      {/* Payment terms */}
      {quote.paymentTerms && (
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
          <h2 className="text-sm font-semibold text-gray-900">Payment terms</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600">{quote.paymentTerms}</p>
        </div>
      )}

      {/* Acceptance actions (sign & accept / decline) — shows the accepted or
          declined banner instead once the customer has actioned the quote */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
        <PortalQuoteAcceptance quote={quote} />
      </div>
    </div>
  );
}
