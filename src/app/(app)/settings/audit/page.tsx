import { requireOrgPage } from "@/server/org";
import { AuditLog } from "@/components/settings/AuditLog";

export const metadata = { title: "Activity Log" };

export default async function AuditPage() {
  await requireOrgPage();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100 sm:text-2xl">Activity Log</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          View who did what and when across your business.
        </p>
      </div>
      <AuditLog />
    </div>
  );
}
