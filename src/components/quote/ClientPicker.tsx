"use client";

import { memo, useRef, useState } from "react";
import { Search, Plus, User, Check, X, Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Spinner } from "@/components/ui/display";
import { FieldContext, useFieldContext } from "@/components/ui/Field";
import { clientApi } from "@/lib/client-api";

export interface PickableClient {
  id: string;
  name: string;
  companyName: string | null;
  email: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
}

export const ClientPicker = memo(function ClientPicker({
  value,
  onSelect,
  onClear,
}: {
  value: PickableClient | null;
  onSelect: (client: PickableClient) => void;
  onClear: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickableClient[] | null>(null);
  const [searching, setSearching] = useState(false);
const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(null);
  // The enclosing Field's label targets this picker's trigger; internal inputs
  // (search/phone/add-client) opt out via the null provider below so they never
  // steal the Field's control id.
  const field = useFieldContext();
  const fieldAria = {
    id: field?.controlId,
    "aria-describedby": [field?.hintId, field?.errorId].filter(Boolean).join(" ") || undefined,
  };

  function search(query: string) {
    setQ(query);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      setSearchError(null);
      try {
        const data = await clientApi<{ items: PickableClient[] }>(`/api/clients?q=${encodeURIComponent(query)}&take=8`);
        setResults(data.items);
      } catch {
        setResults([]);
        setSearchError("Couldn't search clients — check your connection and try again.");
      } finally {
        setSearching(false);
      }
    }, 250);
  }

async function addClient(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!newName.trim()) {
      setError("Enter the client's name.");
      return;
    }
    try {
      const data = await clientApi<{ client: PickableClient }>("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), email: newEmail.trim() || undefined, phone: newPhone.trim() || undefined }),
      });
      const c = data.client;
      onSelect({ id: c.id, name: c.name, companyName: c.companyName, email: c.email, phone: c.phone ?? null });
      setAdding(false);
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setOpen(false);
      setQ("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the client.");
    }
  }

  async function savePhone(e: React.FormEvent) {
    e.preventDefault();
    setPhoneError(null);
    const phone = phoneInput.trim();
    if (!phone) {
      setPhoneError("Enter a phone number.");
      return;
    }
    setSavingPhone(true);
    try {
      const data = await clientApi<{ client: PickableClient }>(`/api/clients/${value?.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      if (value) onSelect({ ...value, phone: data.client.phone ?? phone });
      setPhoneInput("");
    } catch (e) {
      setPhoneError(e instanceof Error ? e.message : "Could not save the phone number.");
    } finally {
      setSavingPhone(false);
    }
  }

  return (
    <FieldContext.Provider value={null}>
    <div>
{value ? (
        <div className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <User className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">{value.name}</p>
                {(value.companyName || value.email) && (
                  <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                    {value.companyName ? `${value.companyName}${value.email ? " · " : ""}` : ""}
                    {value.email}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => { onClear(); setOpen(true); }}
              className="flex size-11 items-center justify-center rounded text-slate-500 dark:text-zinc-400 hover:bg-slate-200"
              aria-label="Change client"
              {...fieldAria}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          {value.phone ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
              <Phone className="size-3.5 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden /> {value.phone}
            </p>
          ) : (
            <form onSubmit={savePhone} className="mt-2">
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Client phone"
                  type="tel"
                  placeholder="+44 7700 900000 (for WhatsApp)"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="h-11 flex-1"
                />
                <Button type="submit" size="md" variant="secondary" loading={savingPhone} loadingLabel="…">
                  Save
                </Button>
              </div>
              {phoneError ? <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{phoneError}</p> : null}
            </form>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex h-11 w-full items-center justify-start gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-sm text-slate-600 hover:border-primary-600 hover:text-primary-700"
          {...fieldAria}
        >
          <Search className="size-4 text-slate-500 dark:text-zinc-400" aria-hidden />
          {open ? "Search for a client, or add one below…" : "Select a client"}
        </button>
      )}

      {open && (
        <div className="mt-3 space-y-3" data-testid="client-picker-open">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" aria-hidden />
            <Input aria-label="Search clients" placeholder="Search name, company or email…" value={q} onChange={(e) => search(e.target.value)} className="pl-9" autoFocus />
          </div>

          {searching ? (
            <div className="flex justify-center py-4">
              <Spinner />
            </div>
          ) : q.trim() && results && results.length > 0 ? (
            <ul className="max-h-52 overflow-auto rounded-lg border border-slate-200">
              {results.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(c);
                      setOpen(false);
                      setQ("");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-3 text-left hover:bg-slate-50"
                  >
                    <User className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-800 dark:text-zinc-200">{c.name}</span>
                      {c.companyName || c.email ? (
                        <span className="block truncate text-xs text-slate-500 dark:text-zinc-400">
                          {c.companyName ? `${c.companyName} · ` : ""}
                          {c.email ?? ""}
                        </span>
                      ) : null}
                    </span>
                    <Check className="size-4 text-primary-700 dark:text-primary-400" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : q.trim() && results && results.length === 0 && !searching ? (
            searchError ? (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">{searchError}</p>
            ) : (
              <p className="text-sm text-slate-500 dark:text-zinc-400">No clients found. Try a different search, or add a new client below.</p>
            )
          ) : null}

          {adding ? (
            <form onSubmit={addClient} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 text-xs font-medium text-slate-500 dark:text-zinc-400">Add a new client quickly</p>
<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input aria-label="Client name" placeholder="Full name" value={newName} onChange={(e) => setNewName(e.target.value)} />
                <Input aria-label="Client email" type="email" placeholder="Email (optional)" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
                <Input aria-label="Client phone" type="tel" placeholder="Phone (optional, for WhatsApp)" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className="sm:col-span-2" />
              </div>
              {error ? <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p> : null}
              <div className="mt-2 flex gap-2">
                <Button type="submit" size="md">
                  Add and select
                </Button>
                <Button type="button" size="md" variant="secondary" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-2 text-sm font-medium text-primary-700 dark:text-primary-400 hover:underline">
              <Plus className="size-4" aria-hidden /> Add a new client
            </button>
          )}
        </div>
      )}
    </div>
    </FieldContext.Provider>
  );
});


