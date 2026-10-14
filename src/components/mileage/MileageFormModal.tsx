"use client";

import { useState } from "react";
import { X, Calculator, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select, Textarea } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface MileageLog {
  id: string;
  date: string;
  fromAddress: string;
  toAddress: string;
  purpose: string;
  distanceMiles: number;
  ratePerMilePence: number;
  amountPence: number;
  vehicleType: string;
  notes: string | null;
}

export function MileageFormModal({
  log,
  onClose,
  onSaved,
}: {
  log?: MileageLog | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(log);
  const [date, setDate] = useState(log?.date?.split("T")[0] ?? new Date().toISOString().split("T")[0]);
  const [fromAddress, setFromAddress] = useState(log?.fromAddress ?? "");
  const [toAddress, setToAddress] = useState(log?.toAddress ?? "");
  const [purpose, setPurpose] = useState(log?.purpose ?? "");
  const [distanceMiles, setDistanceMiles] = useState(log?.distanceMiles?.toString() ?? "");
  const [vehicleType, setVehicleType] = useState(log?.vehicleType ?? "car");
  const [notes, setNotes] = useState(log?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Distance auto-calculation state
  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [distanceSource, setDistanceSource] = useState<"manual" | "auto">(log ? "manual" : "manual");

  async function handleCalculateDistance() {
    if (!fromAddress.trim() || !toAddress.trim()) return;

    setCalculating(true);
    setCalcError(null);

    try {
      const result = await clientApi<{
        distanceMiles: number | null;
        distanceKm: number | null;
        method: "auto" | "manual";
        error?: string;
      }>("/api/distance", {
        method: "POST",
        body: JSON.stringify({ from: fromAddress.trim(), to: toAddress.trim() }),
      });

      if (result.distanceMiles != null) {
        setDistanceMiles(result.distanceMiles.toString());
        setDistanceSource("auto");
        setCalcError(null);
      } else {
        setCalcError(result.error ?? "Could not calculate distance. Enter it manually.");
        setDistanceSource("manual");
      }
    } catch (e) {
      setCalcError(errorMessage(e, "Failed to calculate distance"));
      setDistanceSource("manual");
    } finally {
      setCalculating(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const dist = parseFloat(distanceMiles);
    if (!Number.isFinite(dist) || dist <= 0 || dist > 10_000) {
      setError("Distance must be between 0 and 10,000 miles");
      return;
    }

    setSaving(true);
    setError(null);

    const payload = {
      date,
      fromAddress: fromAddress.trim(),
      toAddress: toAddress.trim(),
      purpose: purpose.trim(),
      distanceMiles: dist,
      vehicleType,
      notes: notes.trim() || undefined,
    };

    try {
      if (isEdit && log) {
        await clientApi(`/api/mileage/${log.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await clientApi("/api/mileage", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Failed to save mileage log"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={isEdit ? "Edit journey" : "Log journey"}>
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? "Edit journey" : "Log journey"}</h2>
          <button type="button" onClick={onClose} className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="px-6 py-4">
          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" htmlFor="date">
              <Input id="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Vehicle" htmlFor="vehicleType">
              <Select id="vehicleType" value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
                <option value="car">Car/Van (45p/25p)</option>
                <option value="motorcycle">Motorcycle (24p)</option>
                <option value="bicycle">Bicycle (20p)</option>
              </Select>
            </Field>
          </div>

          <Field label="From" htmlFor="fromAddress" className="mt-3">
            <Input id="fromAddress" required placeholder="Starting address or postcode" value={fromAddress} onChange={(e) => { setFromAddress(e.target.value); setCalcError(null); }} />
          </Field>

          <Field label="To" htmlFor="toAddress" className="mt-3">
            <Input id="toAddress" required placeholder="Destination address or postcode" value={toAddress} onChange={(e) => { setToAddress(e.target.value); setCalcError(null); }} />
          </Field>

          {/* Calculate Distance button */}
          <div className="mt-3 flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void handleCalculateDistance()}
              disabled={calculating || !fromAddress.trim() || !toAddress.trim()}
            >
              {calculating ? (
                <>
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  Calculating…
                </>
              ) : (
                <>
                  <Calculator className="mr-1.5 size-3.5" />
                  Calculate Distance
                </>
              )}
            </Button>
            {distanceSource === "auto" && !calculating && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Auto</span>
            )}
          </div>

          {calcError && (
            <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">{calcError}</p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Purpose" htmlFor="purpose">
              <Input id="purpose" required placeholder="e.g. Client visit" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
            </Field>
            <Field label="Distance (miles)" htmlFor="distanceMiles">
              <Input id="distanceMiles" type="number" step="0.1" min="0.1" max="10000" required placeholder="0.0" value={distanceMiles} onChange={(e) => { setDistanceMiles(e.target.value); setDistanceSource("manual"); }} />
            </Field>
          </div>

          <Field label="Notes (optional)" htmlFor="notes" className="mt-3">
            <Textarea id="notes" rows={2} placeholder="Any additional notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : isEdit ? "Update" : "Log journey"}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
