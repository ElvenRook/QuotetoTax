import { cookies } from "next/headers";
import Link from "next/link";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { getPortalDashboard } from "@/server/portal-queries";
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
  PARTIAL: { bg: "bg-amber-100", text: "text-amber-700", label: "Partially paid" },
  PAID: { bg: "bg-emerald-100", text: "text-emerald-700", label: "Paid" },
  OVERDUE: { bg: "bg-red-100", text: "text-red-700", label: "Overdue" },
  SCHEDULED: { bg: "bg-blue-100", text: "text-blue-700", label: "Scheduled" },
  EN_ROUTE: { bg: "bg-amber-100", text: "text-amber-700", label: "En route" },
  ON_SITE: { bg: "bg-emerald-100", text: "text-emerald-700", label: "On site" },
  COMPLETED: { bg: "bg-gray-100", text: "text-gray-500", label: "Completed" },
};

function Badge({ status }: { status: string }) {
  const badge = STATUS_BADGES[status] ?? { bg: "bg-gray-100", text: "text-gray-500", label: status };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badge.bg} ${badge.text}`}>
      {badge.label}
    </span>
  );
}

export default async function PortalDashboardPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);
  const ctx = token ? await validatePortalSession(token) : null;

  if (!ctx) return null;

  const data = await getPortalDashboard(ctx.clientId, ctx.businessId);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Dashboard</h1>
        <p className="mt-1 text-sm text-gray-600">
          Welcome back, {data.client.companyName || data.client.name}.
        </p>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
          <p className="text-xs font-medium text-gray-500">Outstanding</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">
            {data.stats.totalOutstandingPence > 0
              ? formatPenceAsGBP(data.stats.totalOutstandingPence)
              : "—"}
          </p>
          {data.stats.overdueCount > 0 && (
            <p className="mt-0.5 text-xs text-red-600">{data.stats.overdueCount} overdue</p>
          )}
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
          <p className="text-xs font-medium text-gray-500">Active quotes</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">{data.stats.activeQuoteCount}</p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
          <p className="text-xs font-medium text-gray-500">Upcoming jobs</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">{data.stats.upcomingJobCount}</p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200">
          <p className="text-xs font-medium text-gray-500">Invoices</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">{data.outstandingInvoices.length}</p>
        </div>
      </div>

      {/* Active quotes */}
      {data.activeQuotes.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Active Quotations</h2>
            <Link href="/portal/quotes" className="text-sm font-medium text-emerald-700 hover:text-emerald-700">
              View all
            </Link>
          </div>
          <div className="mt-3 space-y-3">
            {data.activeQuotes.slice(0, 5).map((q) => (
              <Link
                key={q.id}
                href={`/portal/quotes/${q.id}`}
                className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 transition-colors hover:bg-gray-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">{q.title}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{q.quoteNumber}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={q.status} />
                  <p className="text-sm font-semibold text-gray-900">
                    {q.grandTotalPence !== null ? formatPenceAsGBP(q.grandTotalPence) : "—"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Outstanding invoices */}
      {data.outstandingInvoices.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Outstanding Invoices</h2>
            <Link href="/portal/invoices" className="text-sm font-medium text-emerald-700 hover:text-emerald-700">
              View all
            </Link>
          </div>
          <div className="mt-3 space-y-3">
            {data.outstandingInvoices.slice(0, 5).map((inv) => (
              <Link
                key={inv.id}
                href={`/portal/invoices/${inv.id}`}
                className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 transition-colors hover:bg-gray-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">{inv.title}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {inv.invoiceNumber}
                    {inv.dueAt && <> · Due {formatDate(inv.dueAt)}</>}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={inv.status} />
                  <p className="text-sm font-semibold text-gray-900">
                    {inv.grandTotalPence !== null ? formatPenceAsGBP(inv.grandTotalPence) : "—"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Upcoming jobs */}
      {data.upcomingJobs.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Upcoming Jobs</h2>
            <Link href="/portal/jobs" className="text-sm font-medium text-emerald-700 hover:text-emerald-700">
              View all
            </Link>
          </div>
          <div className="mt-3 space-y-3">
            {data.upcomingJobs.slice(0, 5).map((job) => (
              <div
                key={job.id}
                className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200"
              >
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">{job.title}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {formatDate(job.date)}
                      {job.location && <> · {job.location}</>}
                    </p>
                  </div>
                  <Badge status={job.status} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Empty state */}
      {data.activeQuotes.length === 0 && data.outstandingInvoices.length === 0 && data.upcomingJobs.length === 0 && (
        <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-gray-200">
          <p className="text-sm text-gray-500">No activity yet. Your quotations, invoices and jobs will appear here.</p>
        </div>
      )}
    </div>
  );
}
