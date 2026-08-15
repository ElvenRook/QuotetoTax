import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireBusiness } from "@/server/session";
import { getInvoiceForOwner } from "@/server/invoices";
import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session } = await requireBusiness();
  const invoice = await getInvoiceForOwner(session.user.id, id).catch(() => null);
  if (!invoice) notFound();

  return (
    <div className="mx-auto max-w-6xl">
      <InvoiceEditor invoiceId={invoice.id} />
    </div>
  );
}