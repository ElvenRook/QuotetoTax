"use client";

import { useState } from "react";
import { Clock, Settings } from "lucide-react";
import { PageHeader } from "@/components/ui/display";
import { TimerWidget } from "@/components/time-tracking/TimerWidget";
import { TimesheetView } from "@/components/time-tracking/TimesheetView";
import { TimeTrackingSettingsComponent } from "@/components/time-tracking/TimeTrackingSettings";

type Tab = "timer" | "timesheet" | "settings";

export function TimeTrackingPage() {
  const [tab, setTab] = useState<Tab>("timer");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Time Tracking"
        description="Track work hours, breaks, and travel time"
        icon={<Clock className="size-6" />}
      />

      {/* Tabs */}
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-zinc-800">
        <button
          onClick={() => setTab("timer")}
          className={`flex-1 rounded-md px-3 py-2 min-h-11 text-sm font-medium transition-colors ${
            tab === "timer"
              ? "bg-white text-slate-900 shadow dark:bg-zinc-700 dark:text-zinc-100"
              : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
          }`}
        >
          <Clock className="mr-1 inline size-4" /> Timer
        </button>
        <button
          onClick={() => setTab("timesheet")}
          className={`flex-1 rounded-md px-3 py-2 min-h-11 text-sm font-medium transition-colors ${
            tab === "timesheet"
              ? "bg-white text-slate-900 shadow dark:bg-zinc-700 dark:text-zinc-100"
              : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
          }`}
        >
          Timesheet
        </button>
        <button
          onClick={() => setTab("settings")}
          className={`flex-1 rounded-md px-3 py-2 min-h-11 text-sm font-medium transition-colors ${
            tab === "settings"
              ? "bg-white text-slate-900 shadow dark:bg-zinc-700 dark:text-zinc-100"
              : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
          }`}
        >
          <Settings className="mr-1 inline size-4" /> Settings
        </button>
      </div>

      {/* Tab Content */}
      {tab === "timer" && (
        <div className="flex flex-col items-center gap-6 py-8">
          <TimerWidget />
          <p className="text-xs text-slate-500 dark:text-zinc-500 text-center max-w-sm">
            Start a timer to begin tracking your work. GPS location will be captured
            if enabled in settings.
          </p>
        </div>
      )}

      {tab === "timesheet" && <TimesheetView />}

      {tab === "settings" && <TimeTrackingSettingsComponent />}
    </div>
  );
}
