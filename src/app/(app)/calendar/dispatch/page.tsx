import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, LayoutGrid } from "lucide-react";
import { PageHeader } from "@/components/ui/display";
import { DispatchBoard } from "@/components/calendar/DispatchBoard";

export const metadata: Metadata = {
  title: "Dispatch Board",
};

export default function DispatchPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Dispatch Board"
        description="Drag-and-drop schedule board. Move events between status columns to track progress."
        icon={<LayoutGrid className="size-6" />}
        actions={
          <Link
            href="/calendar"
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <CalendarDays className="size-4" aria-hidden />
            Calendar view
          </Link>
        }
      />
      <DispatchBoard />
    </div>
  );
}
