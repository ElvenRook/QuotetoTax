import type { Metadata } from "next";
import { requireBusiness } from "@/server/session";
import { listAcceptedQuotations } from "@/server/quotations";
import { PageHeader } from "@/components/ui/display";
import { NewInvoice } from "@/components/invoices/NewInvoice";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage() {
  const { session } = await requireBusiness();
  const accepted = await listAcceptedQuotations(session.user.id);

  return (
    <div>
      <PageHeader
        title="New invoice"
        description="Invoice an accepted quotation, or create a blank invoice from scratch."
      />
      <NewInvoice acceptedQuotations={accepted} />
    </div>
  );
}