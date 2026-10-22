"use client";

import { useState } from "react";
import Link from "next/link";
import { Spinner, InvoiceStatusBadge, INVOICE_STATUS_LABELS, UserAttribution } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { RevisionHistory } from "@/components/ui/RevisionHistory";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { clientApi } from "@/lib/client-api";
import { DraftEditor } from "./DraftInvoiceEditor";
import { SentView } from "./SentInvoiceView";
import { XeroSyncBadge } from "@/components/integrations/XeroSyncBadge";
import { QboSyncBadge } from "@/components/integrations/QboSyncBadge";
import type { InvoiceDto } from "@/server/invoices";

// Re-export for external consumers
export { BillToAddress, billToFromInvoice, billToPreview, type BillTo } from "./BillToAddress";
export { SentView } from "./SentInvoiceView";
export { DraftEditor } from "./DraftInvoiceEditor";

export function InvoiceEditor({ invoiceId }: { invoiceId: string }) {
  const { data: invoice, error, setData: setInvoice, refetch } = useAsyncData<InvoiceDto>(
    (signal) => clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoiceId}`, { signal }).then((d) => d.invoice ?? null),
    [invoiceId],
    { errorFallback: "Failed to load invoice" },
  );
  useRefreshOnFocus(refetch);
  const [revising, setRevising] = useState(false);
  const [_actionError, setActionError] = useState<string | null>(null);

  if (error) {
    return (
      <div className="rounded-lg bg-red-50 px-4 py-8 text-center">
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="mt-3"
          onClick={() => refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  const pendingAi = invoice.lineItems.some((li) => li.isAiSuggested && !li.isConfirmed);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{invoice.title || invoice.invoiceNumber}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
              {invoice.invoiceNumber} · {INVOICE_STATUS_LABELS[invoice.status]} · Revision {invoice.revision}
              {invoice.sourceQuotation ? ` · from ${invoice.sourceQuotation.quoteNumber}` : ""}
              {invoice.jobCosting ? (
                <>
                  {" · "}
                  <Link href={`/jobs/${invoice.jobCosting.id}`} className="font-medium text-primary-700 dark:text-primary-400 hover:underline">
                    from job {invoice.jobCosting.title || invoice.jobCosting.id}
                  </Link>
                </>
              ) : null}
            </p>
            <UserAttribution
              createdBy={invoice.createdBy}
              updatedBy={invoice.updatedByUser}
              createdAt={invoice.createdAt}
              updatedAt={invoice.updatedAt}
            />
          </div>
          <InvoiceStatusBadge status={invoice.status} />
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <XeroSyncBadge entity="invoice" id={invoice.id} />
            <QboSyncBadge entity="invoice" id={invoice.id} />
          </div>
          <RevisionHistory endpoint={`/api/invoices/${invoice.id}/revisions`} />
          {pendingAi ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
              AI-suggested line items are excluded from the total until reviewed.
            </p>
          ) : null}
        </div>
      </div>

      {invoice.status === "DRAFT" ? (
        <DraftEditor
          invoice={invoice}
          onUpdated={(next) => setInvoice(next)}
          onError={setActionError}
          onVoided={refetch}
        />
      ) : revising ? (
        <DraftEditor
          invoice={invoice}
          mode="revise"
          onUpdated={(next) => setInvoice(next)}
          onError={setActionError}
          onVoided={refetch}
          onExit={() => setRevising(false)}
        />
      ) : (
        <SentView
          invoice={invoice}
          onUpdated={(next) => setInvoice(next)}
          onVoided={refetch}
          onRevise={() => setRevising(true)}
        />
      )}
    </div>
  );
}
