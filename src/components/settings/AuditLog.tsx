"use client";

import { useState } from "react";
import { Clock, User, FileText } from "lucide-react";
import { Card, EmptyState, Spinner } from "@/components/ui/display";
import { Select } from "@/components/ui/inputs";
import { Button } from "@/components/ui/Button";
import { clientApi } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";

interface AuditEvent {
  id: string;
  action: string;
  actionLabel: string;
  userName: string;
  userEmail: string | null;
  resourceType: "quotation" | "invoice" | null;
  resourceName: string | null;
  resourceTitle: string | null;
  ip: string | null;
  createdAt: string;
}

interface AuditResult {
  items: AuditEvent[];
  total: number;
  page: number;
  limit: number;
}

const ACTION_GROUPS = [
  { value: "", label: "All actions" },
  { value: "quotation", label: "Quotations" },
  { value: "invoice", label: "Invoices" },
  { value: "client", label: "Clients" },
  { value: "calendar", label: "Calendar" },
  { value: "auth", label: "Auth" },
  { value: "business", label: "Settings" },
];

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function AuditLog() {
  const [actionGroup, setActionGroup] = useState("");
  const [page, setPage] = useState(1);
  const limit = 50;

  const { data, error, refetch } = useAsyncData<AuditResult>(
    async (signal) => {
      const params = new URLSearchParams({ limit: String(limit), page: String(page) });
      if (actionGroup) params.set("action", actionGroup);
      return clientApi<AuditResult>(`/api/audit?${params.toString()}`, { signal });
    },
    [actionGroup, page],
  );

  const totalPages = data ? Math.max(1, Math.ceil(data.total / limit)) : 1;

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Select
          aria-label="Filter by action"
          value={actionGroup}
          onChange={(e) => { setActionGroup(e.target.value); setPage(1); }}
          className="min-w-[180px]"
        >
          {ACTION_GROUPS.map((g) => (
            <option key={g.value} value={g.value}>{g.label}</option>
          ))}
        </Select>
      </div>

      <div className="mt-4">
        {!data ? (
          error ? (
            <div className="rounded-lg bg-red-50 px-4 py-8 text-center">
              <p role="alert" className="text-sm text-red-700">{error}</p>
              <Button variant="secondary" size="md" className="mt-3" onClick={() => refetch()}>Try again</Button>
            </div>
          ) : (
            <div className="flex justify-center py-12"><Spinner /></div>
          )
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Clock className="size-6" />}
            title="No activity recorded yet"
            description="Actions like creating quotes, sending invoices, and managing your team will appear here."
          />
        ) : (
          <>
            <p className="mb-3 text-xs text-slate-500 dark:text-zinc-400">{data.total} event{data.total === 1 ? "" : "s"}</p>
            <div className="space-y-2">
              {data.items.map((e) => (
                <Card key={e.id} className="flex items-start gap-3 p-4">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800">
                    <User className="size-4 text-slate-500 dark:text-zinc-400" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-800 dark:text-zinc-200">
                      <span className="font-medium">{e.userName}</span>
                      {" "}
                      <span className="text-slate-600 dark:text-zinc-400">{e.actionLabel}</span>
                      {e.resourceName ? (
                        <>
                          {" · "}
                          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-zinc-400">
                            <FileText className="size-3" aria-hidden />
                            {e.resourceName}
                          </span>
                        </>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-zinc-500">
                      {fmtTime(e.createdAt)}
                      {e.ip ? ` · ${e.ip}` : ""}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
            {totalPages > 1 ? (
              <div className="mt-4 flex items-center justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs text-slate-500 dark:text-zinc-400">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
