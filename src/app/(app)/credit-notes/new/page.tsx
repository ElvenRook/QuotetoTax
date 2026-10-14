import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewCreditNote } from "@/components/credit-notes/NewCreditNote";

export const metadata: Metadata = { title: "New Credit Note" };

export default async function NewCreditNotePage({ searchParams }: { searchParams: Promise<{ invoiceId?: string; invoiceNumber?: string }> }) {
  const { invoiceId, invoiceNumber } = await searchParams;

  if (!invoiceId || !invoiceNumber) {
    return (
      <div className="mx-auto max-w-6xl">
        <Link href="/invoices" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900">
          <ArrowLeft className="size-4" aria-hidden /> Back to invoices
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">Missing invoice information. Please create a credit note from a paid invoice.</p>
        </div>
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
