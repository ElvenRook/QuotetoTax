import type { Metadata } from "next";
import { requireBusiness } from "@/server/session";
import { listAcceptedQuotations } from "@/server/quotations";
import { PageHeader } from "@/components/ui/display";
import { NewInvoice } from "@/components/invoices/NewInvoice";
import { JobSsotNote } from "@/components/invoices/JobSsotNote";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage() {
  const { session } = await requireBusiness();
  const accepted = await listAcceptedQuotations(session.user.id);

  return (
    <div>
      <PageHeader
        title="New invoice"
        description="Invoices are usually created from a job, where costs live. You can also invoice an accepted quotation or start blank."
      />
      <JobSsotNote className="mt-4" />
      <NewInvoice acceptedQuotations={accepted} />
    </div>
  );
}