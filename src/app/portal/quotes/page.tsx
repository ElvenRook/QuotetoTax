import { cookies } from "next/headers";
import Link from "next/link";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { getPortalQuotations } from "@/server/portal-queries";
import { formatPenceAsGBP } from "@/lib/money";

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

export default async function PortalQuotesPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);
  const ctx = token ? await validatePortalSession(token) : null;
  if (!ctx) return null;

  const quotes = await getPortalQuotations(ctx.clientId, ctx.businessId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Quotations</h1>
        <p className="mt-1 text-sm text-gray-600">View and accept quotations.</p>
      </div>

      {quotes.length === 0 ? (
        <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-gray-200">
          <p className="text-sm text-gray-500">No quotations yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {quotes.map((q) => (
            <Link
              key={q.id}
              href={`/portal/quotes/${q.id}`}
              className="block rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 transition-colors hover:bg-gray-50 sm:p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{q.title}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{q.quoteNumber}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {q.issuedAt ? <>Issued {formatDate(q.issuedAt)}</> : "Not yet issued"}
                    {q.validUntil && <> · Valid until {formatDate(q.validUntil)}</>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Badge status={q.status} />
                  <p className="text-sm font-semibold text-gray-900">
                    {q.grandTotalPence !== null ? formatPenceAsGBP(q.grandTotalPence) : "—"}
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
