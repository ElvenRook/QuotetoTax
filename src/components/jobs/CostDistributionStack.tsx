"use client";

import { formatPenceAsGBP } from "@/lib/money";

const COST_TYPE_LABELS: Record<string, string> = {
  LABOUR: "Labour",
  MATERIAL: "Materials",
  EQUIPMENT: "Equipment",
  SUBCONTRACTOR: "Subcontractor",
  TRAVEL: "Travel",
  DISPOSAL: "Disposal",
  OTHER: "Other",
};

const COST_TYPE_HEX: Record<string, string> = {
  LABOUR: "#3b82f6",
  MATERIAL: "#f59e0b",
  EQUIPMENT: "#6366f1",
  SUBCONTRACTOR: "#a855f7",
  TRAVEL: "#14b8a6",
  DISPOSAL: "#ef4444",
  OTHER: "#64748b",
};

const FALLBACK_COLORS = ["#3b82f6", "#f59e0b", "#6366f1", "#a855f7", "#14b8a6", "#ef4444", "#64748b", "#ec4899", "#84cc16"];

interface CostDistributionStackProps {
  costByType: Record<string, number>;
}

export function CostDistributionStack({ costByType }: CostDistributionStackProps) {
  const entries = Object.entries(costByType)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) return null;

  const total = entries.reduce((s, [, v]) => s + v, 0);

  return (
    <div className="mt-3">
      {/* Stacked bar */}
      <div className="flex h-8 w-full overflow-hidden rounded-lg" role="img" aria-label="Cost distribution">
        {entries.map(([type, amount], i) => {
          const pct = (amount / total) * 100;
          return (
            <div
              key={type}
              className="relative h-full transition-all duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor: COST_TYPE_HEX[type] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length],
              }}
              title={`${COST_TYPE_LABELS[type] ?? type}: ${formatPenceAsGBP(amount)} (${pct.toFixed(1)}%)`}
            >
              {pct > 12 && (
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-medium text-white drop-shadow-sm">
                  {pct.toFixed(0)}%
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {entries.map(([type, amount], i) => {
          const pct = ((amount / total) * 100).toFixed(1);
          return (
            <div key={type} className="flex items-center gap-1.5 text-xs text-slate-600">
              <span
                className="size-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: COST_TYPE_HEX[type] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length] }}
                aria-hidden
              />
              <span>{COST_TYPE_LABELS[type] ?? type}</span>
              <span className="font-medium text-slate-900">{formatPenceAsGBP(amount)}</span>
              <span className="text-slate-500 dark:text-zinc-400">({pct}%)</span>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
        Total: <span className="font-medium text-slate-900">{formatPenceAsGBP(total)}</span> across all jobs
      </p>
    </div>
  );
}
