"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Play, Square, Clock, MapPin, MapPinOff, Briefcase, Car, Coffee } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { captureLocation, watchPosition, type GpsLocation } from "@/lib/gps";
import { geofenceTransition, haversineDistanceMeters } from "@/lib/geofence";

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

const TYPE_OPTIONS = [
  { value: "LABOUR", label: "Labour", icon: Briefcase, color: "text-blue-600 dark:text-blue-400" },
  { value: "TRAVEL", label: "Travel", icon: Car, color: "text-amber-700 dark:text-amber-400" },
  { value: "BREAK", label: "Break", icon: Coffee, color: "text-slate-600 dark:text-slate-400" },
] as const;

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
  type: initialType = "LABOUR",
  onTimerStarted,
  onTimerStopped,
  compact = false,
}: TimerWidgetProps) {
  const [running, setRunning] = useState<TimeEntry | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<"idle" | "acquiring" | "acquired" | "denied">("idle");
  const [error, setError] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string>(initialType);
  const [geofenceNotice, setGeofenceNotice] = useState<string | null>(null);
  const runningRef = useRef<TimeEntry | null>(null);
  const gpsWatchRef = useRef<(() => void) | null>(null);
  const geofenceWatchRef = useRef<(() => void) | null>(null);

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
          setSelectedType(res.running.type);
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

  // Continuous GPS tracking during active timer
  useEffect(() => {
    if (!running || compact) return;

    let cancelled = false;

    async function startTracking() {
      // Wait for GPS settings
      try {
        const settings = await clientApi<{ gpsEnabled: boolean }>(
          "/api/time-tracking/settings",
        );
        if (!settings.gpsEnabled || cancelled) return;
      } catch {
        return;
      }

      // Start watching position
      const cleanup = await import("@/lib/gps").then(({ watchPosition }) =>
        watchPosition(
          async (pos) => {
            if (cancelled) return;
            try {
              await clientApi("/api/gps-logs", {
                method: "POST",
                body: JSON.stringify({
                  timeEntryId: running!.id,
                  latitude: pos.latitude,
                  longitude: pos.longitude,
                  accuracy: pos.accuracy,
                }),
              });
            } catch {
              // Silently fail — GPS logging is best-effort
            }
          },
          true, // high accuracy
        ),
      );

      if (!cancelled) {
        gpsWatchRef.current = cleanup;
      } else {
        cleanup();
      }
    }

    startTracking();

    return () => {
      cancelled = true;
      gpsWatchRef.current?.();
      gpsWatchRef.current = null;
    };
  }, [running, compact]);

  // Geofence auto check-in: silent start on site entry (opt-in, default off).
  // Fetching settings is enough to install the watch, so an auto-started
  // timer is picked up by the ?running=true poll and the GPS loop below.
  useEffect(() => {
    if (compact) return;

    let cancelled = false;
    let startingRef = false;
    let inside = false;
    let radiusMeters = 0;
    let site: { latitude: number; longitude: number } | null = null;

    async function setup() {
      try {
        const settingsUrl = jobId
          ? `/api/time-tracking/settings?jobId=${encodeURIComponent(jobId)}`
          : "/api/time-tracking/settings";
        const settings = await clientApi<{
          gpsEnabled: boolean;
          geofenceEnabled: boolean;
          geofenceRadiusMeters: number;
          geofenceSite: { latitude: number; longitude: number } | null;
        }>(settingsUrl);
        if (cancelled) return;
        if (!settings.gpsEnabled || !settings.geofenceEnabled) return;
        if (!settings.geofenceSite) return;

        site = settings.geofenceSite;
        radiusMeters = settings.geofenceRadiusMeters || 100;
      } catch {
        return;
      }

      const cleanup = watchPosition(async (pos) => {
        if (cancelled || !site) return;
        if (runningRef.current || startingRef) {
          inside = haversineDistanceMeters(pos.latitude, pos.longitude, site.latitude, site.longitude) <= radiusMeters;
          return;
        }

        const next = geofenceTransition(inside, haversineDistanceMeters(pos.latitude, pos.longitude, site.latitude, site.longitude), radiusMeters);
        inside = next.inside;

        if (next.transition !== "ENTER") return;

        startingRef = true;
        try {
          const entry = await clientApi<TimeEntry>("/api/time-entries", {
            method: "POST",
            body: JSON.stringify({
              calendarEventId: calendarEventId ?? null,
              jobId: jobId ?? null,
              type: "LABOUR",
              startLatitude: pos.latitude,
              startLongitude: pos.longitude,
              startAccuracy: pos.accuracy,
              source: "GEOFENCE",
            }),
          });
          if (!cancelled && !runningRef.current) {
            setRunning(entry);
            setSelectedType(entry.type);
            setGeofenceNotice("Timer started automatically on arrival at the job site.");
            setTimeout(() => { if (!cancelled) setGeofenceNotice(null); }, 6000);
            onTimerStarted?.();
          }
        } catch {
          // ignore — user can start manually
        } finally {
          startingRef = false;
        }
      }, false);

      if (!cancelled) {
        geofenceWatchRef.current = cleanup;
      } else {
        cleanup();
      }
    }

    void setup();

    return () => {
      cancelled = true;
      geofenceWatchRef.current?.();
      geofenceWatchRef.current = null;
    };
  }, [compact, calendarEventId, jobId, onTimerStarted]);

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
          type: selectedType,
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
  }, [calendarEventId, jobId, selectedType, onTimerStarted]);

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
      setError(errorMessage(e, "Failed to stop timer"));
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
            <span className="text-sm font-mono text-green-700 dark:text-green-400">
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
        {gpsStatus === "denied" && <MapPinOff className="size-3 text-slate-500 dark:text-zinc-400" />}
        {geofenceNotice && (
          <span role="status" aria-live="polite" className="sr-only">
            {geofenceNotice}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
      {geofenceNotice && (
        <p role="status" aria-live="polite" className="text-xs text-green-700 dark:text-green-400">
          {geofenceNotice}
        </p>
      )}

      {running ? (
        <>
          <div className="flex items-center gap-2">
            <Clock className="size-5 text-green-700 dark:text-green-400" />
            <span className="text-2xl font-mono font-bold text-green-700 dark:text-green-400">
              {formatElapsed(elapsed)}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
            {gpsStatus === "acquiring" && <MapPin className="size-3 animate-pulse" />}
            {gpsStatus === "acquired" && <MapPin className="size-3 text-green-500" />}
            {gpsStatus === "denied" && <MapPinOff className="size-3" />}
            <span>
              {gpsStatus === "acquiring" && "Getting location..."}
              {gpsStatus === "acquired" && "Location captured"}
              {gpsStatus === "denied" && "Location unavailable"}
              {gpsStatus === "idle" && (
                running.type === "LABOUR" ? "Working" :
                running.type === "TRAVEL" ? "Travelling" : "On break"
              )}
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
          {/* Type selector */}
          <div className="flex gap-2">
            {TYPE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = selectedType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSelectedType(opt.value)}
                  className={`flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                    isSelected
                      ? "bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 ring-1 ring-primary-300 dark:ring-primary-700"
                      : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-zinc-700"
                  }`}
                >
                  <Icon className="size-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-slate-500 dark:text-zinc-400">
            <Clock className="size-5" />
            <span className="text-lg font-mono">00:00:00</span>
          </div>
          <Button
            variant="primary"
            onClick={startTimer}
            loading={loading}
            icon={<Play className="size-4" />}
          >
            Start {TYPE_OPTIONS.find((o) => o.value === selectedType)?.label ?? "Timer"}
          </Button>
        </>
      )}
    </div>
  );
}
