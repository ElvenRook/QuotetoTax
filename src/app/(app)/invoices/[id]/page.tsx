import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireBusiness } from "@/server/session";
import { getInvoiceForOwner } from "@/server/invoices";
import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, business } = await requireBusiness();
  const invoice = await getInvoiceForOwner(session.user.id, business.id, id).catch((e) => {
    if (e?.code === "P2025" || e?.message?.includes("not found")) return null;
    throw e;
  });
  if (!invoice) notFound();

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/invoices" className="mb-3 inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Back to invoices
      </Link>
      <InvoiceEditor invoiceId={invoice.id} />
    </div>
  );
}