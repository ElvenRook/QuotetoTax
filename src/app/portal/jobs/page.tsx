import { cookies } from "next/headers";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { getPortalJobs } from "@/server/portal-queries";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_BADGES: Record<string, { bg: string; text: string; label: string }> = {
  SCHEDULED: { bg: "bg-blue-100", text: "text-blue-700", label: "Scheduled" },
  EN_ROUTE: { bg: "bg-amber-100", text: "text-amber-700", label: "En route" },
  ON_SITE: { bg: "bg-emerald-100", text: "text-emerald-700", label: "On site" },
  COMPLETED: { bg: "bg-gray-100", text: "text-gray-500", label: "Completed" },
  CANCELLED: { bg: "bg-red-100", text: "text-red-700", label: "Cancelled" },
};

function Badge({ status }: { status: string }) {
  const badge = STATUS_BADGES[status] ?? { bg: "bg-gray-100", text: "text-gray-500", label: status };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badge.bg} ${badge.text}`}>
      {badge.label}
    </span>
  );
}

export default async function PortalJobsPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);
  const ctx = token ? await validatePortalSession(token) : null;
  if (!ctx) return null;

  const allJobs = await getPortalJobs(ctx.clientId, ctx.businessId);
  const now = new Date();
  const upcoming = allJobs.filter((j) => new Date(j.date) >= now);
  const past = allJobs.filter((j) => new Date(j.date) < now);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Jobs</h1>
        <p className="mt-1 text-sm text-gray-600">View your scheduled and completed jobs.</p>
      </div>

      {/* Upcoming */}
      <section>
        <h2 className="text-lg font-semibold text-gray-900">Upcoming</h2>
        {upcoming.length === 0 ? (
          <div className="mt-3 rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200">
            <p className="text-sm text-gray-500">No upcoming jobs.</p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {upcoming.map((job) => (
              <div
                key={job.id}
                className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">{job.title}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {formatDate(job.date)}
                      {job.endDate && <> – {formatDate(job.endDate)}</>}
                    </p>
                    {job.location && (
                      <p className="mt-1 text-xs text-gray-500">{job.location}</p>
                    )}
                  </div>
                  <Badge status={job.status} />
                </div>
                {job.notes && (
                  <p className="mt-3 whitespace-pre-wrap text-xs text-gray-500 border-t border-gray-100 pt-3">
                    {job.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Past */}
      {past.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-gray-900">Past</h2>
          <div className="mt-3 space-y-3">
            {past.map((job) => (
              <div
                key={job.id}
                className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">{job.title}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {formatDate(job.date)}
                      {job.endDate && <> – {formatDate(job.endDate)}</>}
                    </p>
                    {job.location && (
                      <p className="mt-1 text-xs text-gray-500">{job.location}</p>
                    )}
                  </div>
                  <Badge status={job.status} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
