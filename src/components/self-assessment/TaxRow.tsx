import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";

export function TaxRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className={cn("text-sm", bold ? "font-semibold text-slate-800 dark:text-zinc-200" : "text-slate-600 dark:text-zinc-400")}>{label}</span>
      <span className={cn("text-sm tabular-nums", bold ? "font-semibold text-slate-900 dark:text-zinc-100" : "text-slate-700 dark:text-zinc-300")}>
        {value < 0 ? "-" : ""}{formatPenceAsGBP(Math.abs(value))}
      </span>
    </div>
  );
}
