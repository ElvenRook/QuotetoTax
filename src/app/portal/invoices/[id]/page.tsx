import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { getPortalInvoiceDetail } from "@/server/portal-queries";
import { formatPenceAsGBP } from "@/lib/money";
import { PayInvoiceButton } from "@/components/portal/PayInvoiceButton";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_BADGES: Record<string, { bg: string; text: string; label: string }> = {
  SENT: { bg: "bg-blue-100", text: "text-blue-700", label: "Sent" },
  PARTIAL: { bg: "bg-amber-100", text: "text-amber-700", label: "Partially paid" },
  PAID: { bg: "bg-emerald-100", text: "text-emerald-700", label: "Paid" },
  OVERDUE: { bg: "bg-red-100", text: "text-red-700", label: "Overdue" },
  VOID: { bg: "bg-gray-100", text: "text-gray-500", label: "Void" },
};

function Badge({ status }: { status: string }) {
  const badge = STATUS_BADGES[status] ?? { bg: "bg-gray-100", text: "text-gray-500", label: status };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badge.bg} ${badge.text}`}>
      {badge.label}
    </span>
  );
}

export default async function PortalInvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);
  const ctx = token ? await validatePortalSession(token) : null;
  if (!ctx) return null;

  const invoice = await getPortalInvoiceDetail(ctx.clientId, ctx.businessId, id);
  if (!invoice) notFound();

  return (
    <div className="space-y-6">
      {/* Back link */}
      <Link href="/portal/invoices" className="text-sm font-medium text-emerald-600 hover:text-emerald-700">
        &larr; All invoices
      </Link>

      {/* Header */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">{invoice.title}</h1>
            <p className="mt-1 text-sm text-gray-500">{invoice.invoiceNumber}</p>
          </div>
          <Badge status={invoice.status} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-gray-500">Issued</p>
            <p className="font-medium text-gray-900">{formatDate(invoice.issuedAt)}</p>
          </div>
          <div>
            <p className="text-gray-500">Due</p>
            <p className="font-medium text-gray-900">{formatDate(invoice.dueAt)}</p>
          </div>
          {invoice.paidAt && (
            <div>
              <p className="text-gray-500">Paid</p>
              <p className="font-medium text-gray-900">{formatDate(invoice.paidAt)}</p>
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="mt-6 flex items-center justify-end gap-6 text-sm">
          {invoice.netSubtotalPence !== null && (
            <div className="text-right">
              <p className="text-gray-500">Net</p>
              <p className="font-semibold text-gray-900">{formatPenceAsGBP(invoice.netSubtotalPence)}</p>
            </div>
          )}
          {invoice.vatAmountPence !== null && invoice.vatAmountPence > 0 && (
            <div className="text-right">
              <p className="text-gray-500">VAT</p>
              <p className="font-semibold text-gray-900">{formatPenceAsGBP(invoice.vatAmountPence)}</p>
            </div>
          )}
          <div className="text-right">
            <p className="text-gray-500">Total</p>
            <p className="text-lg font-bold text-gray-900">
              {invoice.grandTotalPence !== null ? formatPenceAsGBP(invoice.grandTotalPence) : "—"}
            </p>
          </div>
        </div>

        {/* Payment summary */}
        {invoice.status !== "VOID" && (
          <div className="mt-4 flex items-center justify-end gap-6 text-sm">
            <div className="text-right">
              <p className="text-gray-500">Paid</p>
              <p className="font-semibold text-emerald-600">{formatPenceAsGBP(invoice.paidPence)}</p>
            </div>
            <div className="text-right">
              <p className="text-gray-500">Outstanding</p>
              <p className={`font-semibold ${invoice.outstandingPence > 0 ? "text-amber-600" : "text-emerald-600"}`}>
                {formatPenceAsGBP(invoice.outstandingPence)}
              </p>
            </div>
          </div>
        )}

        {/* Pay button */}
        {(invoice.status === "SENT" || invoice.status === "OVERDUE") && invoice.outstandingPence > 0 && (
          <div className="mt-4">
            <PayInvoiceButton
              invoiceId={invoice.id}
              outstandingPence={invoice.outstandingPence}
            />
          </div>
        )}
      </div>

      {/* Line items */}
      {invoice.lineItems.length > 0 && (
        <div className="rounded-2xl bg-white shadow-sm ring-1 ring-gray-200">
          <div className="border-b border-gray-200 px-6 py-3">
            <h2 className="text-sm font-semibold text-gray-900">Line items</h2>
          </div>
          <div className="divide-y divide-gray-100">
            {invoice.lineItems.map((item, idx) => (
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

      {/* Notes */}
      {invoice.description && (
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
          <h2 className="text-sm font-semibold text-gray-900">Description</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600">{invoice.description}</p>
        </div>
      )}

      {/* Payment terms */}
      {invoice.paymentTerms && (
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
          <h2 className="text-sm font-semibold text-gray-900">Payment terms</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600">{invoice.paymentTerms}</p>
        </div>
      )}
    </div>
  );
}
