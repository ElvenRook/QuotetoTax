import type { Metadata } from "next";
import { Suspense } from "react";
import { CreditNoteList } from "@/components/credit-notes/CreditNoteList";

export const metadata: Metadata = { title: "Credit Notes" };

export default function CreditNotesPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500 dark:text-zinc-400">Loading credit notes...</p>}>
      <CreditNoteList />
    </Suspense>
  );
}
