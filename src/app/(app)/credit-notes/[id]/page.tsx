import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireBusiness } from "@/server/session";
import { getInvoiceForOwner } from "@/server/invoices";
import { CreditNoteEditor } from "@/components/credit-notes/CreditNoteEditor";

export const metadata: Metadata = { title: "Credit Note" };

export default async function CreditNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, business } = await requireBusiness();
  const creditNote = await getInvoiceForOwner(session.user.id, business.id, id).catch((e) => {
    if (e?.code === "P2025" || e?.message?.includes("not found")) return null;
    throw e;
  });
  if (!creditNote || creditNote.type !== "CREDIT_NOTE") notFound();

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/credit-notes" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Back to credit notes
      </Link>
      <CreditNoteEditor creditNoteId={creditNote.id} />
    </div>
  );
}
