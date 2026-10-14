"use client";

import { useState } from "react";
import { ChevronDown, FileText } from "lucide-react";
import { cn } from "@/lib/cn";

export function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
  className,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn("rounded-lg border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-gray-700 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800"
      >
        <span className="flex items-center gap-2">
          <FileText className="size-4 text-gray-400 dark:text-zinc-400" aria-hidden />
          {title}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-gray-400 dark:text-zinc-400 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-gray-100 px-4 py-3 text-xs leading-relaxed text-gray-600 dark:border-zinc-800 dark:text-zinc-400">
          {children}
        </div>
      )}
    </div>
  );
}
