"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Car } from "lucide-react";
import { Card } from "@/components/ui/display";
import { clientApi } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface MileageSummary {
  taxYear: number;
  totalMiles: number;
  totalAmountPence: number;
  byVehicleType: Record<string, { miles: number; amountPence: number }>;
}

const VEHICLE_LABELS: Record<string, string> = {
  car: "Car/Van",
  motorcycle: "Motorcycle",
  bicycle: "Bicycle",
};

export function MileageYtdCard({ className }: { className?: string }) {
  const [summary, setSummary] = useState<MileageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    clientApi<MileageSummary>("/api/mileage/summary")
      .then((data) => {
        setSummary(data);
        setError(null);
      })
      .catch(() => {
        // Non-critical — don't block the dashboard
      });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error || !summary) return null;

  if (summary.totalMiles === 0) {
    return (
      <Card className={className}>
        <Link href="/mileage" className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50">
          <div className="flex size-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Car className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-900">Mileage tracking</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">Log your first journey to start tracking HMRC mileage allowance.</p>
          </div>
        </Link>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <Link href="/mileage" className="block px-4 py-3 transition-colors hover:bg-slate-50">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Car className="size-5" aria-hidden />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium text-slate-900">Mileage this year</p>
            <p className="text-lg font-semibold text-slate-900">
              {summary.totalMiles.toFixed(1)} miles · {formatPenceAsGBP(summary.totalAmountPence)}
            </p>
          </div>
        </div>
        {Object.keys(summary.byVehicleType).length > 1 && (
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-zinc-400">
            {Object.entries(summary.byVehicleType).map(([vt, v]) => (
              <span key={vt} className="rounded-full bg-slate-100 px-2 py-0.5">
                {VEHICLE_LABELS[vt] ?? vt}: {v.miles.toFixed(1)} mi
              </span>
            ))}
          </div>
        )}
      </Link>
    </Card>
  );
}
