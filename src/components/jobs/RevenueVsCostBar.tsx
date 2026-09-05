"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from "recharts";
import { formatPenceAsGBP, penceToInputString } from "@/lib/money";

interface RevenueVsCostBarProps {
  jobs: Array<{ title: string; totalCostsPence: number; invoiceTotalPence: number | null }>;
}

interface ChartEntry {
  name: string;
  revenue: number;
  costs: number;
  fullName: string;
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number; dataKey: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md">
      <p className="text-sm font-medium text-slate-900">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="text-xs text-slate-600">
          {entry.dataKey === "revenue" ? "Revenue" : "Costs"}: {formatPenceAsGBP(entry.value)}
        </p>
      ))}
    </div>
  );
}

function formatYAxis(value: number): string {
  if (value >= 100000) return `£${Math.round(value / 1000)}k`;
  if (value >= 10000) return `£${Math.round(value / 1000)}k`;
  return penceToInputString(value);
}

export function RevenueVsCostBar({ jobs }: RevenueVsCostBarProps) {
  const invoicedJobs = jobs.filter((j) => j.invoiceTotalPence !== null);

  if (invoicedJobs.length === 0) return null;

  const data: ChartEntry[] = invoicedJobs.map((j) => ({
    name: j.title.length > 15 ? j.title.slice(0, 15) + "…" : j.title,
    revenue: j.invoiceTotalPence!,
    costs: j.totalCostsPence,
    fullName: j.title,
  }));

  return (
    <div className="w-full">
      <ResponsiveContainer width="100%" height={Math.max(250, Math.min(400, invoicedJobs.length * 50 + 80))}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
          barGap={2}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
          <XAxis
            type="number"
            tickFormatter={formatYAxis}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={{ stroke: "#e2e8f0" }}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={120}
            tick={{ fontSize: 11, fill: "#334155" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: 12 }}
            formatter={(value: string) => (value === "revenue" ? "Revenue" : "Costs")}
          />
          <Bar dataKey="revenue" fill="#22c55e" radius={[0, 4, 4, 0]} barSize={14} />
          <Bar dataKey="costs" fill="#f59e0b" radius={[0, 4, 4, 0]} barSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
