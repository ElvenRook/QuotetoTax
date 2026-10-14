import type { Metadata } from "next";
import { Suspense } from "react";
import { InvoiceList } from "@/components/invoices/InvoiceList";

export const metadata: Metadata = { title: "Invoices" };

export default function InvoicesPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500 dark:text-zinc-400">Loading invoices…</p>}>
      <InvoiceList />
    </Suspense>
  );
}