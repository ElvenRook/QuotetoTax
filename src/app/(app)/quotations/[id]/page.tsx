import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/display";
import { QuoteEditor } from "@/components/quote/QuoteEditor";
import { QuoteStatusActions } from "@/components/quote/QuoteStatusActions";
import { RevisionHistory } from "@/components/ui/RevisionHistory";
import { requireBusiness } from "@/server/session";
import { getQuoteForOwner, getSourceQuoteNumber } from "@/server/quotations";
import { getBusinessWithSettings } from "@/server/businesses";

export const metadata: Metadata = { title: "Edit quotation" };

export default async function EditQuotationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id } = await params;
  const { new: isNew } = await searchParams;
  const { session, business } = await requireBusiness();
  const [quote, businessSettings] = await Promise.all([
    getQuoteForOwner(session.user.id, business.id, id).catch((e) => {
      if (e?.code === "P2025" || e?.message?.includes("not found")) return null;
      throw e;
    }),
    getBusinessWithSettings(session.user.id, business.id),
  ]);
  if (!quote) notFound();

  // Fetch the original quote number if this is a re-quote
  const sourceQuoteNumber = quote.sourceQuotationId
    ? await getSourceQuoteNumber(session.user.id, quote.sourceQuotationId)
    : null;

  return (
    <div>
      <Link href="/quotations" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100">
        <ArrowLeft className="size-4" aria-hidden /> Back to quotations
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3 print-hidden">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100 sm:text-2xl">{quote.title || "Quotation"}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">{quote.quoteNumber} · Revision {quote.revision}</p>
          {sourceQuoteNumber ? (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400">
              <RefreshCw className="size-3" aria-hidden /> Re-quote of {sourceQuoteNumber}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col items-end gap-2">
          <QuoteStatusActions quote={quote} />
          <RevisionHistory endpoint={`/api/quotations/${quote.id}/revisions`} />
        </div>
      </div>
      <Card className="mt-6 p-4 sm:p-6">
        <QuoteEditor
          initial={quote}
          isNewSession={isNew === "1"}
          priceFixPeriodDays={businessSettings?.settings?.priceFixPeriodDays ?? 30}
          priceFluctuationThresholdBp={businessSettings?.settings?.priceFluctuationThresholdBp ?? 500}
        />
      </Card>
    </div>
  );
}
