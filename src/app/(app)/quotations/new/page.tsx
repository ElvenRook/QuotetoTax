import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/display";
import { QuoteEditor } from "@/components/quote/QuoteEditor";

export const metadata: Metadata = { title: "New quotation" };

export default async function NewQuotationPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const { client } = await searchParams;
  return (
    <div>
      <PageHeader title="New quotation" description="Build a quote with line items, markups and VAT — it saves as you go." />
      <Card className="mt-6 p-4 sm:p-6">
        <QuoteEditor initialClientId={client} />
      </Card>
    </div>
  );
}