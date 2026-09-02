import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/display";
import { QuoteEditor } from "@/components/quote/QuoteEditor";
import { QuoteStatusActions } from "@/components/quote/QuoteStatusActions";
import { RevisionHistory } from "@/components/ui/RevisionHistory";
import { requireBusiness } from "@/server/session";
import { getQuoteForOwner } from "@/server/quotations";
import { getBusinessWithSettings } from "@/server/businesses";

export const metadata: Metadata = { title: "Edit quotation" };

export default async function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session } = await requireBusiness();
  const [quote, business] = await Promise.all([
    getQuoteForOwner(session.user.id, id).catch(() => null),
    getBusinessWithSettings(session.user.id),
  ]);
  if (!quote) notFound();

  return (
    <div>
      <Link href="/quotations" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Back to quotations
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3 print-hidden">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{quote.title || "Quotation"}</h1>
          <p className="mt-1 text-sm text-slate-500">{quote.quoteNumber} · Revision {quote.revision}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <QuoteStatusActions quote={quote} />
          <RevisionHistory endpoint={`/api/quotations/${quote.id}/revisions`} />
        </div>
      </div>
      <Card className="mt-6 p-4 sm:p-6">
        <QuoteEditor
          initial={quote}
          priceFixPeriodDays={business?.settings?.priceFixPeriodDays ?? 30}
          priceFluctuationThresholdBp={business?.settings?.priceFluctuationThresholdBp ?? 500}
        />
      </Card>
    </div>
  );
}
