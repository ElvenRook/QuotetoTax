import { cookies } from "next/headers";
import Link from "next/link";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { getPortalInvoices } from "@/server/portal-queries";
import { formatPenceAsGBP } from "@/lib/money";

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

export default async function PortalInvoicesPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);
  const ctx = token ? await validatePortalSession(token) : null;
  if (!ctx) return null;

  const invoices = await getPortalInvoices(ctx.clientId, ctx.businessId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Invoices</h1>
        <p className="mt-1 text-sm text-gray-600">View your invoices and payment status.</p>
      </div>

      {invoices.length === 0 ? (
        <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-gray-200">
          <p className="text-sm text-gray-500">No invoices yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => (
            <Link
              key={inv.id}
              href={`/portal/invoices/${inv.id}`}
              className="block rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 transition-colors hover:bg-gray-50 sm:p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{inv.title}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{inv.invoiceNumber}</p>
                  <p className="mt-1 text-xs text-gray-400">
                    {inv.issuedAt && <>Issued {formatDate(inv.issuedAt)}</>}
                    {inv.dueAt && <> · Due {formatDate(inv.dueAt)}</>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Badge status={inv.status} />
                  <p className="text-sm font-semibold text-gray-900">
                    {inv.grandTotalPence !== null ? formatPenceAsGBP(inv.grandTotalPence) : "—"}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
