"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { History, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner, QUOTE_STATUS_LABELS, INVOICE_STATUS_LABELS } from "@/components/ui/display";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";

interface Revision {
  revisionNumber: number;
  createdAt: string;
  createdById: string | null;
  dataJson: string | null;
}

interface SnapshotSummary {
  title: string | null;
  number: string | null;
  statusLabel: string | null;
  grandTotalPence: number | null;
}

function parseSnapshot(dataJson: string | null): SnapshotSummary | null {
  if (!dataJson) return null;
  try {
    const d = JSON.parse(dataJson) as Record<string, unknown>;
    const isQuote = typeof d.quoteNumber === "string";
    const status = typeof d.status === "string" ? (d.status as keyof typeof QUOTE_STATUS_LABELS) : null;
    const statusLabel = status
      ? (isQuote ? QUOTE_STATUS_LABELS[status] : INVOICE_STATUS_LABELS[status as keyof typeof INVOICE_STATUS_LABELS]) ?? null
      : null;
    return {
      title: typeof d.title === "string" ? d.title : null,
      number: isQuote ? (d.quoteNumber as string) : typeof d.invoiceNumber === "string" ? (d.invoiceNumber as string) : null,
      statusLabel,
      grandTotalPence: typeof d.grandTotalPence === "number" ? (d.grandTotalPence as number) : null,
    };
  } catch {
    return null;
  }
}

/**
 * "View history" for quotations and invoices — lists the revision snapshots
 * (finalised drafts / revised amounts) with their recorded totals.
 */
export function RevisionHistory({ endpoint, label = "History" }: { endpoint: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const cancelledRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await clientApi<{ revisions: Revision[] }>(endpoint);
      if (cancelledRef.current) return;
      setRevisions(data.revisions ?? []);
    } catch (e) {
      if (cancelledRef.current) return;
      setError(errorMessage(e, "Could not load revision history"));
    } finally {
      if (cancelledRef.current) return;
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    if (!open) return;
    cancelledRef.current = false;
    async function run() {
      await load();
    }
    void run();
    return () => { cancelledRef.current = true; };
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const latest = revisions && revisions.length > 0 ? revisions[0].revisionNumber : null;

  return (
    <>
      <Button type="button" variant="secondary" size="md" icon={<History className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        {label}
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${label} — revision list`}
            className="max-h-[80vh] supports-[max-height:80dvh]:max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">{label}</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close history"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            {loading ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : error ? (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            ) : !revisions || revisions.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No revision history yet.</p>
            ) : (
              <ol className="mt-3 divide-y divide-slate-100">
                {revisions.map((r) => {
                  const snap = parseSnapshot(r.dataJson);
                  return (
                    <li key={r.revisionNumber} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                          Revision {r.revisionNumber}
                          {r.revisionNumber === latest ? (
                            <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-semibold text-primary-700">
                              Latest
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">{formatDate(r.createdAt)}</p>
                        {snap?.title || snap?.number ? (
                          <p className="truncate text-xs text-slate-500">
                            {snap.title || snap.number}
                          </p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right">
                        {snap?.grandTotalPence !== null && snap?.grandTotalPence !== undefined ? (
                          <p className="text-sm font-semibold text-slate-900">{formatPenceAsGBP(snap.grandTotalPence)}</p>
                        ) : null}
                        {snap?.statusLabel ? <p className="text-xs text-slate-400">{snap.statusLabel}</p> : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
