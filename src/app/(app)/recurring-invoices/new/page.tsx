import type { Metadata } from "next";
import { NewRecurringInvoicePage } from "@/components/recurring-invoices/NewRecurringInvoice";

export const metadata: Metadata = { title: "New Recurring Invoice" };

export default function Page() {
  return <NewRecurringInvoicePage />;
}
