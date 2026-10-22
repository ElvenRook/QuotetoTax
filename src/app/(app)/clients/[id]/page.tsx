import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, PageHeader, StatusBadge, InvoiceStatusBadge } from "@/components/ui/display";
import { ClientForm } from "@/components/clients/ClientForm";
import { XeroSyncBadge } from "@/components/integrations/XeroSyncBadge";
import { QboSyncBadge } from "@/components/integrations/QboSyncBadge";
import { toFormValues } from "@/lib/client-form-values";
import { requireBusiness } from "@/server/session";
import { getClientForOwnerWithStats, listCustomFields } from "@/server/clients";
import { getUserOrgTeams } from "@/server/teams";
import { formatPenceAsGBP } from "@/lib/money";

export const metadata: Metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, business } = await requireBusiness();
  const client = await getClientForOwnerWithStats(business.id, id).catch((e) => {
    if (e?.code === "P2025" || e?.message?.includes("not found")) return null;
    throw e;
  });
  if (!client) notFound();
  const fields = await listCustomFields(business.id);

  // Fetch teams for the user's organization
  let teams: { id: string; name: string }[] = [];
  if (business.organizationId) {
    const orgTeams = await getUserOrgTeams(session.user.id, business.organizationId);
    teams = orgTeams.map((t) => ({ id: t.id, name: t.name }));
  }

  return (
    <div>
      <Link href="/clients" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Back to clients
      </Link>
      <PageHeader title="Edit client" description={client.name} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <XeroSyncBadge entity="client" id={client.id} />
        <QboSyncBadge entity="client" id={client.id} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card className="p-5 sm:p-6">
          <ClientForm
            clientId={client.id}
            initial={toFormValues(client)}
            customFields={fields.map((f) => ({ id: f.id, name: f.name, type: f.type }))}
            teams={teams}
          />
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Invoices</h2>
            <div className="mt-3 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total</p>
                <p className="mt-1 text-lg font-bold text-slate-900">{client.invoices.total}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Outstanding</p>
                <p className="mt-1 text-lg font-bold text-red-600 dark:text-red-400">{formatPenceAsGBP(client.invoices.outstandingPence)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Overdue</p>
                <p className="mt-1 text-lg font-bold text-amber-700 dark:text-amber-400">{client.invoices.overdueCount}</p>
              </div>
            </div>

            {client.invoices.items.length > 0 ? (
              <ul className="mt-4 divide-y divide-slate-100">
                {client.invoices.items.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/invoices/${inv.id}`} className="truncate text-sm font-medium text-slate-900 hover:text-blue-600">
                        {inv.invoiceNumber}
                      </Link>
                      <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{inv.title}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{formatPenceAsGBP(inv.outstandingPence)}</span>
                      <InvoiceStatusBadge status={inv.status} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">No invoices yet.</p>
            )}
          </Card>

          {client.quotations.length > 0 ? (
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Recent quotations</h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {client.quotations.map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/quotations/${q.id}`} className="truncate text-sm font-medium text-slate-900 hover:text-blue-600">
                        {q.quoteNumber}
                      </Link>
                      <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{q.title}</p>
                    </div>
                    <StatusBadge status={q.status} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}