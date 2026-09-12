"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Play, Square, Clock, MapPin, MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { captureLocation, type GpsLocation } from "@/lib/gps";

type TimeEntry = {
  id: string;
  startedAt: string;
  type: string;
  calendarEventId: string | null;
  notes: string | null;
};

interface TimerWidgetProps {
  calendarEventId?: string;
  jobId?: string;
  type?: string;
  onTimerStarted?: () => void;
  onTimerStopped?: () => void;
  compact?: boolean;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function TimerWidget({
  calendarEventId,
  jobId,
  type = "LABOUR",
  onTimerStarted,
  onTimerStopped,
  compact = false,
}: TimerWidgetProps) {
  const [running, setRunning] = useState<TimeEntry | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<"idle" | "acquiring" | "acquired" | "denied">("idle");
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef<TimeEntry | null>(null);

  // Keep ref in sync
  useEffect(() => {
    runningRef.current = running;
  }, [running]);

  // Fetch running timer on mount
  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const res = await clientApi<{ running: TimeEntry | null }>("/api/time-entries?running=true");
        if (!cancelled && res.running) {
          setRunning(res.running);
        }
      } catch {
        // ignore
      }
    }
    check();
    return () => { cancelled = true; };
  }, []);

  // Tick elapsed time
  useEffect(() => {
    if (!running) return;
    const start = new Date(running.startedAt).getTime();
    function tick() {
      setElapsed(Date.now() - start);
    }
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [running]);

  const startTimer = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let gps: GpsLocation | null = null;
      setGpsStatus("acquiring");
      gps = await captureLocation();
      setGpsStatus(gps ? "acquired" : "denied");

      const res = await clientApi<TimeEntry>("/api/time-entries", {
        method: "POST",
        body: JSON.stringify({
          calendarEventId: calendarEventId ?? null,
          jobId: jobId ?? null,
          type,
          startLatitude: gps?.latitude,
          startLongitude: gps?.longitude,
          startAccuracy: gps?.accuracy,
        }),
      });
      setRunning(res);
      onTimerStarted?.();
    } catch (e) {
      setError(errorMessage(e, "Failed to start timer"));
      setGpsStatus("idle");
    } finally {
      setLoading(false);
    }
  }, [calendarEventId, jobId, type, onTimerStarted]);

  const stopTimer = useCallback(async () => {
    const current = runningRef.current;
    if (!current) return;
    setLoading(true);
    setError(null);
    try {
      let gps: GpsLocation | null = null;
      setGpsStatus("acquiring");
      gps = await captureLocation();
      setGpsStatus(gps ? "acquired" : "denied");

      await clientApi(`/api/time-entries/${current.id}/stop`, {
        method: "POST",
        body: JSON.stringify({
          endLatitude: gps?.latitude,
          endLongitude: gps?.longitude,
          endAccuracy: gps?.accuracy,
        }),
      });
      setRunning(null);
      setElapsed(0);
      onTimerStopped?.();
    } catch (e) {
      setError(errorMessage(e, "Failed to start timer"));
    } finally {
      setLoading(false);
      setGpsStatus("idle");
    }
  }, [onTimerStopped]);

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        {running ? (
          <>
            <span className="text-sm font-mono text-green-600 dark:text-green-400">
              {formatElapsed(elapsed)}
            </span>
            <Button
              size="sm"
              variant="danger"
              onClick={stopTimer}
              loading={loading}
              icon={<Square className="size-3" />}
              aria-label="Stop timer"
            />
          </>
        ) : (
          <Button
            size="sm"
            variant="primary"
            onClick={startTimer}
            loading={loading}
            icon={<Play className="size-3" />}
            aria-label="Start timer"
          />
        )}
        {gpsStatus === "acquiring" && <MapPin className="size-3 text-amber-500 animate-pulse" />}
        {gpsStatus === "acquired" && <MapPin className="size-3 text-green-500" />}
        {gpsStatus === "denied" && <MapPinOff className="size-3 text-slate-400" />}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      )}

      {running ? (
        <>
          <div className="flex items-center gap-2">
            <Clock className="size-5 text-green-600 dark:text-green-400" />
            <span className="text-2xl font-mono font-bold text-green-600 dark:text-green-400">
              {formatElapsed(elapsed)}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {gpsStatus === "acquiring" && <MapPin className="size-3 animate-pulse" />}
            {gpsStatus === "acquired" && <MapPin className="size-3 text-green-500" />}
            {gpsStatus === "denied" && <MapPinOff className="size-3" />}
            <span>
              {gpsStatus === "acquiring" && "Getting location..."}
              {gpsStatus === "acquired" && "Location captured"}
              {gpsStatus === "denied" && "Location unavailable"}
              {gpsStatus === "idle" && (running.type === "LABOUR" ? "Working" : running.type === "TRAVEL" ? "Travelling" : "On break")}
            </span>
          </div>
          <Button
            variant="danger"
            onClick={stopTimer}
            loading={loading}
            icon={<Square className="size-4" />}
          >
            Stop Timer
          </Button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 text-slate-400">
            <Clock className="size-5" />
            <span className="text-lg font-mono">00:00:00</span>
          </div>
          <Button
            variant="primary"
            onClick={startTimer}
            loading={loading}
            icon={<Play className="size-4" />}
          >
            Start Timer
          </Button>
        </>
      )}
    </div>
  );
}
