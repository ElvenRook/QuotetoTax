import type { Metadata } from "next";
import { RecurringInvoiceDetailPage } from "@/components/recurring-invoices/RecurringInvoiceDetail";

export const metadata: Metadata = { title: "Recurring Invoice" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecurringInvoiceDetailPage recurringInvoiceId={id} />;
}
