"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Copy, KeyRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { API_KEY_SCOPES } from "@/lib/api-reference";

interface ApiKeyDto {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Settings → API keys: list, create (key shown once), revoke.
 * The machine API itself is documented at /docs/api.
 */
export function ApiKeysSection() {
  const [keys, setKeys] = useState<ApiKeyDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["read:clients"]);
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await clientApi<ApiKeyDto[]>("/api/api-keys");
      setKeys(data);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load API keys."));
    }
  }, []);

  useEffect(() => {
    void load(); // eslint-disable-line react-hooks/set-state-in-effect -- initial fetch on mount
  }, [load]);

  function toggleScope(scope: string) {
    setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || scopes.length === 0) return;
    setCreating(true);
    setError(null);
    try {
      const created = await clientApi<ApiKeyDto & { key: string }>("/api/api-keys", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), scopes }),
      });
      setNewKey(created.key);
      setName("");
      await load();
    } catch (err) {
      setError(errorMessage(err, "Could not create the API key."));
    } finally {
      setCreating(false);
    }
  }

  async function revokeKey(id: string) {
    setError(null);
    try {
      await clientApi(`/api/api-keys/${id}`, { method: "DELETE" });
      setConfirmId(null);
      await load();
    } catch (err) {
      setError(errorMessage(err, "Could not revoke the API key."));
      setConfirmId(null);
    }
  }

  async function copyKey() {
    if (!newKey) return;
    try {
      await navigator.clipboard.writeText(newKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed — select the key and copy it manually.");
    }
  }

  const active = keys?.filter((k) => !k.revokedAt) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <KeyRound className="size-4 text-primary-600" aria-hidden /> API keys
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Keys grant your own servers read-only access to clients, quotations and invoices. Full reference:{" "}
          <Link href="/docs/api" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
            API docs
          </Link>{" "}
          (machine-readable spec at <code>/api/openapi.json</code>).
        </p>
      </div>

      {newKey ? (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">Copy your API key now</p>
          <p className="mt-1 text-xs text-amber-800">
            This is the only time the full key is shown — we store only a hash. If you lose it, revoke this key
            and create another.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-2 text-xs text-slate-800 ring-1 ring-amber-200">
              {newKey}
            </code>
            <Button type="button" variant="secondary" onClick={copyKey} className="shrink-0">
              <Copy className="size-4" aria-hidden /> {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <Button type="button" variant="ghost" className="mt-2" onClick={() => setNewKey(null)}>
            Done
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <form onSubmit={createKey} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-zinc-700">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Create a key</h4>
        <Field label="Name" htmlFor="apiKeyName" hint="Helps you recognise it later, e.g. “accounts sync”">
          <Input
            id="apiKeyName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. accounts sync"
            maxLength={100}
            required
          />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium text-slate-700 dark:text-zinc-300">Scopes</legend>
          <div className="mt-2 space-y-2">
            {API_KEY_SCOPES.map((scope) => (
              <label key={scope} className="flex min-h-11 items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={scopes.includes(scope)}
                  onChange={() => toggleScope(scope)}
                />
                <code className="rounded bg-slate-100 px-1 text-xs dark:bg-zinc-800">{scope}</code>
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="submit" disabled={creating || !name.trim() || scopes.length === 0}>
          {creating ? "Creating…" : "Create key"}
        </Button>
      </form>

      <div>
        <h4 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Your keys</h4>
        {keys === null ? (
          <p className="mt-2 text-sm text-slate-500">Loading…</p>
        ) : active.length === 0 && keys.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
            No API keys yet. Create one above to start using the API.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {keys.map((k) => (
              <li
                key={k.id}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-700"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">
                    {k.name}{" "}
                    {k.revokedAt ? (
                      <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                        revoked
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                    <code>{k.keyPrefix}…</code> · {k.scopes.join(", ")}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Created {formatDate(k.createdAt)} · Last used {formatDate(k.lastUsedAt)} · Expires{" "}
                    {k.expiresAt ? formatDate(k.expiresAt) : "never"}
                  </p>
                </div>
                {!k.revokedAt ? (
                  confirmId === k.id ? (
                    <div className="flex shrink-0 items-center gap-2" role="alertdialog" aria-label={`Revoke ${k.name}`}>
                      <span className="text-xs text-slate-600 dark:text-zinc-400">Revoke permanently?</span>
                      <Button type="button" variant="danger" size="md" onClick={() => revokeKey(k.id)}>
                        Yes, revoke
                      </Button>
                      <Button type="button" variant="ghost" size="md" onClick={() => setConfirmId(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => setConfirmId(k.id)}
                      className="shrink-0"
                    >
                      <Trash2 className="size-4" aria-hidden /> Revoke
                    </Button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
