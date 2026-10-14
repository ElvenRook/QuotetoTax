"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { X, Plus, Trash2, Tags } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { clientApi, errorMessage } from "@/lib/client-api";

export interface CustomFieldRow {
  id: string;
  name: string;
  type: string;
}

const FIELD_TYPES: { value: string; label: string }[] = [
  { value: "TEXT", label: "Text" },
  { value: "LINK", label: "Link (website, Facebook…)" },
  { value: "PHONE", label: "Phone number" },
  { value: "DATE", label: "Date" },
];

export function CustomFieldsModal({ onClose }: { onClose: () => void }) {
  const confirmAction = useConfirm();
  const [fields, setFields] = useState<CustomFieldRow[] | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState("TEXT");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void (async () => {
      try {
        const data = await clientApi<{ fields: CustomFieldRow[] }>("/api/clients/custom-fields");
        if (mounted.current) setFields(data.fields);
      } catch (e) {
        if (mounted.current) setError(errorMessage(e, "Could not load custom fields."));
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const data = await clientApi<{ fields: CustomFieldRow[] }>("/api/clients/custom-fields");
    if (mounted.current) setFields(data.fields);
  }, []);

  async function addField(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Give the field a name, e.g. “Facebook page”.");
      return;
    }
    setBusy(true);
    try {
      await clientApi<{ field: CustomFieldRow }>("/api/clients/custom-fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), type }),
      });
      setName("");
      setType("TEXT");
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not add the field."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string, name: string) {
    if (!await confirmAction({ title: `Delete \u201c${name}\u201d field?`, message: `Delete the \u201c${name}\u201d field? Its values are removed from every client.`, variant: "danger", confirmLabel: "Delete" })) return;
    setError(null);
    try {
      await clientApi<{ deleted: boolean }>(`/api/clients/custom-fields/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not delete the field."));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage custom client fields"
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Client fields</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Extra details you keep per client — websites, socials, anything your CSV export has.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close client fields"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {error ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <form onSubmit={addField} className="mt-5 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-44">
            <label htmlFor="cf-name" className="mb-1 block text-xs font-medium text-slate-600">
              New field
            </label>
            <Input
              id="cf-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Facebook page"
              maxLength={60}
            />
          </div>
          <div className="basis-40">
            <label htmlFor="cf-type" className="mb-1 block text-xs font-medium text-slate-600">
              Type
            </label>
            <Select id="cf-type" value={type} onChange={(e) => setType(e.target.value)} className="h-11">
              {FIELD_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" icon={<Plus className="size-4" aria-hidden />} loading={busy} loadingLabel="Adding…">
            Add
          </Button>
        </form>

        <ul className="mt-5 divide-y divide-slate-100">
          {fields === null ? (
            <li className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">Loading…</li>
          ) : fields.length === 0 ? (
            <li className="flex flex-col items-center gap-2 py-10 text-center">
              <Tags className="size-8 text-slate-300" aria-hidden />
              <p className="text-sm text-slate-500 dark:text-zinc-400">No custom fields yet — add one above or map a column during CSV import.</p>
            </li>
          ) : (
            fields.map((f) => (
              <li key={f.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">{f.name}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{FIELD_TYPES.find((t) => t.value === f.type)?.label ?? f.type}</p>
                </div>
                <button
                  type="button"
                  onClick={() => remove(f.id, f.name)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50"
                  aria-label={`Delete field ${f.name}`}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            ))
          )}
        </ul>

        <div className="mt-5 flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}