"use client";

import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from "recharts";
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

interface CostBreakdownDonutProps {
  costBreakdown: Record<string, number>;
}

interface ChartEntry {
  name: string;
  value: number;
  type: string;
}

function CustomTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartEntry }> }) {
  if (!active || !payload?.length) return null;
  const entry = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md">
      <p className="text-sm font-medium text-slate-900">{entry.name}</p>
      <p className="text-xs text-slate-500 dark:text-zinc-400">{formatPenceAsGBP(entry.value)}</p>
    </div>
  );
}

function CustomLegend({ payload }: { payload?: Array<{ value: string; color?: string; payload?: ChartEntry }> }) {
  if (!payload) return null;
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
      {payload.map((entry) => {
        const data = entry.payload;
        if (!data) return null;
        return (
          <div key={entry.value} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: entry.color }} aria-hidden />
            <span>{data.name}</span>
            <span className="font-medium text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(data.value)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CostBreakdownDonut({ costBreakdown }: CostBreakdownDonutProps) {
  const entries: ChartEntry[] = Object.entries(costBreakdown)
    .filter(([, v]) => v > 0)
    .map(([type, value]) => ({
      name: COST_TYPE_LABELS[type] ?? type,
      value,
      type,
    }));

  if (entries.length === 0) return null;

  const total = entries.reduce((s, e) => s + e.value, 0);

  return (
    <div className="flex flex-col items-center">
      <div className="w-full">
        <ResponsiveContainer width="100%" height={250}>
          <PieChart>
            <Pie
              data={entries}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={100}
              paddingAngle={2}
              dataKey="value"
              nameKey="name"
              strokeWidth={0}
            >
              {entries.map((entry, i) => (
                <Cell
                  key={entry.type}
                  fill={COST_TYPE_HEX[entry.type] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
            <Legend content={<CustomLegend />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-sm text-slate-500 dark:text-zinc-400">
        Total costs: <span className="font-semibold text-slate-900">{formatPenceAsGBP(total)}</span>
      </p>
    </div>
  );
}
