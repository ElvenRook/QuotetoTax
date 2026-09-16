"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Pencil, Trash2, Users, FileText, Upload, Tags } from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { clientApi } from "@/lib/client-api";
import { ImportClientsModal } from "@/components/clients/ImportClientsModal";
import { CustomFieldsModal } from "@/components/clients/CustomFieldsModal";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";

interface ClientRow {
  id: string;
  name: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  clientTeams: { teamId: string }[];
}

const PAGE_SIZE = 20;

export function ClientList() {
  const router = useRouter();
  const confirmAction = useConfirm();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);

  // Debounced search
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  const { data, error, refetch } = useAsyncData<{ items: ClientRow[]; total: number }>(
    (signal) => {
      const url = `/api/clients?take=${PAGE_SIZE}&skip=${page * PAGE_SIZE}${debouncedQ ? `&q=${encodeURIComponent(debouncedQ)}` : ""}`;
      return clientApi<{ items: ClientRow[]; total: number }>(url, { signal });
    },
    [debouncedQ, page],
  );
  useRefreshOnFocus(refetch);
  useRealtimeSync(refetch, ["clients"]);

  const items = data?.items ?? null;
  const total = data?.total ?? 0;

  // Reset to first page when search term changes
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) {
    setLastQ(q);
    setPage(0);
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function goTo(next: number) {
    if (next < 0 || next >= totalPages) return;
    setPage(next);
  }

  async function remove(id: string, name: string) {
    if (!await confirmAction({ title: `Delete ${name}?`, message: `Delete ${name}? Their quotations are kept, but the client record is removed.`, variant: "danger", confirmLabel: "Delete" })) return;
    try {
      await clientApi<{ ok: boolean }>(`/api/clients/${id}`, { method: "DELETE" });
    } catch {
      return;
    }
    router.refresh();
    // If we removed the last row on a page, step back a page.
    if (items && items.length === 1 && page > 0) {
      setPage(page - 1);
    } else {
      refetch();
    }
  }

  return (
    <div>
      <PageHeader
        title="Clients"
        description={`${total} client${total === 1 ? "" : "s"}`}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="md" icon={<Tags className="size-4" aria-hidden />} onClick={() => setFieldsOpen(true)}>
              Client fields
            </Button>
            <Button variant="secondary" size="md" icon={<Upload className="size-4" aria-hidden />} onClick={() => setImportOpen(true)}>
              Import CSV
            </Button>
            <Link href="/clients/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
              <Plus className="size-4" aria-hidden /> New client
            </Link>
          </div>
        }
      />

      {importOpen ? (
        <ImportClientsModal
          onClose={() => setImportOpen(false)}
          onImported={() => {
            refetch();
          }}
        />
      ) : null}
      {fieldsOpen ? <CustomFieldsModal onClose={() => setFieldsOpen(false)} /> : null}

      <div className="mt-6 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" aria-hidden />
          <Input
            aria-label="Search clients"
            placeholder="Search by name, company, email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
          />
        </div>
        <Link
          href="/clients/new"
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800"
          aria-label="Add a client"
        >
          <Plus className="size-4" aria-hidden /> Add
        </Link>
      </div>

      <div className="mt-4">
        {items === null ? (
          error ? (
            <div className="rounded-lg bg-red-50 px-4 py-8 text-center">
              <p role="alert" className="text-sm text-red-700">{error}</p>
              <Button
                variant="secondary"
                size="md"
                className="mt-3"
                onClick={() => {
                  refetch();
                }}
              >
                Try again
              </Button>
            </div>
          ) : (
            <div className="flex justify-center py-16"><Spinner /></div>
          )
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Users className="size-8" />}
            title={q ? "No clients match your search" : "No clients yet"}
            description={
              q
                ? "Try a different search, or add a new client."
                : "Add your first client, or pick a client as you create your first quotation."
            }
            action={
              !q ? (
                <Link href="/clients/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
                  <Plus className="size-4" aria-hidden /> Add your first client
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((c) => (
              <li key={c.id}>
                <Card className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-0.5" aria-label={c.companyName ? `${c.name} — ${c.companyName}` : c.name}>
                        {c.companyName ? (
                          <>
                            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{c.name}</h3>
                            <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-zinc-800 dark:text-zinc-400">{c.companyName}</span>
                          </>
                        ) : (
                          <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{c.name}</h3>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-zinc-500">
                        {c.phone ? <span>{c.phone}</span> : null}
                        {c.email ? <span className="truncate max-w-[200px]">{c.email}</span> : null}
                        {c.city ? <span>{c.city}</span> : null}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-1 border-t border-slate-100 dark:border-zinc-800 pt-2">
                    <Link href={`/clients/${c.id}`} className="flex h-11 items-center gap-1.5 rounded px-2 text-xs font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100">
                      <Pencil className="size-3.5" aria-hidden /> Edit
                    </Link>
                    <Link href={`/quotations/new?client=${c.id}`} className="flex h-11 items-center gap-1.5 rounded px-2 text-xs font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100">
                      <FileText className="size-3.5" aria-hidden /> Quote
                    </Link>
                    <button onClick={() => remove(c.id, c.name)} className="ml-auto flex h-11 items-center gap-1.5 rounded px-2 text-xs font-medium text-red-600 hover:bg-red-50">
                      <Trash2 className="size-3.5" aria-hidden /> Delete
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {items && items.length > 0 && totalPages > 1 ? (
          <nav className="mt-6 flex items-center justify-between gap-2" aria-label="Client list pages">
            <button
              type="button"
              onClick={() => goTo(page - 1)}
              disabled={page === 0}
              className="flex h-11 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 px-4 text-sm font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent"
            >
              Previous
            </button>
            <p className="text-sm text-slate-500 dark:text-zinc-500" aria-live="polite">
              Page {page + 1} of {totalPages}
            </p>
            <button
              type="button"
              onClick={() => goTo(page + 1)}
              disabled={page >= totalPages - 1}
              className="flex h-11 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 px-4 text-sm font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent"
            >
              Next
            </button>
          </nav>
        ) : null}
      </div>
    </div>
  );
}