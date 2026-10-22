"use client";

import { useState } from "react";
import { Clock, MapPin, Wifi, WifiOff, Shield } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { MoneyInput, Select } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";

interface TimeTrackingSettingsData {
  id: string;
  timerMode: string;
  breakTracking: boolean;
  gpsEnabled: boolean;
  gpsOnClockIn: boolean;
  gpsOnClockOut: boolean;
  gpsOnStatusChange: boolean;
  offlineEnabled: boolean;
  geofenceEnabled: boolean;
  geofenceRadiusMeters: number;
  defaultLabourRatePence: string | null;
  gdprNoticeShown: boolean;
  gdprConsentAt: string | null;
}

export function TimeTrackingSettingsComponent() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const { data: settings, refetch } = useAsyncData<TimeTrackingSettingsData>(
    async (signal) => clientApi<TimeTrackingSettingsData>("/api/time-tracking/settings", { signal }),
    [],
  );

  const update = async (patch: Record<string, unknown>) => {
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await clientApi<TimeTrackingSettingsData>("/api/time-tracking/settings", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      await refetch();
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
    } catch (e) {
      setError(errorMessage(e, "Failed to save settings"));
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="animate-pulse h-64 bg-slate-100 dark:bg-zinc-800 rounded-lg" />;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-sm">
          Settings saved
        </div>
      )}

      {/* Timer Mode */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-4">
          <Clock className="size-5 text-primary-600" />
          <h3 className="font-semibold">Timer Mode</h3>
        </div>
        <div className="space-y-3">
          <Field label="How should timers work?">
            <Select
              value={settings.timerMode}
              onChange={(e) => update({ timerMode: e.target.value })}
              disabled={saving}
            >
              <option value="per_job">Per Job (start a timer for each job)</option>
              <option value="daily_clock_in">Daily Clock In (clock in once, switch between jobs)</option>
            </Select>
          </Field>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Break Tracking</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">Track breaks as separate unpaid entries</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.breakTracking}
              aria-label="Break Tracking"
              onClick={() => update({ breakTracking: !settings.breakTracking })}
              disabled={saving}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                settings.breakTracking ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.breakTracking ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
        </div>
      </Card>

      {/* GPS */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-4">
          <MapPin className="size-5 text-primary-600" />
          <h3 className="font-semibold">GPS Location</h3>
        </div>

        {/* GDPR Notice */}
        {!settings.gdprConsentAt && settings.gpsEnabled && (
          <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
            <div className="flex items-start gap-2">
              <Shield className="size-5 text-amber-700 dark:text-amber-400 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium text-amber-800 dark:text-amber-200">GDPR Notice</p>
                <p className="text-amber-700 dark:text-amber-400 dark:text-amber-300 mt-1">
                  GPS location is captured only during active timers for time tracking purposes.
                  Location data is stored for 30 days and then deleted. Time entries are retained
                  for 6 years for HMRC compliance. Employees can view and request deletion of their
                  own tracking data.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2"
                  onClick={() => update({ gdprConsentAt: new Date().toISOString(), gdprNoticeShown: true })}
                  disabled={saving}
                >
                  I Understand
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Enable GPS Tracking</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">Capture location on timer start/stop</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.gpsEnabled}
              aria-label="Enable GPS Tracking"
              onClick={() => update({ gpsEnabled: !settings.gpsEnabled })}
              disabled={saving}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                settings.gpsEnabled ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.gpsEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {settings.gpsEnabled && (
            <>
              <div className="flex items-center justify-between pl-4">
                <p className="text-sm">Capture on clock in</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.gpsOnClockIn}
                  aria-label="Capture on clock in"
                  onClick={() => update({ gpsOnClockIn: !settings.gpsOnClockIn })}
                  disabled={saving}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    settings.gpsOnClockIn ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      settings.gpsOnClockIn ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between pl-4">
                <p className="text-sm">Capture on clock out</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.gpsOnClockOut}
                  aria-label="Capture on clock out"
                  onClick={() => update({ gpsOnClockOut: !settings.gpsOnClockOut })}
                  disabled={saving}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    settings.gpsOnClockOut ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      settings.gpsOnClockOut ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between pl-4">
                <p className="text-sm">Capture on status change</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.gpsOnStatusChange}
                  aria-label="Capture on status change"
                  onClick={() => update({ gpsOnStatusChange: !settings.gpsOnStatusChange })}
                  disabled={saving}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    settings.gpsOnStatusChange ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      settings.gpsOnStatusChange ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </>
          )}
        </div>
      </Card>

      {/* Geofence Auto Check-in */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-4">
          <MapPin className="size-5 text-primary-600" />
          <h3 className="font-semibold">Geofence Auto Check-in</h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mb-3">
          Automatically start a timer when you arrive on a job site (within the radius).
          You&apos;ll get a notification once it starts — no need to tap anything.
        </p>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Enable Geofence</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">Silent auto-start on site entry</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.geofenceEnabled}
              aria-label="Enable Geofence"
              onClick={() => update({ geofenceEnabled: !settings.geofenceEnabled })}
              disabled={saving}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                settings.geofenceEnabled ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.geofenceEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
          {settings.geofenceEnabled && (
            <div className="pl-4">
              <Field label="Radius (metres)">
                <input
                  type="number"
                  min={20}
                  max={5000}
                  value={settings.geofenceRadiusMeters}
                  onChange={(e) => update({ geofenceRadiusMeters: Number(e.target.value) })}
                  disabled={saving}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </Field>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                Timer starts when you&apos;re within this distance of the job site. Exit uses 1.5× this radius to avoid jitter.
              </p>
            </div>
          )}
        </div>
      </Card>

      {/* Offline */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-4">
          {settings.offlineEnabled ? <Wifi className="size-5 text-primary-600" /> : <WifiOff className="size-5 text-slate-500 dark:text-zinc-400" />}
          <h3 className="font-semibold">Offline Support</h3>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Enable Offline Mode</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">Queue time entries when offline, sync when reconnected</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.offlineEnabled}
            aria-label="Enable Offline Mode"
            onClick={() => update({ offlineEnabled: !settings.offlineEnabled })}
            disabled={saving}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              settings.offlineEnabled ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                settings.offlineEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </Card>

      {/* Labour Rate */}
      <Card className="p-4">
        <h3 className="font-semibold mb-3">Default Labour Rate</h3>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mb-3">
          Fallback rate when not specified on the quotation. Leave empty to use the global default.
        </p>
        <Field label="Rate per hour (£)">
          <MoneyInput
            valuePence={settings.defaultLabourRatePence === null ? null : Number(settings.defaultLabourRatePence)}
            onChange={(pence) => {
              const current = settings.defaultLabourRatePence === null ? null : Number(settings.defaultLabourRatePence);
              if (pence !== current) {
                void update({ defaultLabourRatePence: pence });
              }
            }}
            disabled={saving}
            placeholder="0.00"
          />
        </Field>
      </Card>
    </div>
  );
}
