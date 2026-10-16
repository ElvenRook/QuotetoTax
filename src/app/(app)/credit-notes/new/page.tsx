import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewCreditNote } from "@/components/credit-notes/NewCreditNote";
import { NewCreditNotePicker } from "@/components/credit-notes/NewCreditNotePicker";

export const metadata: Metadata = { title: "New Credit Note" };

export default async function NewCreditNotePage({ searchParams }: { searchParams: Promise<{ invoiceId?: string; invoiceNumber?: string }> }) {
  const { invoiceId, invoiceNumber } = await searchParams;

  if (!invoiceId || !invoiceNumber) {
    return (
      <div className="mx-auto max-w-6xl">
        <Link href="/credit-notes" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900">
          <ArrowLeft className="size-4" aria-hidden /> Back to credit notes
        </Link>
        <NewCreditNotePicker />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={`/invoices/${invoiceId}`} className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Back to invoice
      </Link>
      <NewCreditNote originalInvoiceId={invoiceId} originalInvoiceNumber={invoiceNumber} />
    </div>
  );
}
