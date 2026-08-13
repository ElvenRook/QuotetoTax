import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/ui/display";
import { QuoteEditor } from "@/components/quote/QuoteEditor";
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
      <PageHeader title={quote.title || "Quotation"} description={`${quote.quoteNumber} · Revision ${quote.revision}`} />
      <Card className="mt-6 p-4 sm:p-6">
        <QuoteEditor initial={quote} />
      </Card>
    </div>
  );
}
