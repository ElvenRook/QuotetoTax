"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { User, ChevronDown, ChevronUp, Check, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";

interface PersonalDetails {
  utrNumber: string;
  nin: string;
  dateOfBirth: string;
  businessDescription: string;
  businessStartDate: string;
  businessCessationDate: string;
}

const EMPTY: PersonalDetails = { utrNumber: "", nin: "", dateOfBirth: "", businessDescription: "", businessStartDate: "", businessCessationDate: "" };

export function PersonalDetailsSection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [details, setDetails] = useState<PersonalDetails>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await clientApi<PersonalDetails>(`/api/self-assessment/${taxYear}/tax-identity`);
        if (cancelled) return;
        setDetails({
          utrNumber: res.utrNumber ?? "",
          nin: res.nin ?? "",
          dateOfBirth: res.dateOfBirth ? res.dateOfBirth.split("T")[0] : "",
          businessDescription: res.businessDescription ?? "",
          businessStartDate: res.businessStartDate ? res.businessStartDate.split("T")[0] : "",
          businessCessationDate: res.businessCessationDate ? res.businessCessationDate.split("T")[0] : "",
        });
      } catch {
        // First load may return empty
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [taxYear]);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      await clientApi(`/api/self-assessment/${taxYear}/tax-identity`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(errorMessage(e, "Failed to save"));
    } finally {
      setSaving(false);
    }
  }, [taxYear, details]);

  const hasData = details.utrNumber || details.nin || details.dateOfBirth || details.businessDescription || details.businessStartDate || details.businessCessationDate;

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <User className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Personal Details</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {hasData ? "UTR, NIN, DOB, business dates" : "Your tax reference numbers and basic info for the SA100 return"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasData && (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">
              Set
            </span>
          )}
          {expanded ? <ChevronUp className="size-5 text-slate-500 dark:text-zinc-400" /> : <ChevronDown className="size-5 text-slate-500" />}
        </div>
      </button>
      {expanded && (
        <div className="space-y-4 p-4">
          {loading ? (
            <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" /></div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="UTR Number" value={details.utrNumber} onChange={(v) => setDetails({ ...details, utrNumber: v })} placeholder="1234567890" />
                <Field label="National Insurance Number" value={details.nin} onChange={(v) => setDetails({ ...details, nin: v })} placeholder="AB123456C" />
                <Field label="Date of Birth" value={details.dateOfBirth} onChange={(v) => setDetails({ ...details, dateOfBirth: v })} type="date" />
                <Field label="Business Description" value={details.businessDescription} onChange={(v) => setDetails({ ...details, businessDescription: v })} placeholder="e.g. Plumbing services" />
              </div>
              <div className="border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs font-semibold text-slate-600">SA103 Self-Employment Dates</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Business start date"
                    value={details.businessStartDate}
                    onChange={(v) => setDetails({ ...details, businessStartDate: v })}
                    type="date"
                  />
                  <Field
                    label="Cessation date"
                    value={details.businessCessationDate}
                    onChange={(v) => setDetails({ ...details, businessCessationDate: v })}
                    type="date"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-zinc-400">Leave start date blank if trading for many years. Cessation date only if you stopped trading during this tax year.</p>
              </div>
              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex items-center gap-3">
                <Button variant="primary" size="sm" onClick={save} disabled={saving} icon={saving ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}>
                  {saving ? "Saving..." : saved ? "Saved" : "Save"}
                </Button>
                {saved && <span className="text-xs text-green-700 dark:text-green-400">Saved successfully</span>}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function Field({ label, value, onChange, placeholder, type = "text" }: { label: string; value: string; onChange: (s: string) => void; placeholder?: string; type?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
      />
    </div>
  );
}
