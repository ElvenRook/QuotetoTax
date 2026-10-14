import type { Metadata } from "next";
import { Suspense } from "react";
import { QuotationList } from "@/components/quotations/QuotationList";

export const metadata: Metadata = { title: "Quotations" };

export default function QuotationsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500 dark:text-zinc-400">Loading quotations…</p>}>
      <QuotationList />
    </Suspense>
  );
}
