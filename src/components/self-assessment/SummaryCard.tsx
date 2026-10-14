import { Card } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";

export function SummaryCard({
  label,
  value,
  icon,
  highlight,
  negative,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  highlight?: boolean;
  negative?: boolean;
}) {
  return (
    <Card className={cn("p-4", highlight && "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30", negative && "border-green-200 bg-green-50")}>
      <div className="flex items-start justify-between">
        <div className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          highlight ? "bg-amber-100 text-amber-700" : negative ? "bg-green-100 text-green-700" : "bg-slate-100 dark:bg-zinc-800 text-text-muted",
        )}>
          {icon}
        </div>
      </div>
      <p className="mt-3 text-xs font-medium text-text-muted">{label}</p>
      <p className={cn(
        "mt-1 text-lg font-semibold tabular-nums",
        highlight ? "text-amber-800" : negative ? "text-green-700 dark:text-green-400" : "text-slate-900 dark:text-zinc-100",
      )}>
        {negative && value < 0 ? "-" : ""}{formatPenceAsGBP(Math.abs(value))}
      </p>
    </Card>
  );
}
