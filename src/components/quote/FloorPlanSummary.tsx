"use client";

import { Home, Ruler, DoorOpen, SquareStack, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/cn";
import type { DetectedRoom } from "./FloorPlanRoomList";

interface FloorPlanSummaryProps {
  rooms: DetectedRoom[];
  calibrated: boolean;
  model?: string | null;
}

export function FloorPlanSummary({ rooms, calibrated, model }: FloorPlanSummaryProps) {
  if (rooms.length === 0) return null;

  const totalArea = rooms.reduce((sum, r) => sum + r.areaM2, 0);
  const totalWallArea = rooms.reduce((sum, r) => sum + r.wallAreaM2, 0);
  const totalDoors = rooms.reduce((sum, r) => sum + r.doorCount, 0);
  const totalWindows = rooms.reduce((sum, r) => sum + r.windowCount, 0);
  const avgConfidence = rooms.reduce((sum, r) => sum + r.confidence, 0) / rooms.length;
  const lowConfidence = rooms.filter((r) => r.confidence < 0.7).length;

  const stats = [
    {
      icon: Home,
      label: "Rooms",
      value: rooms.length.toString(),
      color: "text-primary-600 dark:text-primary-400",
      bg: "bg-primary-50 dark:bg-primary-950/40",
    },
    {
      icon: Ruler,
      label: "Total area",
      value: `${totalArea.toFixed(1)} m²`,
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-50 dark:bg-blue-950/40",
    },
    {
      icon: SquareStack,
      label: "Wall area",
      value: `${totalWallArea.toFixed(1)} m²`,
      color: "text-violet-600 dark:text-violet-400",
      bg: "bg-violet-50 dark:bg-violet-950/40",
    },
    {
      icon: DoorOpen,
      label: "Doors & windows",
      value: `${totalDoors} / ${totalWindows}`,
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-50 dark:bg-amber-950/40",
    },
  ];

  return (
    <div className="space-y-3">
      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className={cn(
                "flex items-center gap-2.5 rounded-lg p-2.5",
                stat.bg,
              )}
            >
              <Icon className={cn("size-4 shrink-0", stat.color)} />
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  {stat.label}
                </p>
                <p className={cn("text-sm font-semibold tabular-nums", stat.color)}>
                  {stat.value}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Confidence + model info */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1">
          {lowConfidence === 0 ? (
            <CheckCircle2 className="size-3.5 text-green-500" />
          ) : (
            <AlertTriangle className="size-3.5 text-amber-500" />
          )}
          Avg confidence: {Math.round(avgConfidence * 100)}%
          {lowConfidence > 0 && (
            <span className="text-amber-600 dark:text-amber-400">
              ({lowConfidence} low)
            </span>
          )}
        </span>
        {calibrated && (
          <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400">
            <CheckCircle2 className="size-3.5" />
            Calibrated
          </span>
        )}
        {model && (
          <span className="text-slate-400 dark:text-zinc-500">
            Model: {model}
          </span>
        )}
      </div>
    </div>
  );
}
