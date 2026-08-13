import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/display";
import { QuoteEditor } from "@/components/quote/QuoteEditor";
import { QuoteStatusActions } from "@/components/quote/QuoteStatusActions";
import { requireBusiness } from "@/server/session";
import { getQuoteForOwner } from "@/server/quotations";

export const metadata: Metadata = { title: "Edit quotation" };

export default async function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session } = await requireBusiness();
  const quote = await getQuoteForOwner(session.user.id, id).catch(() => null);
  if (!quote) notFound();

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 print-hidden">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{quote.title || "Quotation"}</h1>
          <p className="mt-1 text-sm text-slate-500">{quote.quoteNumber} · Revision {quote.revision}</p>
        </div>
        <QuoteStatusActions quote={quote} />
      </div>
      <Card className="mt-6 p-4 sm:p-6">
        <QuoteEditor initial={quote} />
      </Card>
    </div>
  );
}
