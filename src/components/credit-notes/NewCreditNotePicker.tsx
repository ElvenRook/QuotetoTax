"use client";

import { useState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/display";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { clientApi } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import type { InvoiceDto } from "@/server/invoices";

interface ListResult {
  items: InvoiceDto[];
  total: number;
}

/**
 * Landing state of /credit-notes/new when no invoiceId/invoiceNumber query
 * params are present (the credit-notes list button and the command palette
 * both link here bare). Credit notes can only be raised against PAID invoices,
 * so instead of an error we offer the paid invoices to pick from.
 */
export function NewCreditNotePicker() {
  const [q, setQ] = useState("");

  const { data, error, loading } = useAsyncData<ListResult>(
    (signal) => clientApi<ListResult>("/api/invoices?status=PAID&limit=50&sort=updated", { signal }),
    [],
    { errorFallback: "Failed to load paid invoices" },
  );

  const items = (data?.items ?? []).filter((inv) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    const clientName = inv.client?.companyName || inv.client?.name || inv.billToName || "";
    return (
      inv.invoiceNumber.toLowerCase().includes(needle) ||
      inv.title.toLowerCase().includes(needle) ||
      clientName.toLowerCase().includes(needle)
    );
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-zinc-100">New credit note</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          A credit note corrects or reverses a paid invoice — pick the invoice you want to credit.
        </p>
      </div>

      {error ? (
        <Card className="p-4 text-sm text-red-600 dark:text-red-400">{error}</Card>
      ) : loading && !data ? (
        <Card className="p-8 text-center text-sm text-text-muted">Loading paid invoices...</Card>
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-8 text-text-muted" />}
          title="No paid invoices yet"
          description="Credit notes can only be created against paid invoices — record payment on an invoice first."
        />
      ) : data ? (
        <>
          <Field label="Search paid invoices" htmlFor="cn-search">
            <Input
              id="cn-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Invoice number, client or title…"
            />
          </Field>

          {items.length === 0 ? (
            <Card className="p-4 text-sm text-text-muted">No paid invoices match your search.</Card>
          ) : (
            <div className="space-y-2">
              {items.map((inv) => (
                <Link
                  key={inv.id}
                  href={`/credit-notes/new?invoiceId=${encodeURIComponent(inv.id)}&invoiceNumber=${encodeURIComponent(inv.invoiceNumber)}`}
                  className="block cursor-pointer rounded-lg border border-l-4 border-slate-200 border-l-green-400 bg-white p-4 transition hover:shadow-sm dark:border-zinc-800 dark:border-l-green-500 dark:bg-zinc-900"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        {inv.invoiceNumber}
                      </span>
                      <p className="mt-1 truncate text-sm text-slate-600 dark:text-zinc-400">{inv.title}</p>
                      <p className="mt-0.5 truncate text-xs text-text-muted">
                        {(inv.client?.companyName || inv.client?.name || inv.billToName || "No client")}
                        {" · paid "}
                        {formatDate(inv.paidAt ?? inv.issuedAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatPenceAsGBP(inv.grandTotalPence)}
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {data.total > data.items.length ? (
            <p className="text-xs text-text-muted">
              Showing the {data.items.length} most recent of {data.total} paid invoices — refine your search to narrow down.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
