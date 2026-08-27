import type { Metadata } from "next";
import { RecurringInvoiceListPage } from "@/components/recurring-invoices/RecurringInvoiceList";

export const metadata: Metadata = { title: "Recurring Invoices" };

export default function RecurringInvoicesPage() {
  return <RecurringInvoiceListPage />;
}
